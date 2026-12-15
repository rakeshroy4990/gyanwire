package com.gyanwire.analytics.quant;

import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;

/**
 * Smoothed Market Regime Engine with:
 * - 5-day EMA on composite macro/breadth score (0–100)
 * - 5-day persistence confirmation + `±5` deadband around thresholds (`>=60` BULL, `<=40` BEAR)
 * - **Crash fast-path override**: immediately switches to `CRISIS` if `NIFTY 500 10d DD <= -10%`
 *   OR `INDIA_VIX >= 30.0` (bypassing 5d confirm)
 * - **Transition glide path**: enforces `25%` weekly NAV turnover cap (or `50%` in `CRISIS`).
 */
@Service
public class RegimeDetectorService {

    public enum Regime { BULL_RISK_ON, NEUTRAL, BEAR_RISK_OFF, CRISIS }

    public record DailyRegimeInput(
            double breadthAboveSma200Pct,
            double nifty10dDrawdownPct,
            double indiaVix,
            double trendScore0To100) {}

    public record RegimeState(
            Regime regime,
            double smoothedScore,
            boolean fastPathOverride,
            double weeklyTurnoverCap,
            Map<String, Double> pillarWeights) {}

    public RegimeState detect(List<DailyRegimeInput> history) {
        if (history == null || history.isEmpty()) {
            return new RegimeState(Regime.NEUTRAL, 50.0, false, 0.25, weightsFor(Regime.NEUTRAL));
        }

        // Compute 5-day EMA (alpha = 2 / (5 + 1) = 1/3)
        double alpha = 2.0 / 6.0;
        double ema = rawScore(history.get(0));
        Regime current = Regime.NEUTRAL;
        Regime candidate = current;
        int confirmDays = 0;
        boolean fastPath = false;

        for (DailyRegimeInput day : history) {
            double raw = rawScore(day);
            ema = alpha * raw + (1.0 - alpha) * ema;

            // Crash fast-path override bypasses 5-day confirmation
            if (day.nifty10dDrawdownPct() <= -10.0 || day.indiaVix() >= 30.0) {
                current = Regime.CRISIS;
                candidate = Regime.CRISIS;
                confirmDays = 5;
                fastPath = true;
                continue;
            }
            fastPath = false;

            Regime next = classifyWithDeadband(current, ema);
            if (next != current) {
                if (next == candidate) {
                    confirmDays++;
                    if (confirmDays >= 5) {
                        current = next;
                        confirmDays = 0;
                    }
                } else {
                    candidate = next;
                    confirmDays = 1;
                }
            } else {
                candidate = current;
                confirmDays = 0;
            }
        }

        double turnoverCap = current == Regime.CRISIS ? 0.50 : 0.25;
        return new RegimeState(current, Math.round(ema * 100.0) / 100.0, fastPath, turnoverCap, weightsFor(current));
    }

    /**
     * Applies transition glide-path turnover cap (`<= 25%` NAV weekly, `<= 50%` in CRISIS)
     * when blending previous weights into target weights.
     */
    public double[] applyGlidePath(double[] prevWeights, double[] targetWeights, double turnoverCap) {
        int n = targetWeights.length;
        double[] out = new double[n];
        double totalDelta = 0.0;
        for (int i = 0; i < n; i++) {
            double p = i < prevWeights.length ? prevWeights[i] : 0.0;
            totalDelta += Math.abs(targetWeights[i] - p);
        }
        double oneWayTurnover = totalDelta / 2.0;
        if (oneWayTurnover <= turnoverCap || oneWayTurnover <= 1e-9) {
            System.arraycopy(targetWeights, 0, out, 0, n);
            return out;
        }
        double blend = turnoverCap / oneWayTurnover;
        for (int i = 0; i < n; i++) {
            double p = i < prevWeights.length ? prevWeights[i] : 0.0;
            out[i] = p + blend * (targetWeights[i] - p);
        }
        return out;
    }

    private static double rawScore(DailyRegimeInput d) {
        double vixScore = Math.max(0.0, Math.min(100.0, 100.0 - (d.indiaVix() - 12.0) * 4.0));
        return 0.40 * d.breadthAboveSma200Pct() + 0.35 * d.trendScore0To100() + 0.25 * vixScore;
    }

    private static Regime classifyWithDeadband(Regime current, double ema) {
        // ±5 deadband around 60 (BULL) and 40 (BEAR) prevents regime whipsaw
        return switch (current) {
            case BULL_RISK_ON -> ema < 55.0 ? Regime.NEUTRAL : Regime.BULL_RISK_ON;
            case BEAR_RISK_OFF -> ema > 45.0 ? Regime.NEUTRAL : Regime.BEAR_RISK_OFF;
            case CRISIS -> ema > 48.0 ? Regime.NEUTRAL : Regime.CRISIS;
            case NEUTRAL -> {
                if (ema >= 65.0) yield Regime.BULL_RISK_ON;
                if (ema <= 35.0) yield Regime.BEAR_RISK_OFF;
                yield Regime.NEUTRAL;
            }
        };
    }

    public static Map<String, Double> weightsFor(Regime regime) {
        return switch (regime) {
            case BULL_RISK_ON -> Map.of("momentum", 0.32, "quality", 0.22, "growth", 0.22, "valuation", 0.08, "flow", 0.10, "lowVol", 0.06);
            case NEUTRAL -> Map.of("momentum", 0.25, "quality", 0.25, "growth", 0.18, "valuation", 0.12, "flow", 0.10, "lowVol", 0.10);
            case BEAR_RISK_OFF -> Map.of("momentum", 0.12, "quality", 0.34, "growth", 0.10, "valuation", 0.14, "flow", 0.08, "lowVol", 0.22);
            case CRISIS -> Map.of("momentum", 0.05, "quality", 0.40, "growth", 0.05, "valuation", 0.15, "flow", 0.05, "lowVol", 0.30);
        };
    }
}

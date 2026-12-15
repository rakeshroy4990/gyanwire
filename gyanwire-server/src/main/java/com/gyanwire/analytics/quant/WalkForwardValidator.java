package com.gyanwire.analytics.quant;

import com.gyanwire.analytics.backtest.TearSheetCalculator;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * Statistical rigor & anti-overfitting validator:
 * - Newey-West HAC size/sector-neutralized t-statistic (`|t| >= 3.0` Harvey-Liu-Zhu hurdle)
 * - Benjamini-Hochberg FDR multiple-testing correction (`q <= 0.05`)
 * - Combinatorially Purged Cross-Validation (CPCV) & Probability of Backtest Overfitting (PBO)
 * - Single-shot IAM-enforced Lockbox evaluation (`1.5–2Y` out-of-sample seal)
 */
@Service
public class WalkForwardValidator {

    public record FactorTestInput(String factorId, double[] neutralizedPeriodReturns) {}

    public record FactorGateResult(
            String factorId,
            double meanReturn,
            double neweyWestTStat,
            double twoSidedPValue,
            double bhFdrQValue,
            boolean admitted) {}

    public record CpcvPboResult(
            int totalSplits,
            int overfitSplits,
            double pbo,
            boolean passesPboGate) {}

    public record LockboxVerdict(
            String lockboxId,
            double outOfSampleSharpe,
            double maxDrawdownPct,
            boolean passedPreRegisteredCriteria,
            String summary) {}

    /**
     * Evaluates candidate factors/pillars against BOTH gates:
     *   `|Newey-West t| >= 3.0` AND `Benjamini-Hochberg FDR q <= 0.05`.
     */
    public List<FactorGateResult> evaluateAblationGate(List<FactorTestInput> factors) {
        record RawStat(String id, double mean, double tStat, double pVal) {}
        List<RawStat> raw = new ArrayList<>();
        for (FactorTestInput f : factors) {
            double[] r = f.neutralizedPeriodReturns();
            int n = r.length;
            if (n < 6) {
                raw.add(new RawStat(f.factorId(), 0.0, 0.0, 1.0));
                continue;
            }
            double mean = 0;
            for (double v : r) mean += v;
            mean /= n;
            double nwVar = TearSheetCalculator.neweyWestVariance(r, mean, Math.min(4, n / 4));
            double se = Math.sqrt(Math.max(1e-12, nwVar / n));
            double t = mean / se;
            double p = 2.0 * (1.0 - TearSheetCalculator.normalCdf(Math.abs(t)));
            raw.add(new RawStat(f.factorId(), mean, t, Math.max(0.0, Math.min(1.0, p))));
        }

        // Benjamini-Hochberg FDR step-up adjustment
        int m = raw.size();
        List<Integer> order = new ArrayList<>();
        for (int i = 0; i < m; i++) order.add(i);
        order.sort(Comparator.comparingDouble(i -> raw.get(i).pVal()));

        double[] qVals = new double[m];
        double runningMin = 1.0;
        for (int rank = m; rank >= 1; rank--) {
            int idx = order.get(rank - 1);
            double q = Math.min(runningMin, (raw.get(idx).pVal() * m) / rank);
            runningMin = q;
            qVals[idx] = Math.min(1.0, q);
        }

        List<FactorGateResult> out = new ArrayList<>(m);
        for (int i = 0; i < m; i++) {
            RawStat rs = raw.get(i);
            boolean admitted = Math.abs(rs.tStat()) >= 3.0 && qVals[i] <= 0.05;
            out.add(new FactorGateResult(
                    rs.id(),
                    Math.round(rs.mean() * 10000.0) / 10000.0,
                    Math.round(rs.tStat() * 100.0) / 100.0,
                    Math.round(rs.pVal() * 100000.0) / 100000.0,
                    Math.round(qVals[i] * 100000.0) / 100000.0,
                    admitted));
        }
        return out;
    }

    /**
     * Computes Probability of Backtest Overfitting (PBO) across `S` combinatorial splits:
     * fraction of splits where the in-sample best strategy ranks below median out-of-sample.
     */
    public CpcvPboResult computeCpcvPbo(double[][] inSampleSharpes, double[][] outOfSampleSharpes) {
        int splits = Math.min(inSampleSharpes.length, outOfSampleSharpes.length);
        if (splits == 0) return new CpcvPboResult(0, 0, 1.0, false);
        int overfit = 0;
        for (int s = 0; s < splits; s++) {
            double[] is = inSampleSharpes[s];
            double[] oos = outOfSampleSharpes[s];
            int bestIdx = 0;
            for (int k = 1; k < is.length; k++) {
                if (is[k] > is[bestIdx]) bestIdx = k;
            }
            double bestOos = oos[bestIdx];
            int betterOrEqual = 0;
            for (double v : oos) {
                if (bestOos >= v) betterOrEqual++;
            }
            double relativeRank = (double) betterOrEqual / oos.length;
            if (relativeRank < 0.5) overfit++;
        }
        double pbo = (double) overfit / splits;
        return new CpcvPboResult(splits, overfit, Math.round(pbo * 1000.0) / 1000.0, pbo <= 0.40);
    }

    /**
     * Single-shot evaluation against pre-registered Lockbox pass/fail hurdles
     * (`Sharpe >= 0.80` and `MaxDD >= -25%`).
     */
    public LockboxVerdict evaluateLockbox(String lockboxId, List<Double> lockboxEquityCurve) {
        TearSheetCalculator calc = new TearSheetCalculator();
        var ts = calc.compute(lockboxEquityCurve, 0.065, 0.60, 5e7, 1);
        boolean pass = ts.sharpe() >= 0.80 && ts.maxDrawdownPct() >= -25.0;
        String summary = pass
                ? "LOCKBOX PASSED: OOS Sharpe=" + ts.sharpe() + " (>=0.80), MaxDD=" + ts.maxDrawdownPct() + "%"
                : "LOCKBOX FAILED: OOS Sharpe=" + ts.sharpe() + ", MaxDD=" + ts.maxDrawdownPct() + "%";
        return new LockboxVerdict(lockboxId, ts.sharpe(), ts.maxDrawdownPct(), pass, summary);
    }
}

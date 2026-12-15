package com.gyanwire.analytics.quant;

import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

class Phase3QuantResearchSuiteTest {

    @Test
    void pitFundamentalsRespectsKnowledgeAtVintagesAndLodrHalfYearlyStepFunction() {
        FundamentalsSnapshotPitBuilder builder = new FundamentalsSnapshotPitBuilder();
        var filings = List.of(
                // Half-yearly BS filed Oct 2024
                new FundamentalsSnapshotPitBuilder.FundamentalFiling(
                        "INFY", LocalDate.of(2024, 9, 30), "BS_HY", 1,
                        Instant.parse("2024-10-20T12:00:00Z"), 150000, 8.0, 31.0, 0.08, 21.0, false),
                // Q3 P&L initial vintage filed Jan 15, 2025
                new FundamentalsSnapshotPitBuilder.FundamentalFiling(
                        "INFY", LocalDate.of(2024, 12, 31), "PL_Q", 1,
                        Instant.parse("2025-01-15T12:00:00Z"), 155000, 9.5, 0.0, 0.0, 21.2, false),
                // Q3 P&L restated vintage 2 filed Feb 10, 2025
                new FundamentalsSnapshotPitBuilder.FundamentalFiling(
                        "INFY", LocalDate.of(2024, 12, 31), "PL_Q", 2,
                        Instant.parse("2025-02-10T12:00:00Z"), 156000, 10.2, 0.0, 0.0, 21.5, false)
        );
        var sh = List.of(
                new FundamentalsSnapshotPitBuilder.ShareholdingFiling(
                        "INFY", LocalDate.of(2024, 12, 31), Instant.parse("2025-01-20T09:00:00Z"),
                        14.6, 0.0, 34.0, 36.0)
        );

        // On Jan 18, 2025: sees PL_Q vintage 1 + BS_HY (LODR step function), does NOT see vintage 2 or Jan 20 shareholding!
        var snapJan18 = builder.resolveAsOf("INFY", Instant.parse("2025-01-18T00:00:00Z"), filings, sh).orElseThrow();
        assertThat(snapJan18.plVintageUsed()).isEqualTo(1);
        assertThat(snapJan18.revenueYoyPct()).isEqualTo(9.5);
        assertThat(snapJan18.roePct()).isEqualTo(31.0); // carried cleanly from BS_HY
        assertThat(snapJan18.promoterPct()).isNull();    // zero look-ahead into Jan 20 shareholding!

        // On Feb 15, 2025: sees PL_Q vintage 2 + shareholding!
        var snapFeb15 = builder.resolveAsOf("INFY", Instant.parse("2025-02-15T00:00:00Z"), filings, sh).orElseThrow();
        assertThat(snapFeb15.plVintageUsed()).isEqualTo(2);
        assertThat(snapFeb15.revenueYoyPct()).isEqualTo(10.2);
        assertThat(snapFeb15.promoterPct()).isEqualTo(14.6);
        assertThat(snapFeb15.institutionalPct()).isEqualTo(70.0);
    }

    @Test
    void signedFrogInThePanDistinguishesSmoothRallyFromSmoothCrashAndCoreCoverageGates() {
        FeatureStoreBuilder fs = new FeatureStoreBuilder();

        double[] smoothUp = new double[60];
        double[] smoothDown = new double[60];
        for (int i = 0; i < 60; i++) {
            smoothUp[i] = (i % 5 == 0) ? -0.002 : 0.005;
            smoothDown[i] = (i % 5 == 0) ? 0.002 : -0.005;
        }
        assertThat(fs.signedFrogInThePan(smoothUp)).isGreaterThan(0.5);
        assertThat(fs.signedFrogInThePan(smoothDown)).isLessThan(-0.5);

        // Financial stock missing OPM & D/E still passes CORE coverage (>= 65%), while sparse stock fails
        var panel = fs.buildPanel(List.of(
                new FeatureStoreBuilder.RawFeatureRow("HDFCBANK", "Financials", 0.15, 0.3, 17.0, null, null, 20.0, 5.0, -0.22, 0.60),
                new FeatureStoreBuilder.RawFeatureRow("ICICIBANK", "Financials", 0.22, 0.4, 19.0, null, null, 21.0, 5.5, -0.24, 0.65),
                new FeatureStoreBuilder.RawFeatureRow("SPARSE", "Industrials", 0.10, null, null, null, null, null, null, null, null)
        ));
        var hdfc = panel.stream().filter(p -> p.symbol().equals("HDFCBANK")).findFirst().orElseThrow();
        var sparse = panel.stream().filter(p -> p.symbol().equals("SPARSE")).findFirst().orElseThrow();
        assertThat(hdfc.passesCoreCoverage()).isTrue();
        assertThat(sparse.passesCoreCoverage()).isFalse();
    }

    @Test
    void regimeEngineAppliesSmoothingCrashFastPathAndGlidePathCap() {
        RegimeDetectorService reg = new RegimeDetectorService();

        // 1. Single-day dip does NOT trigger regime change (5d confirm + deadband)
        List<RegimeDetectorService.DailyRegimeInput> mild = new ArrayList<>();
        for (int i = 0; i < 10; i++) mild.add(new RegimeDetectorService.DailyRegimeInput(78, -1.0, 13.0, 80));
        assertThat(reg.detect(mild).regime()).isEqualTo(RegimeDetectorService.Regime.BULL_RISK_ON);
        mild.add(new RegimeDetectorService.DailyRegimeInput(40, -3.0, 20.0, 40));
        assertThat(reg.detect(mild).regime()).isEqualTo(RegimeDetectorService.Regime.BULL_RISK_ON);

        // 2. Crash fast-path override (10d DD <= -10% or VIX >= 30) jumps immediately to CRISIS
        mild.add(new RegimeDetectorService.DailyRegimeInput(25, -11.5, 34.0, 20));
        var crisis = reg.detect(mild);
        assertThat(crisis.regime()).isEqualTo(RegimeDetectorService.Regime.CRISIS);
        assertThat(crisis.fastPathOverride()).isTrue();
        assertThat(crisis.weeklyTurnoverCap()).isEqualTo(0.50);

        // 3. Glide path caps one-way turnover at 25% NAV
        double[] prev = {0.50, 0.50, 0.00, 0.00};
        double[] target = {0.00, 0.00, 0.50, 0.50}; // 100% one-way turnover requested
        double[] blended = reg.applyGlidePath(prev, target, 0.25);
        double actualOneWay = 0.0;
        for (int i = 0; i < prev.length; i++) actualOneWay += Math.abs(blended[i] - prev[i]) / 2.0;
        assertThat(actualOneWay).isCloseTo(0.25, within(1e-6));
    }

    @Test
    void walkForwardAblationCpcvPboAndLockboxWork() {
        WalkForwardValidator validator = new WalkForwardValidator();
        Random rng = new Random(77);
        double[] strongFactor = new double[60];
        double[] noiseFactor = new double[60];
        for (int i = 0; i < 60; i++) {
            strongFactor[i] = 0.012 + 0.015 * rng.nextGaussian(); // high mean / low vol -> |t| > 3
            noiseFactor[i] = 0.0005 + 0.030 * rng.nextGaussian(); // pure noise
        }

        var gates = validator.evaluateAblationGate(List.of(
                new WalkForwardValidator.FactorTestInput("MOMENTUM_12_1", strongFactor),
                new WalkForwardValidator.FactorTestInput("RANDOM_NOISE", noiseFactor)));
        assertThat(gates.get(0).admitted()).isTrue();
        assertThat(gates.get(0).bhFdrQValue()).isLessThanOrEqualTo(0.05);
        assertThat(gates.get(1).admitted()).isFalse();

        // CPCV/PBO
        double[][] is = {{1.8, 0.5, 0.2}, {1.5, 0.4, 0.1}, {1.6, 0.6, 0.3}, {1.7, 0.3, 0.2}};
        double[][] oos = {{1.4, 0.4, 0.2}, {1.2, 0.5, 0.1}, {1.1, 0.6, 0.2}, {0.1, 0.8, 0.9}}; // 1 of 4 overfit -> PBO=0.25
        var pbo = validator.computeCpcvPbo(is, oos);
        assertThat(pbo.pbo()).isEqualTo(0.25);
        assertThat(pbo.passesPboGate()).isTrue();

        // Lockbox single-shot pass
        List<Double> goodCurve = new ArrayList<>();
        double eq = 1_000_000.0;
        for (int i = 0; i < 380; i++) {
            eq *= (1.0 + 0.0008 + 0.004 * Math.sin(i * 0.2));
            goodCurve.add(eq);
        }
        var verdict = validator.evaluateLockbox("LOCKBOX_2025_2026", goodCurve);
        assertThat(verdict.passedPreRegisteredCriteria()).isTrue();
    }
}

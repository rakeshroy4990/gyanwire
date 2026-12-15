package com.gyanwire.analytics.quant;

import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Computes standardized cross-sectional features honoring `feature_catalog.standardization_scope`
 * (`WITHIN_PEER` vs `CROSS_INDUSTRY` vs `CROSS_MARKET`), `CORE`-only >= 65% coverage gate,
 * Signed Frog-in-the-Pan (FIP), and sector-aware financial-stock handling.
 */
@Service
public class FeatureStoreBuilder {

    public enum StandardizationScope { WITHIN_PEER, CROSS_INDUSTRY, CROSS_MARKET }

    public record RawFeatureRow(
            String symbol,
            String sector,
            Double momentum12_1,
            Double signedFip,
            Double roePct,
            Double opmPct,
            Double debtToEquity,
            Double revenueYoyPct,
            Double earningsYieldPct,
            Double lowVolScore,
            Double institutionalFlowPct) {}

    public record StandardizedFeatures(
            String symbol,
            String sector,
            boolean passesCoreCoverage,
            double coreCoverageRatio,
            float momentumZ,
            float qualityZ,
            float growthZ,
            float valuationZ,
            float flowZ,
            float lowVolZ) {}

    /**
     * Signed Frog-in-the-Pan (Da, Gurun & Warachka 2014):
     * `signed_fip = sign(totalReturn) * (pctPositiveDays - pctNegativeDays)`
     * - Smooth steady rally -> positive return * high (%pos - %neg) -> HIGH positive score
     * - Smooth steady crash -> negative return * negative (%pos - %neg) -> NEGATIVE score (Wait: guard sign!)
     * To guarantee smooth uptrends score HIGH (+) and smooth downtrends score LOW (-):
     *   If totalReturn >= 0: +(%pos - %neg)
     *   If totalReturn <  0: -|(%neg - %pos)| (always <= 0)
     */
    public double signedFrogInThePan(double[] dailyReturns) {
        if (dailyReturns == null || dailyReturns.length < 20) return 0.0;
        double cum = 1.0;
        int pos = 0;
        int neg = 0;
        for (double r : dailyReturns) {
            cum *= (1.0 + r);
            if (r > 0) pos++;
            else if (r < 0) neg++;
        }
        double totalRet = cum - 1.0;
        double n = dailyReturns.length;
        double pctPos = pos / n;
        double pctNeg = neg / n;
        if (totalRet >= 0.0) {
            return pctPos - pctNeg;
        }
        return -Math.abs(pctNeg - pctPos);
    }

    /**
     * Median-MAD robust z-score (clipped to `[-3.0, +3.0]`) applied according to `StandardizationScope`.
     */
    public Map<String, Double> robustStandardize(
            List<RawFeatureRow> rows,
            java.util.function.Function<RawFeatureRow, Double> extractor,
            StandardizationScope scope,
            boolean skipFinancials) {
        Map<String, List<RawFeatureRow>> groups = new HashMap<>();
        for (RawFeatureRow r : rows) {
            if (skipFinancials && "Financials".equalsIgnoreCase(r.sector())) continue;
            String gKey = (scope == StandardizationScope.WITHIN_PEER)
                    ? (r.sector() == null ? "ALL" : r.sector())
                    : "MARKET";
            groups.computeIfAbsent(gKey, k -> new ArrayList<>()).add(r);
        }

        Map<String, Double> out = new HashMap<>();
        for (List<RawFeatureRow> grp : groups.values()) {
            double[] vals = grp.stream()
                    .map(extractor)
                    .filter(v -> v != null && Double.isFinite(v))
                    .mapToDouble(Double::doubleValue)
                    .toArray();
            if (vals.length < 2) {
                for (RawFeatureRow r : grp) out.put(r.symbol(), 0.0);
                continue;
            }
            double med = median(vals);
            double[] absDevs = Arrays.stream(vals).map(v -> Math.abs(v - med)).toArray();
            double mad = Math.max(1e-6, median(absDevs) * 1.4826);
            for (RawFeatureRow r : grp) {
                Double v = extractor.apply(r);
                if (v == null || !Double.isFinite(v)) continue;
                double z = Math.max(-3.0, Math.min(3.0, (v - med) / mad));
                out.put(r.symbol(), z);
            }
        }
        return out;
    }

    public List<StandardizedFeatures> buildPanel(List<RawFeatureRow> rows) {
        var momZ = robustStandardize(rows, RawFeatureRow::momentum12_1, StandardizationScope.CROSS_MARKET, false);
        var fipZ = robustStandardize(rows, RawFeatureRow::signedFip, StandardizationScope.CROSS_MARKET, false);
        var roeZ = robustStandardize(rows, RawFeatureRow::roePct, StandardizationScope.WITHIN_PEER, false);
        var opmZ = robustStandardize(rows, RawFeatureRow::opmPct, StandardizationScope.WITHIN_PEER, true);
        var deZ = robustStandardize(rows, r -> r.debtToEquity() == null ? null : -r.debtToEquity(), StandardizationScope.WITHIN_PEER, true);
        var revZ = robustStandardize(rows, RawFeatureRow::revenueYoyPct, StandardizationScope.CROSS_INDUSTRY, false);
        var valZ = robustStandardize(rows, RawFeatureRow::earningsYieldPct, StandardizationScope.WITHIN_PEER, false);
        var flowZ = robustStandardize(rows, RawFeatureRow::institutionalFlowPct, StandardizationScope.CROSS_MARKET, false);
        var lvZ = robustStandardize(rows, RawFeatureRow::lowVolScore, StandardizationScope.CROSS_MARKET, false);

        List<StandardizedFeatures> panel = new ArrayList<>(rows.size());
        for (RawFeatureRow r : rows) {
            boolean isFin = "Financials".equalsIgnoreCase(r.sector());
            // CORE features: momentum, roe, revenueYoy, lowVol (+ opm/de for non-financials)
            int coreTotal = isFin ? 4 : 6;
            int corePresent = 0;
            if (r.momentum12_1() != null) corePresent++;
            if (r.roePct() != null) corePresent++;
            if (r.revenueYoyPct() != null) corePresent++;
            if (r.lowVolScore() != null) corePresent++;
            if (!isFin && r.opmPct() != null) corePresent++;
            if (!isFin && r.debtToEquity() != null) corePresent++;

            double covRatio = (double) corePresent / coreTotal;
            boolean passes = covRatio >= 0.65;

            float mZ = (float) (0.7 * momZ.getOrDefault(r.symbol(), 0.0) + 0.3 * fipZ.getOrDefault(r.symbol(), 0.0));
            float qZ = isFin
                    ? (float) roeZ.getOrDefault(r.symbol(), 0.0).doubleValue()
                    : (float) ((roeZ.getOrDefault(r.symbol(), 0.0)
                    + opmZ.getOrDefault(r.symbol(), 0.0)
                    + deZ.getOrDefault(r.symbol(), 0.0)) / 3.0);

            panel.add(new StandardizedFeatures(
                    r.symbol(),
                    r.sector(),
                    passes,
                    Math.round(covRatio * 1000.0) / 1000.0,
                    mZ,
                    qZ,
                    (float) revZ.getOrDefault(r.symbol(), 0.0).doubleValue(),
                    (float) valZ.getOrDefault(r.symbol(), 0.0).doubleValue(),
                    (float) flowZ.getOrDefault(r.symbol(), 0.0).doubleValue(),
                    (float) lvZ.getOrDefault(r.symbol(), 0.0).doubleValue()));
        }
        return panel;
    }

    private static double median(double[] values) {
        double[] c = values.clone();
        Arrays.sort(c);
        int mid = c.length / 2;
        return (c.length % 2 == 0) ? 0.5 * (c[mid - 1] + c[mid]) : c[mid];
    }
}

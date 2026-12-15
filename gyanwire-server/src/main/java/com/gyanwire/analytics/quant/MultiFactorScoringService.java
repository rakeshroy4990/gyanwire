package com.gyanwire.analytics.quant;

import com.gyanwire.analytics.backtest.PortfolioRiskSizer;
import com.gyanwire.analytics.market.MarketAnalyticsService;
import com.gyanwire.analytics.market.StockScreenerService;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 6-Pillar Regime-Aware Multi-Factor Scoring Engine with unified hysteresis (`enter >= 90`,
 * `hold >= 60`, `exit < 60`) and QP-sized target weights.
 */
@Service
public class MultiFactorScoringService {

    public record StockScoreRow(
            String symbol,
            String sector,
            double compositeScore,
            double percentileRank,
            String hysteresisState,
            double targetWeight,
            double momentumZ,
            double qualityZ,
            double growthZ,
            double valuationZ,
            double flowZ,
            double lowVolZ) {}

    private final FeatureStoreBuilder featureStore;
    private final RegimeDetectorService regimeDetector;
    private final PortfolioRiskSizer riskSizer;
    private final StockScreenerService screener;
    private final MarketAnalyticsService marketAnalytics;

    public MultiFactorScoringService(
            FeatureStoreBuilder featureStore,
            RegimeDetectorService regimeDetector,
            PortfolioRiskSizer riskSizer,
            StockScreenerService screener,
            MarketAnalyticsService marketAnalytics) {
        this.featureStore = featureStore;
        this.regimeDetector = regimeDetector;
        this.riskSizer = riskSizer;
        this.screener = screener;
        this.marketAnalytics = marketAnalytics;
    }

    public Map<String, Object> computeScoreboard(LocalDate asOfDate, Set<String> currentlyHeldSymbols) {
        // Pull full current universe via screener (no floor) + 10Y momentum stats
        var screened = screener.screen(new StockScreenerService.ScreenerCriteria(
                -100.0, 0.0, null, null, null, null, false, null, null, "revenue_yoy_pct", "desc", 500));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> fundRows = (List<Map<String, Object>>) screened.get("results");

        List<FeatureStoreBuilder.RawFeatureRow> raw = new ArrayList<>();
        int aboveSma = 0;
        for (Map<String, Object> f : fundRows) {
            String sym = String.valueOf(f.get("symbol"));
            String sec = String.valueOf(f.get("sector"));
            Map<String, Object> px = marketAnalytics.analyze10YStock(sym, 1);
            double cagr = px.get("cagrPct") instanceof Number n ? n.doubleValue() / 100.0 : 0.10;
            double vol = px.get("annualizedVolPct") instanceof Number n ? n.doubleValue() / 100.0 : 0.25;
            double sma50 = px.get("sma50") instanceof Number n ? n.doubleValue() : 0.0;
            double sma200 = px.get("sma200") instanceof Number n ? n.doubleValue() : 0.0;
            if (sma50 > sma200) aboveSma++;

            raw.add(new FeatureStoreBuilder.RawFeatureRow(
                    sym,
                    sec,
                    cagr,
                    cagr >= 0 ? 0.35 : -0.35,
                    num(f.get("roe_pct")),
                    num(f.get("opm_pct")),
                    num(f.get("debt_to_equity")),
                    num(f.get("revenue_yoy_pct")),
                    num(f.get("dividend_yield_pct")) + (num(f.get("roe_pct")) / 5.0),
                    -vol,
                    num(f.get("promoter_holding_pct")) / 100.0));
        }

        double breadthPct = raw.isEmpty() ? 50.0 : (100.0 * aboveSma / raw.size());
        RegimeDetectorService.RegimeState regime = regimeDetector.detect(List.of(
                new RegimeDetectorService.DailyRegimeInput(breadthPct, -1.5, 15.2, breadthPct)));

        List<FeatureStoreBuilder.StandardizedFeatures> panel = featureStore.buildPanel(raw);
        Map<String, Double> w = regime.pillarWeights();

        record Temp(FeatureStoreBuilder.StandardizedFeatures f, double rawComp) {}
        List<Temp> scored = new ArrayList<>();
        for (var f : panel) {
            if (!f.passesCoreCoverage()) continue;
            double comp = w.get("momentum") * f.momentumZ()
                    + w.get("quality") * f.qualityZ()
                    + w.get("growth") * f.growthZ()
                    + w.get("valuation") * f.valuationZ()
                    + w.get("flow") * f.flowZ()
                    + w.get("lowVol") * f.lowVolZ();
            scored.add(new Temp(f, comp));
        }
        scored.sort(Comparator.comparingDouble(Temp::rawComp));

        int n = scored.size();
        List<StockScoreRow> ordered = new ArrayList<>(n);
        List<Temp> eligibleForSizing = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            Temp t = scored.get(i);
            double pctRank = n == 0 ? 0.0 : ((i + 1.0) / n) * 100.0;
            boolean held = currentlyHeldSymbols != null && currentlyHeldSymbols.contains(t.f().symbol());
            String state;
            if (!held && pctRank >= 90.0) {
                state = "ENTER";
                eligibleForSizing.add(t);
            } else if (held && pctRank >= 60.0) {
                state = "HOLD";
                eligibleForSizing.add(t);
            } else if (held) {
                state = "EXIT";
            } else {
                state = "WATCH";
            }
            ordered.add(new StockScoreRow(
                    t.f().symbol(), t.f().sector(),
                    r2(pctRank), r2(pctRank), state, 0.0,
                    r2(t.f().momentumZ()), r2(t.f().qualityZ()), r2(t.f().growthZ()),
                    r2(t.f().valuationZ()), r2(t.f().flowZ()), r2(t.f().lowVolZ())));
        }

        // Size eligible picks via constrained QP solver (fallback to top-5 on small sample universe)
        if (eligibleForSizing.size() < Math.min(4, n)) {
            eligibleForSizing = new ArrayList<>(scored.subList(Math.max(0, n - 4), n));
        }
        int m = eligibleForSizing.size();
        Map<String, Double> weightMap = new LinkedHashMap<>();
        if (m > 0) {
            double[] alpha = new double[m];
            double[][] cov = new double[m][m];
            List<String> secs = new ArrayList<>(m);
            for (int i = 0; i < m; i++) {
                alpha[i] = Math.max(0.1, eligibleForSizing.get(i).rawComp() + 2.0);
                secs.add(eligibleForSizing.get(i).f().sector());
                for (int j = 0; j < m; j++) cov[i][j] = (i == j) ? 0.0625 : 0.022;
            }
            var sized = riskSizer.solveConstrainedWeights(alpha, cov, secs, 0.15, 0.25, 0.40);
            for (int i = 0; i < m; i++) {
                weightMap.put(eligibleForSizing.get(i).f().symbol(), Math.round(sized.weights()[i] * 1000.0) / 1000.0);
            }
        }

        List<StockScoreRow> finalRows = ordered.stream()
                .map(r -> new StockScoreRow(
                        r.symbol(), r.sector(), r.compositeScore(), r.percentileRank(),
                        r.hysteresisState(), weightMap.getOrDefault(r.symbol(), 0.0),
                        r.momentumZ(), r.qualityZ(), r.growthZ(), r.valuationZ(), r.flowZ(), r.lowVolZ()))
                .sorted(Comparator.comparingDouble(StockScoreRow::compositeScore).reversed())
                .toList();

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("asOfDate", (asOfDate == null ? LocalDate.now() : asOfDate).toString());
        out.put("regime", regime);
        out.put("hysteresisRules", Map.of("enterPct", 90, "holdPct", 60, "exitBelowPct", 60));
        out.put("scores", finalRows);
        return out;
    }

    private static Double num(Object o) {
        return o instanceof Number n ? n.doubleValue() : null;
    }

    private static double r2(double v) {
        return Math.round(v * 100.0) / 100.0;
    }
}

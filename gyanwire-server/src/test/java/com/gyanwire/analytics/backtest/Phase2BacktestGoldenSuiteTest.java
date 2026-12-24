package com.gyanwire.analytics.backtest;

import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import com.gyanwire.analytics.duckdb.DuckDbEngine;
import com.gyanwire.analytics.duckdb.LakeCatalogRepository;
import com.gyanwire.analytics.duckdb.LocalLakeStorage;
import com.gyanwire.analytics.pipeline.HistoricalPriceBackfillService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;

import java.nio.file.Path;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class Phase2BacktestGoldenSuiteTest {

    @TempDir
    Path tempDir;

    @Test
    void qpSizerHits15PctVolTargetOn20Stock30Vol040CorrSyntheticUniverse() {
        // 20 equal-alpha stocks, each 30% annual vol, 0.40 pairwise correlation.
        // Equal-weight 100% invested vol = 0.30 * sqrt((1 + 19*0.40)/20) = 0.30 * sqrt(0.43) = 19.67%.
        // To hit 15% target annual vol, gross exposure must scale to ~15 / 19.67 = ~76.25% (~23.75% cash)!
        int n = 20;
        double vol = 0.30;
        double rho = 0.40;
        double[][] cov = new double[n][n];
        double[] scores = new double[n];
        List<String> sectors = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            scores[i] = 1.0;
            sectors.add("SEC_" + (i % 5));
            for (int j = 0; j < n; j++) {
                cov[i][j] = (i == j) ? (vol * vol) : (rho * vol * vol);
            }
        }

        PortfolioRiskSizer sizer = new PortfolioRiskSizer();
        PortfolioRiskSizer.SizingResult res = sizer.solveConstrainedWeights(
                scores, cov, sectors, 0.15, 0.10, 0.25);

        assertThat(res.status()).isEqualTo("OPTIMAL");
        assertThat(res.exAnteAnnualVol()).isCloseTo(0.15, within(0.01));
        assertThat(res.grossExposure()).isCloseTo(0.7625, within(0.05));
        assertThat(res.cashWeight()).isCloseTo(1.0 - res.grossExposure(), within(1e-6));

        // Verify infeasible constraint returns explicit INFEASIBLE_CASH_HOLD reason code
        PortfolioRiskSizer.SizingResult infeasible = sizer.solveConstrainedWeights(
                new double[0], new double[0][0], List.of(), 0.15, 0.10, 0.25);
        assertThat(infeasible.status()).isEqualTo("INFEASIBLE_CASH_HOLD");
        assertThat(infeasible.cashWeight()).isEqualTo(1.0);
    }

    @Test
    void indianTaxModelHandlesBudget2024GrandfatheringFyResetAndLossCarryForward() {
        IndianTaxModel tax = new IndianTaxModel();
        IndianTaxModel.TaxLedgerState state = new IndianTaxModel.TaxLedgerState();

        // 1. Pre-23 Jul 2024 STCG (15% + 4% cess = 15.6%)
        var preStcg = tax.settleRealizedLot(state, LocalDate.of(2024, 1, 10), LocalDate.of(2024, 6, 15),
                100, 100.0, null, 200.0);
        assertThat(preStcg.isLongTerm()).isFalse();
        assertThat(preStcg.taxWithCessInr()).isCloseTo(10_000.0 * 0.15 * 1.04, within(0.01));

        // 2. Post-23 Jul 2024 STCG (20% + 4% cess = 20.8%)
        var postStcg = tax.settleRealizedLot(state, LocalDate.of(2024, 5, 1), LocalDate.of(2024, 8, 1),
                100, 100.0, null, 200.0);
        assertThat(postStcg.taxWithCessInr()).isCloseTo(10_000.0 * 0.20 * 1.04, within(0.01));

        // 3. Jan 31, 2018 grandfathering: bought at 100 in 2016, FMV on 31-Jan-2018 was 300, sold at 500 -> gain = 200/sh
        IndianTaxModel.TaxLedgerState gfState = new IndianTaxModel.TaxLedgerState();
        var gf = tax.settleRealizedLot(gfState, LocalDate.of(2016, 5, 1), LocalDate.of(2025, 2, 10),
                1000, 100.0, 300.0, 500.0);
        assertThat(gf.effectiveCostPerShare()).isEqualTo(300.0);
        assertThat(gf.grossGainInr()).isEqualTo(200_000.0);
        assertThat(gf.exemptionAppliedInr()).isEqualTo(125_000.0); // Post-Jul 2024 FY2025 exemption
        assertThat(gf.taxableGainInr()).isEqualTo(75_000.0);
        assertThat(gf.taxWithCessInr()).isCloseTo(75_000.0 * 0.125 * 1.04, within(0.01));

        // 4. Apr-Mar FY reset: selling on 2025-04-02 enters FY2026 and gets a fresh ₹1.25L exemption!
        var nextFy = tax.settleRealizedLot(gfState, LocalDate.of(2020, 1, 1), LocalDate.of(2025, 4, 2),
                1000, 100.0, null, 200.0);
        assertThat(nextFy.indianFyEndYear()).isEqualTo(2026);
        assertThat(nextFy.exemptionAppliedInr()).isEqualTo(100_000.0);
        assertThat(nextFy.taxWithCessInr()).isEqualTo(0.0);

        // 5. Loss carry-forward: LTCL offsets LTCG only (NOT STCG); STCL offsets both
        IndianTaxModel.TaxLedgerState lossState = new IndianTaxModel.TaxLedgerState();
        tax.settleRealizedLot(lossState, LocalDate.of(2020, 1, 1), LocalDate.of(2024, 9, 1),
                100, 500.0, null, 300.0); // ₹20,000 LTCL
        var stGain = tax.settleRealizedLot(lossState, LocalDate.of(2024, 6, 1), LocalDate.of(2024, 10, 1),
                100, 100.0, null, 200.0); // ₹10,000 STCG -> LTCL must NOT offset STCG
        assertThat(stGain.lossOffsetInr()).isEqualTo(0.0);
        assertThat(lossState.getCarriedLtcl()).isEqualTo(20_000.0);
    }

    @Test
    void goldenScenariosSplitCircuitDeferralPartialFillAndDelistingMonotonicity() {
        BacktestEngineService engine = standaloneEngine();

        // Build 320-trading-day synthetic dataset with:
        // - 2:1 split on day 275
        // - Circuit-locked days on day 253 (T+1 after first rebalance)
        // - Thin ADV on a stock forcing partial fills
        // - Delisting event on day 300 to verify -30% > -60% > -100% monotonicity
        var built = buildGoldenBars();
        List<BacktestEngineService.CorporateActionEvent> actions = List.of(
                new BacktestEngineService.CorporateActionEvent("ALPHA", built.splitDate(), "SPLIT", 2.0, 1.0));
        Map<String, Double> qual = Map.of("ALPHA", 1.2, "BETA", 1.0, "GAMMA", 0.9, "DELISTCO", 1.5);

        var res30 = engine.simulateBaseline(built.bars(), actions, qual, 1_000_000.0, 0.20, 0.30, 1, "GOLDEN_30");
        var res60 = engine.simulateBaseline(built.bars(), actions, qual, 1_000_000.0, 0.20, 0.60, 1, "GOLDEN_60");
        var res100 = engine.simulateBaseline(built.bars(), actions, qual, 1_000_000.0, 0.20, 1.00, 1, "GOLDEN_100");

        assertThat(res60.executedFills()).isGreaterThan(0);
        assertThat(res60.deferredCircuitFills()).isGreaterThanOrEqualTo(1);
        assertThat(res60.partialFills()).isGreaterThanOrEqualTo(1);
        assertThat(res60.delistingLiquidations()).isGreaterThanOrEqualTo(1);
        assertThat(res30.finalEquityInr()).isGreaterThan(res60.finalEquityInr());
        assertThat(res60.finalEquityInr()).isGreaterThan(res100.finalEquityInr());
    }

    @Test
    void baselineMomentumQualityRunsEndToEndOnDuckDbLake() {
        AnalyticsProperties props = new AnalyticsProperties();
        props.setLocalDir(tempDir.resolve("lake").toString());
        props.setSpillDir(tempDir.resolve("spill").toString());
        DuckDbEngine duckDb = new DuckDbEngine(props);
        LocalLakeStorage storage = new LocalLakeStorage(props);
        LakeCatalogRepository catalog = inMemoryCatalog();
        HistoricalPriceBackfillService backfill = new HistoricalPriceBackfillService(duckDb, storage, catalog);

        try {
            backfill.ensureSampleLakeReady(3);
            BacktestEngineService engine = new BacktestEngineService(
                    duckDb, storage, catalog, backfill,
                    new IndianCostModel(), new IndianTaxModel(), new PortfolioRiskSizer(),
                    new TearSheetCalculator(), mock(JdbcTemplate.class), props);

            var res = engine.runFromLake(UUID.randomUUID(), new BacktestEngineService.BacktestRequest(
                    "BASELINE_MOM_QUALITY", 1_000_000.0, "MONTHLY", 15.0, 60.0, 3, 1));

            assertThat(res.finalEquityInr()).isGreaterThan(100_000.0);
            assertThat(res.executedFills()).isGreaterThan(0);
            assertThat(res.tearSheet().sharpeNeweyWestSe()).isGreaterThan(0.0);
            assertThat(res.tearSheet().estimatedCapacityCr()).isGreaterThan(0.0);
        } finally {
            duckDb.shutdown();
        }
    }

    @Test
    void backtestParametersProduceDistinctSensitivitiesOnLake() {
        AnalyticsProperties props = new AnalyticsProperties();
        props.setLocalDir(tempDir.resolve("lake-sens").toString());
        props.setSpillDir(tempDir.resolve("spill-sens").toString());
        DuckDbEngine duckDb = new DuckDbEngine(props);
        LocalLakeStorage storage = new LocalLakeStorage(props);
        LakeCatalogRepository catalog = inMemoryCatalog();
        HistoricalPriceBackfillService backfill = new HistoricalPriceBackfillService(duckDb, storage, catalog);

        try {
            backfill.ensureSampleLakeReady(3);
            BacktestEngineService engine = new BacktestEngineService(
                    duckDb, storage, catalog, backfill,
                    new IndianCostModel(), new IndianTaxModel(), new PortfolioRiskSizer(),
                    new TearSheetCalculator(), mock(JdbcTemplate.class), props);

            UUID userId = UUID.randomUUID();
            var base = engine.runFromLake(userId, new BacktestEngineService.BacktestRequest(
                    "BASELINE_MOM_QUALITY", 1_000_000.0, "MONTHLY", 15.0, 60.0, 3, 1));
            var multiFactor = engine.runFromLake(userId, new BacktestEngineService.BacktestRequest(
                    "MULTI_FACTOR_6PILLAR", 1_000_000.0, "MONTHLY", 15.0, 60.0, 3, 1));
            var lowVol = engine.runFromLake(userId, new BacktestEngineService.BacktestRequest(
                    "BASELINE_MOM_QUALITY", 1_000_000.0, "MONTHLY", 5.0, 60.0, 3, 1));
            var highVol = engine.runFromLake(userId, new BacktestEngineService.BacktestRequest(
                    "BASELINE_MOM_QUALITY", 1_000_000.0, "MONTHLY", 25.0, 60.0, 3, 1));
            var delist30 = engine.runFromLake(userId, new BacktestEngineService.BacktestRequest(
                    "BASELINE_MOM_QUALITY", 1_000_000.0, "MONTHLY", 15.0, 30.0, 3, 1));
            var delist100 = engine.runFromLake(userId, new BacktestEngineService.BacktestRequest(
                    "BASELINE_MOM_QUALITY", 1_000_000.0, "MONTHLY", 15.0, 100.0, 3, 1));
            var quarterly = engine.runFromLake(userId, new BacktestEngineService.BacktestRequest(
                    "BASELINE_MOM_QUALITY", 1_000_000.0, "QUARTERLY", 15.0, 60.0, 3, 1));

            // Strategy changes outcome
            assertThat(multiFactor.finalEquityInr()).isNotEqualTo(base.finalEquityInr());
            // Volatility target changes outcome
            assertThat(lowVol.finalEquityInr()).isNotEqualTo(highVol.finalEquityInr());
            // Delisting haircut is strictly monotonic: -30% > -60% > -100%
            assertThat(delist30.finalEquityInr()).isGreaterThan(base.finalEquityInr());
            assertThat(base.finalEquityInr()).isGreaterThan(delist100.finalEquityInr());
            // Rebalance cadence changes outcome
            assertThat(quarterly.executedFills()).isNotEqualTo(base.executedFills());
        } finally {
            duckDb.shutdown();
        }
    }

    private BacktestEngineService standaloneEngine() {
        AnalyticsProperties props = new AnalyticsProperties();
        props.setLocalDir(tempDir.resolve("lake-g").toString());
        return new BacktestEngineService(
                mock(DuckDbEngine.class), mock(LocalLakeStorage.class), mock(LakeCatalogRepository.class),
                mock(HistoricalPriceBackfillService.class),
                new IndianCostModel(), new IndianTaxModel(), new PortfolioRiskSizer(),
                new TearSheetCalculator(), mock(JdbcTemplate.class), props);
    }

    private record GoldenFixture(TreeMap<LocalDate, Map<String, BacktestEngineService.DailyBar>> bars, LocalDate splitDate) {}

    private GoldenFixture buildGoldenBars() {
        TreeMap<LocalDate, Map<String, BacktestEngineService.DailyBar>> bars = new TreeMap<>();
        LocalDate d = LocalDate.of(2023, 1, 2);
        LocalDate splitDate = null;
        int tradingDays = 0;
        double[] prices = {100.0, 100.0, 100.0, 100.0};
        String[] syms = {"ALPHA", "BETA", "GAMMA", "DELISTCO"};
        String[] secs = {"IT", "Energy", "Healthcare", "Industrials"};
        double[] drifts = {0.0012, 0.0008, 0.0006, 0.0018};

        while (tradingDays < 320) {
            if (d.getDayOfWeek() != DayOfWeek.SATURDAY && d.getDayOfWeek() != DayOfWeek.SUNDAY) {
                if (tradingDays == 275) splitDate = d;
                Map<String, BacktestEngineService.DailyBar> dayMap = new LinkedHashMap<>();
                for (int i = 0; i < syms.length; i++) {
                    prices[i] *= (1.0 + drifts[i]);
                    double rawPrice = (i == 0 && tradingDays >= 275) ? prices[i] / 2.0 : prices[i];
                    boolean circuit = (i == 0 && tradingDays == 253); // T+1 after day 252 rebalance
                    // Thin ADV on BETA so 5% cap forces partial fills
                    double adv = (i == 1) ? 800_000.0 : 500_000_000.0;
                    boolean delisted = (i == 3 && tradingDays == 300);
                    dayMap.put(syms[i], new BacktestEngineService.DailyBar(
                            syms[i], secs[i], d, rawPrice, rawPrice, prices[i], prices[i],
                            adv, circuit, (tradingDays == 280 ? 2.0 : 0.0), delisted));
                }
                bars.put(d, dayMap);
                tradingDays++;
            }
            d = d.plusDays(1);
        }
        return new GoldenFixture(bars, splitDate);
    }

    private static LakeCatalogRepository inMemoryCatalog() {
        LakeCatalogRepository repo = mock(LakeCatalogRepository.class);
        Map<String, LakeCatalogRepository.ActiveDataset> store = new HashMap<>();
        when(repo.startIngestionRun(anyString(), anyString(), anyString())).thenAnswer(inv -> UUID.randomUUID());
        doAnswer(inv -> {
            String key = inv.getArgument(0);
            store.put(key, new LakeCatalogRepository.ActiveDataset(
                    key, inv.getArgument(1), inv.getArgument(2), inv.getArgument(3), inv.getArgument(4), inv.getArgument(6)));
            return null;
        }).when(repo).upsertDatasetVersion(anyString(), anyString(), anyLong(), anyString(), anyLong(), anyLong(), anyString(), anyString());
        when(repo.findActiveDataset(anyString())).thenAnswer(inv -> Optional.ofNullable(store.get(inv.getArgument(0))));
        return repo;
    }
}

package com.gyanwire.analytics.backtest;

import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import com.gyanwire.analytics.duckdb.DuckDbEngine;
import com.gyanwire.analytics.duckdb.LakeCatalogRepository;
import com.gyanwire.analytics.duckdb.LakeStorage;
import com.gyanwire.analytics.pipeline.HistoricalPriceBackfillService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Deque;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;

/**
 * UC7: Hardened raw-price `T+1 raw_open` event-driven Backtest Simulator.
 *
 * Implements:
 * - FIFO tax lots with corporate-action adjustments (split, bonus, demerger cost-basis allocation)
 * - `<= 5% ADV_20` daily participation cap + partial fills + dynamic slippage
 * - Circuit-locked fill deferral (`circuit_locked=true`)
 * - Calibrated delisting sensitivity (`-30%`, `-60%`, `-100%`)
 * - Unified hysteresis (`enter >= 90`, `hold >= 60`, `exit < 60`)
 * - 12-1M Momentum + Quality baseline + multi-factor strategy hooks
 * - Parameter sweep cap (`<= 25` sets) & `backtest_trials` tracking for DSR
 */
@Service
public class BacktestEngineService {

    public static final int MAX_SWEEP_SETS = 25;

    public record BacktestRequest(
            String strategy,
            double initialCapitalInr,
            String rebalanceFrequency,
            double targetAnnualVolPct,
            double delistingHaircutPct,
            int years,
            int parameterSweepCount) {}

    public record DailyBar(
            String symbol,
            String sector,
            LocalDate date,
            double rawOpen,
            double rawClose,
            double splitAdjClose,
            double trAdjClose,
            double adv20Inr,
            boolean circuitLocked,
            double cashDividendPerShare,
            boolean delistedOnDate) {}

    public record CorporateActionEvent(
            String symbol,
            LocalDate exDate,
            String actionType, // SPLIT, BONUS, DEMERGER
            double ratio,      // e.g. 2.0 for 2:1 split or 1:1 bonus
            double parentCostAllocation) {} // e.g. 0.70 for demerger

    public static final class TaxLot {
        public final LocalDate buyDate;
        public double quantity;
        public double costBasisPerShare;
        public final Double fmvJan312018;

        public TaxLot(LocalDate buyDate, double quantity, double costBasisPerShare, Double fmvJan312018) {
            this.buyDate = buyDate;
            this.quantity = quantity;
            this.costBasisPerShare = costBasisPerShare;
            this.fmvJan312018 = fmvJan312018;
        }
    }

    public record PendingOrder(
            String symbol,
            boolean isBuy,
            double remainingShares,
            String reason) {}

    public record SimulationResult(
            String strategy,
            double initialCapitalInr,
            double finalEquityInr,
            double totalCostsInr,
            double totalTaxesInr,
            double totalDividendsNetInr,
            double totalCashYieldInr,
            int executedFills,
            int deferredCircuitFills,
            int partialFills,
            int delistingLiquidations,
            TearSheetCalculator.TearSheet tearSheet,
            List<Map<String, Object>> equityCurveSample) {}

    private final DuckDbEngine duckDb;
    private final LakeStorage storage;
    private final LakeCatalogRepository catalog;
    private final HistoricalPriceBackfillService backfill;
    private final IndianCostModel costModel;
    private final IndianTaxModel taxModel;
    private final PortfolioRiskSizer riskSizer;
    private final TearSheetCalculator tearSheetCalculator;
    private final JdbcTemplate jdbc;
    private final AnalyticsProperties props;

    public BacktestEngineService(
            DuckDbEngine duckDb,
            LakeStorage storage,
            LakeCatalogRepository catalog,
            HistoricalPriceBackfillService backfill,
            IndianCostModel costModel,
            IndianTaxModel taxModel,
            PortfolioRiskSizer riskSizer,
            TearSheetCalculator tearSheetCalculator,
            JdbcTemplate jdbc,
            AnalyticsProperties props) {
        this.duckDb = duckDb;
        this.storage = storage;
        this.catalog = catalog;
        this.backfill = backfill;
        this.costModel = costModel;
        this.taxModel = taxModel;
        this.riskSizer = riskSizer;
        this.tearSheetCalculator = tearSheetCalculator;
        this.jdbc = jdbc;
        this.props = props;
    }

    public SimulationResult runFromLake(UUID userId, BacktestRequest req) {
        int sweeps = Math.max(1, req.parameterSweepCount());
        if (sweeps > MAX_SWEEP_SETS) {
            throw new IllegalArgumentException("Parameter sweep exceeds maximum cap of " + MAX_SWEEP_SETS + " sets.");
        }
        Path pricesPath = resolvePricesPath();
        int lookbackYrs = Math.max(1, Math.min(req.years() <= 0 ? 5 : req.years(), 10));

        List<Map<String, Object>> rawRows = duckDb.queryRows("""
                SELECT symbol, sector, trade_date, raw_open, raw_close,
                       split_adj_close, tr_adj_close, adv20_inr, circuit_locked
                FROM read_parquet(?)
                WHERE trade_date >= (SELECT MAX(trade_date) FROM read_parquet(?)) - CAST(? AS INTEGER) * INTERVAL '365' DAY
                ORDER BY trade_date, symbol
                """, List.of(pricesPath.toAbsolutePath().toString(), pricesPath.toAbsolutePath().toString(), lookbackYrs), 500_000);

        // Note: queryRows clamps at MAX_API_ROWS=5000 for API endpoints; for full backtest simulation
        // read through duckDb.query directly with bounded memory!
        TreeMap<LocalDate, Map<String, DailyBar>> byDate = loadBarsDirect(pricesPath, lookbackYrs);
        Map<String, Double> qualityScores = loadQualityScores();

        int trialCount = recordAndCountUserTrials(userId, req.strategy(), sweeps);
        return simulateBaseline(
                byDate,
                List.of(),
                qualityScores,
                req.initialCapitalInr() <= 0 ? 1_000_000.0 : req.initialCapitalInr(),
                req.targetAnnualVolPct() <= 0 ? 0.15 : req.targetAnnualVolPct() / 100.0,
                req.delistingHaircutPct() <= 0 ? 0.60 : req.delistingHaircutPct() / 100.0,
                trialCount,
                req.strategy() == null ? "BASELINE_MOM_QUALITY" : req.strategy());
    }

    /**
     * Core deterministic raw-price `T+1 raw_open` simulator — also directly invoked by
     * the Golden-Scenario, TRI-replication, and vectorized cross-check test suites.
     */
    public SimulationResult simulateBaseline(
            TreeMap<LocalDate, Map<String, DailyBar>> barsByDate,
            List<CorporateActionEvent> corporateActions,
            Map<String, Double> qualityScores,
            double initialCapitalInr,
            double targetAnnualVol,
            double delistingHaircut,
            int userTrialCount,
            String strategyName) {

        Map<LocalDate, List<CorporateActionEvent>> caByDate = new HashMap<>();
        for (CorporateActionEvent ca : corporateActions) {
            caByDate.computeIfAbsent(ca.exDate(), k -> new ArrayList<>()).add(ca);
        }

        double cash = initialCapitalInr;
        Map<String, Deque<TaxLot>> lotsBySymbol = new HashMap<>();
        List<PendingOrder> pendingOrders = new ArrayList<>();
        IndianTaxModel.TaxLedgerState taxState = new IndianTaxModel.TaxLedgerState();
        Map<String, List<Double>> trHistory = new HashMap<>();

        double totalCosts = 0.0;
        double totalDivsNet = 0.0;
        double totalCashYield = 0.0;
        double totalTurnoverValue = 0.0;
        int executedFills = 0;
        int deferredCircuit = 0;
        int partialFills = 0;
        int delistingLiquidations = 0;

        List<Double> equityCurve = new ArrayList<>();
        List<Map<String, Object>> curveSample = new ArrayList<>();
        List<Double> advSamples = new ArrayList<>();
        int dayIdx = 0;

        for (var entry : barsByDate.entrySet()) {
            LocalDate date = entry.getKey();
            Map<String, DailyBar> todayBars = entry.getValue();

            // 1. Apply corporate actions on ex-date to raw-price lots
            for (CorporateActionEvent ca : caByDate.getOrDefault(date, List.of())) {
                Deque<TaxLot> symLots = lotsBySymbol.get(ca.symbol());
                if (symLots == null) continue;
                for (TaxLot lot : symLots) {
                    if ("SPLIT".equalsIgnoreCase(ca.actionType()) || "BONUS".equalsIgnoreCase(ca.actionType())) {
                        lot.quantity *= ca.ratio();
                        lot.costBasisPerShare /= ca.ratio();
                    } else if ("DEMERGER".equalsIgnoreCase(ca.actionType())) {
                        lot.costBasisPerShare *= ca.parentCostAllocation();
                    }
                }
            }

            // 2. Credit dividends net of TDS & accrue daily idle cash yield
            for (var symEntry : lotsBySymbol.entrySet()) {
                DailyBar b = todayBars.get(symEntry.getKey());
                if (b != null && b.cashDividendPerShare() > 0) {
                    double sh = totalShares(symEntry.getValue());
                    double netDiv = taxModel.netDividendAfterTds(sh * b.cashDividendPerShare());
                    cash += netDiv;
                    totalDivsNet += netDiv;
                }
            }
            double yieldToday = taxModel.dailyIdleCashYield(cash, 0.06);
            cash += yieldToday;
            totalCashYield += yieldToday;

            // 3. Execute T+1 raw_open pending orders (honoring circuit locks & <= 5% ADV_20 cap)
            List<PendingOrder> carryForward = new ArrayList<>();
            // Process sells before buys to free cash cleanly
            pendingOrders.sort(Comparator.comparing(PendingOrder::isBuy));
            for (PendingOrder ord : pendingOrders) {
                DailyBar bar = todayBars.get(ord.symbol());
                if (bar == null || bar.rawOpen() <= 0) {
                    carryForward.add(ord);
                    continue;
                }
                if (bar.circuitLocked()) {
                    deferredCircuit++;
                    carryForward.add(ord);
                    continue;
                }
                double maxVal = costModel.maxFillableValueInr(bar.adv20Inr(), 0.05);
                double maxShares = maxVal > 0 ? Math.floor(maxVal / bar.rawOpen()) : ord.remainingShares();
                double fillShares = Math.min(ord.remainingShares(), Math.max(1.0, maxShares));
                if (ord.isBuy()) {
                    double affordable = Math.floor((cash * 0.992) / bar.rawOpen());
                    fillShares = Math.min(fillShares, Math.max(0.0, affordable));
                }
                if (fillShares <= 0.0) continue;

                double fillVal = fillShares * bar.rawOpen();
                IndianCostModel.CostBreakdown cost = costModel.estimate(date, ord.isBuy(), fillVal, bar.adv20Inr(), 0.02);

                if (ord.isBuy()) {
                    double totalOut = fillVal + cost.totalCostInr();
                    if (totalOut <= cash) {
                        cash -= totalOut;
                        totalCosts += cost.totalCostInr();
                        totalTurnoverValue += fillVal;
                        lotsBySymbol.computeIfAbsent(ord.symbol(), k -> new ArrayDeque<>())
                                .addLast(new TaxLot(date, fillShares, bar.rawOpen(), null));
                        executedFills++;
                    }
                } else {
                    Deque<TaxLot> symLots = lotsBySymbol.get(ord.symbol());
                    double toSell = fillShares;
                    double soldShares = 0.0;
                    if (symLots != null) {
                        while (toSell > 1e-6 && !symLots.isEmpty()) {
                            TaxLot lot = symLots.peekFirst();
                            double take = Math.min(toSell, lot.quantity);
                            taxModel.settleRealizedLot(taxState, lot.buyDate, date, take,
                                    lot.costBasisPerShare, lot.fmvJan312018, bar.rawOpen());
                            lot.quantity -= take;
                            if (lot.quantity <= 1e-6) symLots.pollFirst();
                            toSell -= take;
                            soldShares += take;
                        }
                    }
                    if (soldShares > 0) {
                        double grossProceeds = soldShares * bar.rawOpen();
                        cash += Math.max(0.0, grossProceeds - cost.totalCostInr());
                        totalCosts += cost.totalCostInr();
                        totalTurnoverValue += grossProceeds;
                        executedFills++;
                    }
                }

                double leftover = ord.remainingShares() - fillShares;
                if (leftover >= 1.0 && maxShares < ord.remainingShares()) {
                    partialFills++;
                    carryForward.add(new PendingOrder(ord.symbol(), ord.isBuy(), leftover, "PARTIAL_ADV_CAP"));
                }
            }
            pendingOrders = carryForward;

            // 4. Handle delisting events with calibrated haircut (-30/-60/-100%)
            for (DailyBar bar : todayBars.values()) {
                if (bar.delistedOnDate()) {
                    Deque<TaxLot> symLots = lotsBySymbol.remove(bar.symbol());
                    if (symLots != null && !symLots.isEmpty()) {
                        double recoveryPrice = bar.rawClose() * Math.max(0.0, 1.0 - delistingHaircut);
                        while (!symLots.isEmpty()) {
                            TaxLot lot = symLots.pollFirst();
                            taxModel.settleRealizedLot(taxState, lot.buyDate, date, lot.quantity,
                                    lot.costBasisPerShare, lot.fmvJan312018, recoveryPrice);
                            cash += lot.quantity * recoveryPrice;
                        }
                        delistingLiquidations++;
                    }
                }
            }

            // 5. Mark-to-market equity & record history (using raw_close on raw-share lots)
            double holdingsValue = 0.0;
            for (var symEntry : lotsBySymbol.entrySet()) {
                DailyBar b = todayBars.get(symEntry.getKey());
                if (b != null) {
                    holdingsValue += totalShares(symEntry.getValue()) * b.rawClose();
                }
            }
            double equity = cash + holdingsValue - taxState.getCumulativeTaxPaid();
            equityCurve.add(Math.max(1.0, equity));
            if (dayIdx % 21 == 0 || dayIdx == barsByDate.size() - 1) {
                curveSample.add(Map.of("date", date.toString(), "equityInr", Math.round(equity)));
            }

            for (DailyBar b : todayBars.values()) {
                trHistory.computeIfAbsent(b.symbol(), k -> new ArrayList<>()).add(b.trAdjClose());
                if (b.adv20Inr() > 0) advSamples.add(b.adv20Inr());
            }

            // 6. Monthly signal generation (rebalance every 21 trading days after warmup) -> queued for T+1 raw_open
            if (dayIdx >= 252 && dayIdx % 21 == 0) {
                enqueueMonthlyRebalanceOrders(todayBars, trHistory, qualityScores, lotsBySymbol,
                        Math.max(1.0, cash + holdingsValue), targetAnnualVol, pendingOrders);
            }
            dayIdx++;
        }

        double years = Math.max(0.1, equityCurve.size() / 252.0);
        double avgEq = equityCurve.stream().mapToDouble(Double::doubleValue).average().orElse(initialCapitalInr);
        double annTurnover = avgEq > 0 ? (totalTurnoverValue / 2.0 / avgEq) / years : 0.0;
        double medianAdv = median(advSamples);

        TearSheetCalculator.TearSheet ts = tearSheetCalculator.compute(
                equityCurve, 0.065, annTurnover, medianAdv, userTrialCount);

        return new SimulationResult(
                strategyName,
                initialCapitalInr,
                Math.round(equityCurve.isEmpty() ? initialCapitalInr : equityCurve.get(equityCurve.size() - 1)),
                Math.round(totalCosts),
                Math.round(taxState.getCumulativeTaxPaid()),
                Math.round(totalDivsNet),
                Math.round(totalCashYield),
                executedFills,
                deferredCircuit,
                partialFills,
                delistingLiquidations,
                ts,
                curveSample);
    }

    /**
     * 12-1M Momentum + Quality baseline with unified hysteresis (`enter >= 90`, `hold >= 60`, `exit < 60`)
     * and constrained QP risk sizing.
     */
    private void enqueueMonthlyRebalanceOrders(
            Map<String, DailyBar> todayBars,
            Map<String, List<Double>> trHistory,
            Map<String, Double> qualityScores,
            Map<String, Deque<TaxLot>> lotsBySymbol,
            double nav,
            double targetAnnualVol,
            List<PendingOrder> pendingOrders) {

        record Candidate(String symbol, String sector, double rawComposite, double closePrice) {}
        List<Candidate> cands = new ArrayList<>();
        for (DailyBar bar : todayBars.values()) {
            List<Double> hist = trHistory.get(bar.symbol());
            if (hist == null || hist.size() < 252) continue;
            double p21 = hist.get(hist.size() - 22);
            double p252 = hist.get(hist.size() - 252);
            if (p252 <= 0 || p21 <= 0) continue;
            double mom12_1 = (p21 / p252) - 1.0;
            double qual = qualityScores.getOrDefault(bar.symbol(), 0.5);
            cands.add(new Candidate(bar.symbol(), bar.sector(), 0.6 * mom12_1 + 0.4 * qual, bar.rawClose()));
        }
        if (cands.isEmpty()) return;

        cands.sort(Comparator.comparingDouble(Candidate::rawComposite));
        int n = cands.size();
        List<Candidate> selected = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            Candidate c = cands.get(i);
            double pctRank = (i + 1.0) / n * 100.0;
            boolean currentlyHeld = totalShares(lotsBySymbol.get(c.symbol())) > 0.5;
            if ((currentlyHeld && pctRank >= 60.0) || (!currentlyHeld && pctRank >= 90.0)) {
                selected.add(c);
            }
        }
        // If strict 90th percentile yields < 3 names on small universes, include top 3
        if (selected.size() < Math.min(3, n)) {
            selected = new ArrayList<>(cands.subList(Math.max(0, n - 4), n));
        }

        // Build weekly return matrix for Ledoit-Wolf covariance
        int m = selected.size();
        int weeks = 40;
        double[][] weekly = new double[m][weeks];
        double[] scores = new double[m];
        List<String> sectors = new ArrayList<>(m);
        for (int i = 0; i < m; i++) {
            Candidate c = selected.get(i);
            scores[i] = Math.max(0.1, c.rawComposite() + 1.0);
            sectors.add(c.sector());
            List<Double> hist = trHistory.get(c.symbol());
            int end = hist.size() - 1;
            for (int w = 0; w < weeks; w++) {
                int idxNow = Math.max(1, end - w * 5);
                int idxPrev = Math.max(0, idxNow - 5);
                double p0 = hist.get(idxPrev);
                double p1 = hist.get(idxNow);
                weekly[i][weeks - 1 - w] = p0 > 0 ? (p1 / p0 - 1.0) : 0.0;
            }
        }
        double[][] cov = riskSizer.ledoitWolfWeeklyCovariance(weekly, 0.25);
        PortfolioRiskSizer.SizingResult sized = riskSizer.solveConstrainedWeights(
                scores, cov, sectors, targetAnnualVol, 0.15, 0.35);

        Map<String, Double> targetWeights = new HashMap<>();
        for (int i = 0; i < m; i++) {
            targetWeights.put(selected.get(i).symbol(), sized.weights()[i]);
        }

        // Queue sells for exited or overweight names, buys for underweight/new names (for T+1 raw_open)
        for (var e : lotsBySymbol.entrySet()) {
            double heldSh = totalShares(e.getValue());
            if (heldSh < 1.0) continue;
            DailyBar b = todayBars.get(e.getKey());
            if (b == null || b.rawClose() <= 0) continue;
            double targetW = targetWeights.getOrDefault(e.getKey(), 0.0);
            double targetSh = Math.floor((nav * targetW) / b.rawClose());
            if (heldSh - targetSh >= 1.0) {
                pendingOrders.add(new PendingOrder(e.getKey(), false, heldSh - targetSh,
                        targetW <= 0 ? "HYSTERESIS_EXIT" : "REBALANCE_TRIM"));
            }
        }
        for (var e : targetWeights.entrySet()) {
            DailyBar b = todayBars.get(e.getKey());
            if (b == null || b.rawClose() <= 0 || e.getValue() <= 0) continue;
            double heldSh = totalShares(lotsBySymbol.get(e.getKey()));
            double targetSh = Math.floor((nav * e.getValue()) / b.rawClose());
            if (targetSh - heldSh >= 1.0) {
                pendingOrders.add(new PendingOrder(e.getKey(), true, targetSh - heldSh, "REBALANCE_BUY"));
            }
        }
    }

    private TreeMap<LocalDate, Map<String, DailyBar>> loadBarsDirect(Path pricesPath, int years) {
        TreeMap<LocalDate, Map<String, DailyBar>> map = new TreeMap<>();
        duckDb.query(conn -> {
            String sql = """
                    SELECT symbol, sector, trade_date, raw_open, raw_close,
                           split_adj_close, tr_adj_close, adv20_inr, circuit_locked
                    FROM read_parquet(?)
                    WHERE trade_date >= (SELECT MAX(trade_date) FROM read_parquet(?)) - CAST(? AS INTEGER) * INTERVAL '365' DAY
                    ORDER BY trade_date, symbol
                    """;
            try (var ps = conn.prepareStatement(sql)) {
                ps.setString(1, pricesPath.toAbsolutePath().toString());
                ps.setString(2, pricesPath.toAbsolutePath().toString());
                ps.setInt(3, years);
                try (var rs = ps.executeQuery()) {
                    while (rs.next()) {
                        LocalDate d = rs.getDate("trade_date").toLocalDate();
                        DailyBar bar = new DailyBar(
                                rs.getString("symbol"),
                                rs.getString("sector"),
                                d,
                                rs.getDouble("raw_open"),
                                rs.getDouble("raw_close"),
                                rs.getDouble("split_adj_close"),
                                rs.getDouble("tr_adj_close"),
                                rs.getDouble("adv20_inr"),
                                rs.getBoolean("circuit_locked"),
                                0.0,
                                false);
                        map.computeIfAbsent(d, k -> new LinkedHashMap<>()).put(bar.symbol(), bar);
                    }
                }
            }
            return null;
        });
        return map;
    }

    private Map<String, Double> loadQualityScores() {
        Map<String, Double> scores = new HashMap<>();
        var active = catalog.findActiveDataset(HistoricalPriceBackfillService.DATASET_FUNDAMENTALS_CURRENT);
        if (active.isEmpty()) return scores;
        Path p = storage.resolveReadablePath(active.get().activeUri());
        if (!Files.exists(p)) return scores;
        var rows = duckDb.queryRows(
                "SELECT symbol, roe_pct, debt_to_equity, opm_pct FROM read_parquet(?)",
                List.of(p.toAbsolutePath().toString()), 500);
        for (var r : rows) {
            String sym = String.valueOf(r.get("symbol"));
            double roe = r.get("roe_pct") instanceof Number n ? n.doubleValue() : 15.0;
            double de = r.get("debt_to_equity") instanceof Number n ? n.doubleValue() : 0.5;
            double opm = r.get("opm_pct") instanceof Number n ? n.doubleValue() : 15.0;
            scores.put(sym, (roe / 40.0) + (opm / 40.0) - (de * 0.2));
        }
        return scores;
    }

    private int recordAndCountUserTrials(UUID userId, String strategy, int sweepCount) {
        if (userId == null) return Math.max(1, sweepCount);
        try {
            jdbc.update("""
                    INSERT INTO backtest_trials (user_id, strategy_name, parameter_hash, sweep_size, created_at)
                    VALUES (?, ?, ?, ?, now())
                    """, userId, strategy == null ? "BASELINE" : strategy, UUID.randomUUID().toString(), sweepCount);
            Integer total = jdbc.queryForObject(
                    "SELECT COALESCE(SUM(sweep_size), 1) FROM backtest_trials WHERE user_id = ?",
                    Integer.class, userId);
            return total == null ? sweepCount : Math.max(1, total);
        } catch (RuntimeException ex) {
            return Math.max(1, sweepCount);
        }
    }

    private Path resolvePricesPath() {
        var active = catalog.findActiveDataset(HistoricalPriceBackfillService.DATASET_PRICES_DAILY);
        if (active.isPresent()) {
            Path p = storage.resolveReadablePath(active.get().activeUri());
            if (Files.exists(p)) return p;
        }
        if (!props.isApiOnly()) {
            backfill.ensureSampleLakeReady(5);
            var seeded = catalog.findActiveDataset(HistoricalPriceBackfillService.DATASET_PRICES_DAILY);
            if (seeded.isPresent()) return storage.resolveReadablePath(seeded.get().activeUri());
        }
        throw new IllegalStateException("Prices dataset not available for backtest.");
    }

    private static double totalShares(Deque<TaxLot> lots) {
        if (lots == null || lots.isEmpty()) return 0.0;
        double s = 0.0;
        for (TaxLot l : lots) s += l.quantity;
        return s;
    }

    private static double median(List<Double> values) {
        if (values.isEmpty()) return 5e7;
        List<Double> copy = new ArrayList<>(values);
        copy.sort(Double::compareTo);
        return copy.get(copy.size() / 2);
    }
}

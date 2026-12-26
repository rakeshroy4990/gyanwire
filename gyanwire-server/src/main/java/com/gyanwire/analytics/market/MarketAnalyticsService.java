package com.gyanwire.analytics.market;

import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import com.gyanwire.analytics.duckdb.DuckDbEngine;
import com.gyanwire.analytics.duckdb.DuckDbQueryGuard;
import com.gyanwire.analytics.duckdb.LakeCatalogRepository;
import com.gyanwire.analytics.duckdb.LakeStorage;
import com.gyanwire.analytics.pipeline.HistoricalPriceBackfillService;
import com.gyanwire.stocks.FundamentalsService;
import com.gyanwire.stocks.YahooChartService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;

import java.io.BufferedWriter;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.sql.Statement;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.ConcurrentHashMap;

/**
 * UC1 (10-Year Stock Price Analytics via DuckDB window functions on dual-adjusted Parquet,
 * with automatic Yahoo NSE/BSE fetch + DuckDB Parquet write-through cache for any user holding
 * or searched ticker not yet in the primary lake) and UC3 (Columnar sector & cap-tier aggregations).
 */
@Service
public class MarketAnalyticsService {

    private static final Logger log = LoggerFactory.getLogger(MarketAnalyticsService.class);
    public static final String DATASET_YAHOO_PRICES_CACHE = "silver_prices_yahoo_cache";
    private static final int YAHOO_PARQUET_FRESH_DAYS = 3;
    private final Set<String> flatRangeRefreshAttempted = ConcurrentHashMap.newKeySet();

    private final DuckDbEngine duckDb;
    private final LakeStorage storage;
    private final LakeCatalogRepository catalog;
    private final HistoricalPriceBackfillService backfill;
    private final AnalyticsProperties props;
    private final ObjectProvider<YahooChartService> yahooChartProvider;
    private final ObjectProvider<FundamentalsService> tickertapeFundamentalsProvider;
    private final Object yahooCacheLock = new Object();

    public MarketAnalyticsService(
            DuckDbEngine duckDb,
            LakeStorage storage,
            LakeCatalogRepository catalog,
            HistoricalPriceBackfillService backfill,
            AnalyticsProperties props,
            ObjectProvider<YahooChartService> yahooChartProvider,
            ObjectProvider<FundamentalsService> tickertapeFundamentalsProvider) {
        this.duckDb = duckDb;
        this.storage = storage;
        this.catalog = catalog;
        this.backfill = backfill;
        this.props = props;
        this.yahooChartProvider = yahooChartProvider;
        this.tickertapeFundamentalsProvider = tickertapeFundamentalsProvider;
    }

    /**
     * UC1: Computes 10Y CAGR (`tr_adj_close`), annualized volatility, max drawdown,
     * SMA-50 / SMA-200, RSI-14, period high/low, and recent price series for any Indian equity symbol.
     *
     * Lookup order (prioritizing real NSE/BSE prices while minimizing external web calls):
     * 1. DuckDB Yahoo write-through cache (`silver/prices_yahoo_cache.parquet`) if fresh (<= 3 days) -> 0 web calls.
     * 2. Live `YahooChartService` fetch (always 10Y window once so 1Y/3Y/5Y/10Y toggles never re-fetch),
     *    backed by Postgres `web_response_cache`, then persisted into `silver/prices_yahoo_cache.parquet`.
     * 3. If Yahoo is unreachable and an older Parquet copy exists in `silver/prices_yahoo_cache.parquet`,
     *    serve the stale DuckDB Parquet copy cleanly.
     * 4. Offline/seeded fallback: primary DuckDB Parquet (`silver/prices_daily.parquet`).
     */
    public Map<String, Object> analyze10YStock(String rawSymbol, int years) {
        String symbol = DuckDbQueryGuard.requireSymbol(rawSymbol);
        int lookbackYears = Math.max(1, Math.min(years, 15));

        // 1. Write-through DuckDB Yahoo cache Parquet (real NSE/BSE data, 0 external web calls if fresh)
        Path yahooCachePath = resolveYahooCacheParquet();
        Map<String, Object> cached = yahooCachePath == null
                ? null
                : queryParquetAnalytics(yahooCachePath, symbol, lookbackYears, "DUCKDB_YAHOO_CACHE");
        if (cached != null && isFreshEndDate(cached.get("end_date"))) {
            if (!lacksDistinctDailyRange(cached) || flatRangeRefreshAttempted.contains(symbol)) {
                return finishWindow(cached, lookbackYears);
            }
            flatRangeRefreshAttempted.add(symbol);
        }

        // 2. Fetch full 10Y real NSE/BSE window once from Yahoo & persist into DuckDB Parquet
        Map<String, Object> live = fetchAndPersistYahoo(symbol, lookbackYears);
        if (live != null) {
            return finishWindow(live, lookbackYears);
        }

        // 3. Offline resilience: if Yahoo failed, serve stale DuckDB Yahoo Parquet copy if available
        if (cached != null) {
            cached.put("source", "DUCKDB_YAHOO_CACHE_STALE");
            return finishWindow(cached, lookbackYears);
        }

        // 4. Seeded lake is unadjusted sample history. Use it only when Yahoo is not configured.
        YahooChartService yahoo = yahooChartProvider == null ? null : yahooChartProvider.getIfAvailable();
        if (yahoo == null) {
            Path pricesPath = resolvePricesParquet();
            Map<String, Object> primary = queryParquetAnalytics(pricesPath, symbol, lookbackYears, "DUCKDB_LAKE");
            if (primary != null) {
                return finishWindow(primary, lookbackYears);
            }
        }

        return Map.of(
                "symbol", symbol,
                "found", false,
                "message", "No NSE/BSE price history found for " + symbol + ". Check the ticker symbol and try again.");
    }

    private Map<String, Object> queryParquetAnalytics(Path parquetPath, String symbol, int lookbackYears, String source) {
        List<Map<String, Object>> summaryRows = duckDb.queryRows("""
                WITH base AS (
                    SELECT symbol, sector, cap_tier, trade_date,
                           raw_close, split_adj_close, tr_adj_close, volume, adv20_inr,
                           LAG(raw_close) OVER (ORDER BY trade_date) AS prev_raw,
                           LAG(tr_adj_close) OVER (ORDER BY trade_date) AS prev_tr,
                           AVG(raw_close) OVER (ORDER BY trade_date ROWS BETWEEN 49 PRECEDING AND CURRENT ROW) AS sma50,
                           AVG(raw_close) OVER (ORDER BY trade_date ROWS BETWEEN 199 PRECEDING AND CURRENT ROW) AS sma200,
                           MAX(tr_adj_close) OVER (ORDER BY trade_date ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS running_peak
                    FROM read_parquet(?)
                    WHERE symbol = ?
                      AND trade_date >= CURRENT_DATE - INTERVAL '15' YEAR
                ),
                filtered AS (
                    SELECT *,
                           CASE WHEN prev_tr > 0 THEN LN(tr_adj_close / prev_tr) ELSE NULL END AS log_ret,
                           CASE WHEN prev_raw > 0 THEN GREATEST(raw_close - prev_raw, 0) ELSE 0 END AS gain,
                           CASE WHEN prev_raw > 0 THEN GREATEST(prev_raw - raw_close, 0) ELSE 0 END AS loss,
                           (tr_adj_close / NULLIF(running_peak, 0) - 1.0) AS drawdown
                    FROM base
                    WHERE trade_date >= (SELECT MAX(trade_date) FROM base) - CAST(? AS INTEGER) * INTERVAL '365' DAY
                ),
                rsi_calc AS (
                    SELECT *,
                           AVG(gain) OVER (ORDER BY trade_date ROWS BETWEEN 13 PRECEDING AND CURRENT ROW) AS avg_gain14,
                           AVG(loss) OVER (ORDER BY trade_date ROWS BETWEEN 13 PRECEDING AND CURRENT ROW) AS avg_loss14
                    FROM filtered
                )
                SELECT
                    ANY_VALUE(symbol) AS symbol,
                    ANY_VALUE(sector) AS sector,
                    ANY_VALUE(cap_tier) AS cap_tier,
                    COUNT(*) AS trading_days,
                    MIN(trade_date) AS start_date,
                    MAX(trade_date) AS end_date,
                    FIRST(tr_adj_close ORDER BY trade_date) AS first_tr_close,
                    LAST(tr_adj_close ORDER BY trade_date) AS last_tr_close,
                    LAST(raw_close ORDER BY trade_date) AS last_raw_close,
                    CASE WHEN COUNT(*) >= 50 THEN LAST(sma50 ORDER BY trade_date) END AS sma50,
                    CASE WHEN COUNT(*) >= 200 THEN LAST(sma200 ORDER BY trade_date) END AS sma200,
                    CAST(NULL AS DOUBLE) AS sma252,
                    MAX(split_adj_close) AS period_high,
                    MIN(split_adj_close) AS period_low,
                    MIN(drawdown) AS max_drawdown,
                    STDDEV_SAMP(log_ret) * SQRT(252.0) AS annualized_vol,
                    CASE WHEN COUNT(*) >= 15 THEN LAST(CASE WHEN avg_loss14 = 0 THEN 100.0 ELSE 100.0 - (100.0 / (1.0 + avg_gain14 / avg_loss14)) END ORDER BY trade_date) END AS rsi14,
                    LAST(adv20_inr ORDER BY trade_date) AS adv20_inr
                FROM rsi_calc
                """, List.of(parquetPath.toAbsolutePath().toString(), symbol, lookbackYears), 1);

        if (summaryRows.isEmpty() || summaryRows.get(0).get("symbol") == null) {
            return null;
        }
        Map<String, Object> row = new LinkedHashMap<>(summaryRows.get(0));
        Double firstTr = positiveOrNull(row.get("first_tr_close"));
        Double lastTr = positiveOrNull(row.get("last_tr_close"));
        long days = row.get("trading_days") instanceof Number n ? n.longValue() : 0L;
        LocalDate start = parseDate(row.get("start_date"));
        LocalDate end = parseDate(row.get("end_date"));
        Double cagrPct = WindowReturn.annualizedReturnPct(firstTr, lastTr, start, end, days, lookbackYears);
        double vol = num(row.get("annualized_vol"));
        Double sharpeApprox = cagrPct == null ? null : WindowReturn.sharpe(cagrPct / 100.0, vol);

        row.put("found", true);
        row.put("source", source);
        row.put("yearsRequested", lookbackYears);
        row.put("cagrPct", cagrPct == null ? null : r2(cagrPct));
        row.put("annualizedVolPct", r2(vol * 100.0));
        row.put("maxDrawdownPct", r2(num(row.get("max_drawdown")) * 100.0));
        row.put("sharpeVsRf65", sharpeApprox == null ? null : r2(sharpeApprox));
        row.put("sharpeRiskFreeRatePct", WindowReturn.RISK_FREE_RATE * 100.0);
        row.put("drawdownRecovered", drawdownRecovered(parquetPath, symbol, lookbackYears));
        applyFullHistoryAveragesAndRsi(row, parquetPath, symbol);

        List<Map<String, Object>> series = duckDb.queryRows("""
                SELECT trade_date, raw_close, raw_high, raw_low, split_adj_close, tr_adj_close, volume
                FROM read_parquet(?)
                WHERE symbol = ?
                ORDER BY trade_date DESC
                LIMIT 260
                """, List.of(parquetPath.toAbsolutePath().toString(), symbol), 260);
        row.put("recentSeries", series);
        Map<String, Object> fundamentals = findFundamentals(symbol);
        if (fundamentals != null) {
            row.put("fundamentals", fundamentals);
        }
        return row;
    }

    /**
     * Fetches full 10Y history once via `YahooChartService` (NSE `.NS`, then BSE `.BO`) and persists
     * it into `silver/prices_yahoo_cache.parquet` so subsequent queries across any horizon (1Y/3Y/5Y/10Y)
     * run directly in DuckDB with zero external web calls.
     */
    private Map<String, Object> fetchAndPersistYahoo(String symbol, int lookbackYears) {
        YahooChartService yahoo = yahooChartProvider == null ? null : yahooChartProvider.getIfAvailable();
        if (yahoo == null) {
            return null;
        }
        int fetchDays = 3650; // Fetch 10Y once so 1Y/3Y/5Y/10Y toggles hit DuckDB with 0 extra web calls
        YahooChartService.ChartRead ns = readYahooBars(yahoo, symbol + ".NS", fetchDays);
        List<Map<String, Object>> bars = ns.bars();
        boolean savedCopy = ns.fromCache();
        if (bars.isEmpty()) {
            YahooChartService.ChartRead bo = readYahooBars(yahoo, symbol + ".BO", fetchDays);
            bars = bo.bars();
            savedCopy = bo.fromCache();
        }
        if (bars.size() < 20) {
            return null;
        }
        if (!barsHaveDistinctRange(bars)) {
            flatRangeRefreshAttempted.add(symbol);
        }

        // A saved Yahoo copy is not a live refresh. Do not write it back over a newer cache,
        // and do not treat a stale saved copy as today's price.
        if (savedCopy) {
            Map<String, Object> saved = computeFromRawBars(symbol, bars, lookbackYears);
            if (saved == null || !isFreshEndDate(saved.get("end_date"))) {
                return null;
            }
            saved.put("source", "DUCKDB_YAHOO_CACHE_STALE");
            return saved;
        }

        if (!props.isApiOnly()) {
            Path persisted = persistYahooBarsToParquet(symbol, bars);
            if (persisted != null) {
                Map<String, Object> fromParquet = queryParquetAnalytics(
                        persisted, symbol, lookbackYears, "DUCKDB_YAHOO_CACHE");
                if (fromParquet != null) {
                    return fromParquet;
                }
            }
        }

        // Fallback when running in read-only api-only mode or if Parquet write was skipped
        return computeFromRawBars(symbol, bars, lookbackYears);
    }

    private Path persistYahooBarsToParquet(String symbol, List<Map<String, Object>> bars) {
        synchronized (yahooCacheLock) {
            Path csv = null;
            Path nextParquet = null;
            try {
                csv = Files.createTempFile("yahoo-bars-", ".csv");
                nextParquet = Files.createTempFile("yahoo-cache-", ".parquet");
                long rowsWritten = writeYahooBarsCsv(csv, symbol, bars);
                if (rowsWritten == 0) return null;

                Path existing = resolveYahooCacheParquet();
                Path finalCsv = csv;
                Path finalParquet = nextParquet;
                long totalRows = duckDb.executeJobSql(conn -> {
                    try (Statement st = conn.createStatement()) {
                        String selectSql;
                        if (existing != null && Files.exists(existing)) {
                            selectSql = "SELECT * FROM read_parquet(" + DuckDbQueryGuard.sqlQuotePath(existing) + ") "
                                    + "WHERE symbol <> '" + symbol.replace("'", "''") + "' "
                                    + "UNION ALL "
                                    + "SELECT * FROM read_csv_auto(" + DuckDbQueryGuard.sqlQuotePath(finalCsv) + ")";
                        } else {
                            selectSql = "SELECT * FROM read_csv_auto(" + DuckDbQueryGuard.sqlQuotePath(finalCsv) + ")";
                        }
                        st.execute("COPY (SELECT * FROM (" + selectSql + ") ORDER BY symbol, trade_date) TO "
                                + DuckDbQueryGuard.sqlQuotePath(finalParquet)
                                + " (FORMAT PARQUET, COMPRESSION ZSTD, ROW_GROUP_SIZE 100000)");
                        try (var rs = st.executeQuery(
                                "SELECT COUNT(*) FROM read_parquet(" + DuckDbQueryGuard.sqlQuotePath(finalParquet) + ")")) {
                            return rs.next() ? rs.getLong(1) : rowsWritten;
                        }
                    }
                });

                long version = System.currentTimeMillis();
                String relPath = "silver/prices_yahoo_cache_v" + version + ".parquet";
                storage.publishImmutable(nextParquet, relPath);
                catalog.upsertDatasetVersion(
                        DATASET_YAHOO_PRICES_CACHE,
                        "silver",
                        version,
                        relPath,
                        totalRows,
                        Files.size(nextParquet),
                        sha256(nextParquet),
                        "v1");
                return storage.resolveReadablePath(relPath);
            } catch (Exception ex) {
                log.warn("Could not persist Yahoo bars for {} into DuckDB Parquet: {}", symbol, ex.getMessage());
                return null;
            } finally {
                deleteQuietly(csv);
                deleteQuietly(nextParquet);
            }
        }
    }

    private static long writeYahooBarsCsv(Path out, String symbol, List<Map<String, Object>> bars) throws IOException {
        int n = bars.size();
        double[] opens = new double[n];
        double[] highs = new double[n];
        double[] lows = new double[n];
        double[] rawCloses = new double[n];
        double[] adjCloses = new double[n];
        double[] volumes = new double[n];
        String[] dates = new String[n];
        int valid = 0;

        for (Map<String, Object> b : bars) {
            String d = b.get("date") == null ? "" : String.valueOf(b.get("date")).trim();
            double adj = num(b.get("close"));
            double rawClose = positiveOr(b.get("rawClose"), adj);
            double v = Math.max(0.0, num(b.get("volume")));
            if (d.length() < 10 || adj <= 0 || rawClose <= 0) continue;
            dates[valid] = d.substring(0, 10);
            adjCloses[valid] = adj;
            rawCloses[valid] = rawClose;
            opens[valid] = positiveOr(b.get("open"), rawClose);
            highs[valid] = positiveOr(b.get("high"), rawClose);
            lows[valid] = positiveOr(b.get("low"), rawClose);
            volumes[valid] = v;
            valid++;
        }
        if (valid == 0) return 0;

        try (BufferedWriter w = Files.newBufferedWriter(out, StandardCharsets.UTF_8)) {
            w.write("symbol,isin,sector,cap_tier,trade_date,raw_open,raw_high,raw_low,raw_close,split_adj_close,tr_adj_close,volume,adv20_inr,delivery_pct,hit_circuit\n");
            for (int i = 0; i < valid; i++) {
                double rawClose = rawCloses[i];
                double adj = adjCloses[i];
                double v = volumes[i];
                int advStart = Math.max(0, i - 19);
                double advSum = 0.0;
                for (int j = advStart; j <= i; j++) {
                    advSum += rawCloses[j] * volumes[j];
                }
                double adv20 = advSum / (i - advStart + 1);
                w.write(String.format(Locale.US,
                        "%s,,NSE/BSE,EQUITY,%s,%.2f,%.2f,%.2f,%.2f,%.2f,%.2f,%.0f,%.2f,0.0,false%n",
                        symbol, dates[i], opens[i], highs[i], lows[i], rawClose, adj, adj, v, adv20));
            }
        }
        return valid;
    }

    private Map<String, Object> computeFromRawBars(String symbol, List<Map<String, Object>> bars, int lookbackYears) {
        LocalDate cutoff = LocalDate.now().minusYears(lookbackYears);
        List<Map<String, Object>> window = new ArrayList<>();
        for (Map<String, Object> b : bars) {
            String ds = b.get("date") == null ? "" : String.valueOf(b.get("date")).trim();
            if (ds.length() >= 10) {
                try {
                    if (!LocalDate.parse(ds.substring(0, 10)).isBefore(cutoff)) {
                        window.add(b);
                    }
                } catch (RuntimeException ignored) {
                    window.add(b);
                }
            }
        }
        if (window.isEmpty()) {
            return null;
        }

        int n = window.size();
        double[] closes = new double[n];
        double[] rawCloses = new double[n];
        double[] vols = new double[n];
        for (int i = 0; i < n; i++) {
            closes[i] = num(window.get(i).get("close"));
            rawCloses[i] = positiveOr(window.get(i).get("rawClose"), closes[i]);
            vols[i] = num(window.get(i).get("volume"));
        }

        double first = closes[0];
        double last = closes[n - 1];
        double lastRaw = rawCloses[n - 1];
        double peak = first;
        int peakIdx = 0;
        int troughPeakIdx = 0;
        int troughIdx = 0;
        double maxDd = 0.0;
        double periodHigh = rawCloses[0];
        double periodLow = rawCloses[0];
        List<Double> logRets = new ArrayList<>(n);

        for (int i = 0; i < n; i++) {
            double c = closes[i];
            double high = positiveOr(window.get(i).get("high"), rawCloses[i]);
            double low = positiveOr(window.get(i).get("low"), rawCloses[i]);
            if (c > peak) {
                peak = c;
                peakIdx = i;
            }
            if (peak > 0) {
                double dd = c / peak - 1.0;
                if (dd < maxDd) {
                    maxDd = dd;
                    troughIdx = i;
                    troughPeakIdx = peakIdx;
                }
            }
            if (high > periodHigh) periodHigh = high;
            if (low > 0 && low < periodLow) periodLow = low;
            if (i > 0 && closes[i - 1] > 0 && c > 0) {
                logRets.add(Math.log(c / closes[i - 1]));
            }
        }
        boolean recovered = true;
        if (maxDd < -1e-9) {
            double peakPrice = closes[troughPeakIdx];
            recovered = false;
            for (int i = troughIdx + 1; i < n; i++) {
                if (closes[i] >= peakPrice * 0.999) {
                    recovered = true;
                    break;
                }
            }
        }

        LocalDate start = parseDate(window.get(0).get("date"));
        LocalDate end = parseDate(window.get(n - 1).get("date"));
        Double cagrPct = WindowReturn.annualizedReturnPct(
                first > 0 ? first : null,
                last > 0 ? last : null,
                start,
                end,
                n,
                lookbackYears);
        double annVol = sampleStdDev(logRets) * Math.sqrt(252.0);
        Double sharpe = cagrPct == null ? null : WindowReturn.sharpe(cagrPct / 100.0, annVol);
        double[] fullRawCloses = new double[bars.size()];
        int fullN = 0;
        for (Map<String, Object> b : bars) {
            double adj = num(b.get("close"));
            double rawClose = positiveOr(b.get("rawClose"), adj);
            if (rawClose > 0) {
                fullRawCloses[fullN++] = rawClose;
            }
        }
        if (fullN != fullRawCloses.length) {
            fullRawCloses = java.util.Arrays.copyOf(fullRawCloses, fullN);
        }
        Double sma50 = fullN >= 50 ? trailingMean(fullRawCloses, 50) : null;
        Double sma200 = fullN >= 200 ? trailingMean(fullRawCloses, 200) : null;
        Double sma252 = fullN >= 252 ? trailingMean(fullRawCloses, 252) : null;
        Double rsi14 = fullN >= 15 ? computeRsi14(fullRawCloses) : null;

        double adv20 = 0.0;
        int advCount = Math.min(20, n);
        for (int i = n - advCount; i < n; i++) {
            adv20 += rawCloses[i] * vols[i];
        }
        adv20 = advCount > 0 ? adv20 / advCount : 0.0;

        List<Map<String, Object>> recent = new ArrayList<>();
        int startIdx = Math.max(0, n - 260);
        for (int i = n - 1; i >= startIdx; i--) {
            Map<String, Object> b = window.get(i);
            double adj = num(b.get("close"));
            double rawClose = positiveOr(b.get("rawClose"), adj);
            recent.add(Map.of(
                    "trade_date", String.valueOf(b.get("date")),
                    "raw_close", rawClose,
                    "raw_high", positiveOr(b.get("high"), rawClose),
                    "raw_low", positiveOr(b.get("low"), rawClose),
                    "split_adj_close", adj,
                    "tr_adj_close", adj,
                    "volume", num(b.get("volume"))));
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("symbol", symbol);
        out.put("found", true);
        out.put("source", "YAHOO_LIVE");
        out.put("trading_days", n);
        out.put("start_date", String.valueOf(window.get(0).get("date")));
        out.put("end_date", String.valueOf(window.get(n - 1).get("date")));
        out.put("last_raw_close", r2(lastRaw));
        out.put("drawdownRecovered", recovered);
        out.put("sma50", sma50 == null ? null : r2(sma50));
        out.put("sma200", sma200 == null ? null : r2(sma200));
        out.put("sma252", sma252 == null ? null : r2(sma252));
        out.put("period_high", r2(periodHigh));
        out.put("period_low", r2(periodLow));
        out.put("rsi14", rsi14 == null ? null : r2(rsi14));
        out.put("adv20_inr", r2(adv20));
        out.put("yearsRequested", lookbackYears);
        out.put("first_tr_close", first > 0 ? r2(first) : null);
        out.put("last_tr_close", last > 0 ? r2(last) : null);
        out.put("cagrPct", cagrPct == null ? null : r2(cagrPct));
        out.put("annualizedVolPct", r2(annVol * 100.0));
        out.put("maxDrawdownPct", r2(maxDd * 100.0));
        out.put("sharpeVsRf65", sharpe == null ? null : r2(sharpe));
        out.put("sharpeRiskFreeRatePct", WindowReturn.RISK_FREE_RATE * 100.0);
        out.put("recentSeries", recent);
        Map<String, Object> fundamentals = findFundamentals(symbol);
        if (fundamentals != null) {
            out.put("fundamentals", fundamentals);
        }
        return out;
    }

    private Map<String, Object> findFundamentals(String symbol) {
        Map<String, Object> local = findLocalFundamentals(symbol);
        Map<String, Object> yahoo = null;
        YahooChartService yahooChart = yahooChartProvider == null ? null : yahooChartProvider.getIfAvailable();
        if (yahooChart != null) {
            try {
                yahoo = yahooChart.fundamentals(symbol);
            } catch (RuntimeException ignored) {
                yahoo = null;
            }
        }
        Map<String, Object> preview = FundamentalsMerge.merge(local, yahoo, null);
        Map<String, Object> tickertape = null;
        Map<String, Object> statements = null;
        boolean missingMultiple = preview == null || preview.get("pe") == null || preview.get("pb") == null;
        boolean skipLiquidity = preview != null && StockPlanBuyChecks.skipBalanceSheetLiquidity(
                preview.get("sector"), preview.get("industry"));
        boolean missingBuyFields = preview == null
                || preview.get("other_income") == null
                || preview.get("profit_before_tax") == null
                || preview.get("cfo_to_pat") == null
                || preview.get("net_worth") == null
                || preview.get("promoter_pledge_pct") == null
                || preview.get("promoter_holding_change_1y") == null
                || (!skipLiquidity && preview.get("interest_coverage") == null)
                || (!skipLiquidity && preview.get("working_capital_days") == null);
        FundamentalsService tickertapeService = tickertapeFundamentalsProvider == null
                ? null
                : tickertapeFundamentalsProvider.getIfAvailable();
        if (tickertapeService != null && missingMultiple) {
            try {
                tickertape = tickertapeService.fundamentals(symbol);
            } catch (RuntimeException ignored) {
                tickertape = null;
            }
        }
        if (tickertapeService != null && missingBuyFields) {
            try {
                statements = tickertapeService.statementFields(symbol);
            } catch (RuntimeException ignored) {
                statements = null;
            }
        }
        return FundamentalsMerge.merge(local, yahoo, tickertape, statements);
    }

    private Map<String, Object> findLocalFundamentals(String symbol) {
        try {
            var active = catalog.findActiveDataset(HistoricalPriceBackfillService.DATASET_FUNDAMENTALS_CURRENT);
            if (active.isEmpty()) return null;
            Path fPath = storage.resolveReadablePath(active.get().activeUri());
            if (fPath == null || !Files.exists(fPath)) return null;
            List<Map<String, Object>> rows = duckDb.queryRows("""
                    SELECT symbol, company_name, sector, cap_tier, as_of_date,
                           ttm_revenue_cr, revenue_yoy_pct, roe_pct, debt_to_equity,
                           opm_pct, promoter_holding_pct, inorganic_ma_flag, dividend_yield_pct
                    FROM read_parquet(?)
                    WHERE UPPER(symbol) = UPPER(?)
                    LIMIT 1
                    """, List.of(fPath.toAbsolutePath().toString(), symbol), 1);
            return rows.isEmpty() ? null : rows.get(0);
        } catch (Exception ignored) {
            return null;
        }
    }

    private static boolean isFreshEndDate(Object endDateObj) {
        if (endDateObj == null) return false;
        String s = String.valueOf(endDateObj).trim();
        if (s.length() < 10) return false;
        try {
            LocalDate d = LocalDate.parse(s.substring(0, 10));
            return !d.isBefore(LocalDate.now().minusDays(YAHOO_PARQUET_FRESH_DAYS));
        } catch (RuntimeException ex) {
            return false;
        }
    }

    private static YahooChartService.ChartRead readYahooBars(YahooChartService yahoo, String sym, int days) {
        try {
            YahooChartService.ChartRead read = yahoo.bars(sym, days);
            if (read == null || read.bars() == null) {
                return new YahooChartService.ChartRead(Collections.emptyList(), false);
            }
            return read;
        } catch (RuntimeException ex) {
            return new YahooChartService.ChartRead(Collections.emptyList(), false);
        }
    }

    private static double trailingMean(double[] arr, int window) {
        int count = Math.min(arr.length, window);
        if (count <= 0) return 0.0;
        double s = 0.0;
        for (int i = arr.length - count; i < arr.length; i++) s += arr[i];
        return s / count;
    }

    private static double sampleStdDev(List<Double> values) {
        int n = values.size();
        if (n < 2) return 0.0;
        double m = 0.0;
        for (double v : values) m += v;
        m /= n;
        double s = 0.0;
        for (double v : values) s += (v - m) * (v - m);
        return Math.sqrt(s / (n - 1));
    }

    private void applyFullHistoryAveragesAndRsi(Map<String, Object> row, Path parquetPath, String symbol) {
        List<Map<String, Object>> closeRows = duckDb.queryRows("""
                SELECT raw_close
                FROM read_parquet(?)
                WHERE symbol = ?
                  AND trade_date >= CURRENT_DATE - INTERVAL '15' YEAR
                ORDER BY trade_date
                """, List.of(parquetPath.toAbsolutePath().toString(), symbol), 5000);
        double[] rawCloses = new double[closeRows.size()];
        int n = 0;
        for (Map<String, Object> closeRow : closeRows) {
            double close = num(closeRow.get("raw_close"));
            if (close > 0) rawCloses[n++] = close;
        }
        if (n != rawCloses.length) {
            rawCloses = java.util.Arrays.copyOf(rawCloses, n);
        }
        row.put("sma50", n >= 50 ? r2(trailingMean(rawCloses, 50)) : null);
        row.put("sma200", n >= 200 ? r2(trailingMean(rawCloses, 200)) : null);
        row.put("sma252", n >= 252 ? r2(trailingMean(rawCloses, 252)) : null);
        row.put("rsi14", n >= 15 ? r2(computeRsi14(rawCloses)) : null);
    }

    private static double computeRsi14(double[] closes) {
        if (closes.length < 15) return 50.0;
        int period = 14;
        double gain = 0.0;
        double loss = 0.0;
        for (int i = 1; i <= period; i++) {
            double diff = closes[i] - closes[i - 1];
            if (diff > 0) gain += diff;
            else loss -= diff;
        }
        double avgGain = gain / period;
        double avgLoss = loss / period;
        for (int i = period + 1; i < closes.length; i++) {
            double diff = closes[i] - closes[i - 1];
            avgGain = (avgGain * (period - 1) + Math.max(diff, 0.0)) / period;
            avgLoss = (avgLoss * (period - 1) + Math.max(-diff, 0.0)) / period;
        }
        if (avgLoss <= 1e-12) return 100.0;
        double rs = avgGain / avgLoss;
        return 100.0 - (100.0 / (1.0 + rs));
    }

    /**
     * UC3: Columnar cross-market aggregation grouped by sector & market-cap tier.
     */
    public Map<String, Object> aggregateBySectorAndCap() {
        Path pricesPath = resolvePricesParquet();
        List<Map<String, Object>> sectors = duckDb.queryRows("""
                WITH rets AS (
                    SELECT symbol, sector, cap_tier, trade_date, tr_adj_close, adv20_inr,
                           LAG(tr_adj_close) OVER (PARTITION BY symbol ORDER BY trade_date) AS prev_tr
                    FROM read_parquet(?)
                ),
                per_stock AS (
                    SELECT symbol,
                           ANY_VALUE(sector) AS sector,
                           ANY_VALUE(cap_tier) AS cap_tier,
                           COUNT(*) AS rows_scanned,
                           (LAST(tr_adj_close ORDER BY trade_date) / NULLIF(FIRST(tr_adj_close ORDER BY trade_date), 0)) - 1.0 AS total_return,
                           STDDEV_SAMP(CASE WHEN prev_tr > 0 THEN LN(tr_adj_close / prev_tr) ELSE NULL END) * SQRT(252.0) AS ann_vol,
                           AVG(adv20_inr) AS mean_adv20_inr
                    FROM rets
                    GROUP BY symbol
                )
                SELECT sector,
                       cap_tier,
                       COUNT(*) AS stock_count,
                       SUM(rows_scanned) AS rows_scanned,
                       ROUND(AVG(total_return) * 100.0, 2) AS avg_total_return_pct,
                       ROUND(AVG(ann_vol) * 100.0, 2) AS avg_ann_vol_pct,
                       ROUND(SUM(mean_adv20_inr) / 1e7, 2) AS total_adv20_cr
                FROM per_stock
                GROUP BY sector, cap_tier
                ORDER BY avg_total_return_pct DESC
                """, List.of(pricesPath.toAbsolutePath().toString()), 200);

        List<Map<String, Object>> stockRows = duckDb.queryRows("""
                WITH rets AS (
                    SELECT symbol, sector, cap_tier, trade_date, tr_adj_close, adv20_inr,
                           LAG(tr_adj_close) OVER (PARTITION BY symbol ORDER BY trade_date) AS prev_tr
                    FROM read_parquet(?)
                )
                SELECT symbol,
                       ANY_VALUE(sector) AS sector,
                       ANY_VALUE(cap_tier) AS cap_tier,
                       ROUND(((LAST(tr_adj_close ORDER BY trade_date) / NULLIF(FIRST(tr_adj_close ORDER BY trade_date), 0)) - 1.0) * 100.0, 2) AS total_return_pct,
                       ROUND(STDDEV_SAMP(CASE WHEN prev_tr > 0 THEN LN(tr_adj_close / prev_tr) ELSE NULL END) * SQRT(252.0) * 100.0, 2) AS ann_vol_pct,
                       ROUND(AVG(adv20_inr) / 1e7, 2) AS adv20_cr
                FROM rets
                GROUP BY symbol
                ORDER BY total_return_pct DESC
                """, List.of(pricesPath.toAbsolutePath().toString()), 500);

        Map<String, List<Map<String, Object>>> stocksByBucket = new LinkedHashMap<>();
        for (Map<String, Object> row : stockRows) {
            String key = String.valueOf(row.get("sector")) + "|" + String.valueOf(row.get("cap_tier"));
            List<Map<String, Object>> list = stocksByBucket.computeIfAbsent(key, k -> new ArrayList<>());
            if (list.size() < 10) {
                Map<String, Object> stock = new LinkedHashMap<>();
                stock.put("symbol", row.get("symbol"));
                stock.put("total_return_pct", row.get("total_return_pct"));
                stock.put("ann_vol_pct", row.get("ann_vol_pct"));
                stock.put("adv20_cr", row.get("adv20_cr"));
                list.add(stock);
            }
        }

        List<Map<String, Object>> enrichedBuckets = new ArrayList<>(sectors.size());
        for (Map<String, Object> bucket : sectors) {
            Map<String, Object> copy = new LinkedHashMap<>(bucket);
            String key = String.valueOf(bucket.get("sector")) + "|" + String.valueOf(bucket.get("cap_tier"));
            copy.put("top_stocks", stocksByBucket.getOrDefault(key, List.of()));
            enrichedBuckets.add(copy);
        }

        long totalRows = sectors.stream()
                .mapToLong(r -> r.get("rows_scanned") instanceof Number n ? n.longValue() : 0L)
                .sum();
        return Map.of(
                "totalRowsScanned", totalRows,
                "buckets", enrichedBuckets);
    }

    public List<String> listAvailableSymbols() {
        Set<String> all = new TreeSet<>();
        Path pricesPath = resolvePricesParquet();
        duckDb.queryRows(
                        "SELECT DISTINCT symbol FROM read_parquet(?) ORDER BY symbol",
                        List.of(pricesPath.toAbsolutePath().toString()),
                        1000)
                .forEach(r -> all.add(String.valueOf(r.get("symbol"))));

        Path yahooCache = resolveYahooCacheParquet();
        if (yahooCache != null && Files.exists(yahooCache)) {
            duckDb.queryRows(
                            "SELECT DISTINCT symbol FROM read_parquet(?) ORDER BY symbol",
                            List.of(yahooCache.toAbsolutePath().toString()),
                            1000)
                    .forEach(r -> all.add(String.valueOf(r.get("symbol"))));
        }
        return List.copyOf(all);
    }

    /**
     * Distinct symbols that already have local price history, bounded for a full-universe rating scan.
     */
    public List<String> listLocallyPricedSymbols() {
        Set<String> all = new TreeSet<>();
        addDistinctSymbols(resolvePricesParquet(), all);
        addDistinctSymbols(resolveYahooCacheParquet(), all);
        return List.copyOf(all);
    }

    /**
     * Distinct symbols in the current fundamentals snapshot, with no sales or quality floor.
     */
    public List<String> listFundamentalSymbols() {
        Set<String> all = new TreeSet<>();
        try {
            var active = catalog.findActiveDataset(HistoricalPriceBackfillService.DATASET_FUNDAMENTALS_CURRENT);
            if (active.isPresent()) {
                Path fPath = storage.resolveReadablePath(active.get().activeUri());
                addDistinctSymbols(fPath, all);
            }
        } catch (RuntimeException ignored) {
            return List.of();
        }
        return List.copyOf(all);
    }

    private void addDistinctSymbols(Path parquetPath, Set<String> into) {
        if (parquetPath == null || !Files.exists(parquetPath)) return;
        duckDb.queryRows(
                        "SELECT DISTINCT symbol FROM read_parquet(?) ORDER BY symbol",
                        List.of(parquetPath.toAbsolutePath().toString()),
                        DuckDbQueryGuard.MAX_API_ROWS)
                .forEach(r -> {
                    Object raw = r.get("symbol");
                    if (raw == null) return;
                    String symbol = String.valueOf(raw).trim().toUpperCase(Locale.ROOT);
                    if (!symbol.isBlank()) into.add(symbol);
                });
    }

    Path resolveYahooCacheParquet() {
        var active = catalog.findActiveDataset(DATASET_YAHOO_PRICES_CACHE);
        if (active.isPresent()) {
            Path p = storage.resolveReadablePath(active.get().activeUri());
            if (Files.exists(p)) return p;
        }
        return null;
    }

    Path resolvePricesParquet() {
        var active = catalog.findActiveDataset(HistoricalPriceBackfillService.DATASET_PRICES_DAILY);
        if (active.isPresent()) {
            Path p = storage.resolveReadablePath(active.get().activeUri());
            if (Files.exists(p)) return p;
        }
        if (!props.isApiOnly()) {
            backfill.ensureSampleLakeReady(10);
            var seeded = catalog.findActiveDataset(HistoricalPriceBackfillService.DATASET_PRICES_DAILY);
            if (seeded.isPresent()) {
                return storage.resolveReadablePath(seeded.get().activeUri());
            }
        }
        throw new IllegalStateException("Prices Parquet dataset not initialized yet. Run backfill job first.");
    }

    private Boolean drawdownRecovered(Path parquetPath, String symbol, int lookbackYears) {
        List<Map<String, Object>> rows = duckDb.queryRows("""
                WITH base AS (
                    SELECT trade_date, tr_adj_close,
                           MAX(tr_adj_close) OVER (ORDER BY trade_date
                               ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS running_peak
                    FROM read_parquet(?)
                    WHERE symbol = ?
                      AND trade_date >= (SELECT MAX(trade_date) FROM read_parquet(?) WHERE symbol = ?)
                          - CAST(? AS INTEGER) * INTERVAL '365' DAY
                ),
                dd AS (
                    SELECT trade_date, tr_adj_close, running_peak,
                           (tr_adj_close / NULLIF(running_peak, 0) - 1.0) AS drawdown
                    FROM base
                ),
                trough AS (
                    SELECT trade_date AS trough_date, running_peak AS peak_at_trough, drawdown
                    FROM dd
                    ORDER BY drawdown ASC, trade_date ASC
                    LIMIT 1
                )
                SELECT CASE
                    WHEN (SELECT MIN(drawdown) FROM dd) >= -0.000000001 THEN TRUE
                    WHEN EXISTS (
                        SELECT 1
                        FROM base b, trough t
                        WHERE b.trade_date > t.trough_date
                          AND b.tr_adj_close >= t.peak_at_trough * 0.999
                    ) THEN TRUE
                    ELSE FALSE
                END AS recovered
                """, List.of(
                parquetPath.toAbsolutePath().toString(),
                symbol,
                parquetPath.toAbsolutePath().toString(),
                symbol,
                lookbackYears), 1);
        if (rows.isEmpty() || rows.get(0).get("recovered") == null) return null;
        Object recovered = rows.get(0).get("recovered");
        if (recovered instanceof Boolean b) return b;
        return Boolean.parseBoolean(String.valueOf(recovered));
    }

    private static boolean lacksDistinctDailyRange(Map<String, Object> cached) {
        Object seriesObj = cached.get("recentSeries");
        if (!(seriesObj instanceof List<?> rows) || rows.isEmpty()) return true;
        int checked = 0;
        int flat = 0;
        for (Object rowObj : rows) {
            if (!(rowObj instanceof Map<?, ?> row)) continue;
            double close = num(row.get("raw_close") != null ? row.get("raw_close") : row.get("split_adj_close"));
            double high = num(row.get("raw_high"));
            double low = num(row.get("raw_low"));
            if (!(close > 0)) continue;
            checked++;
            if (!(high > 0) || !(low > 0) || (Math.abs(high - close) < 0.011 && Math.abs(low - close) < 0.011)) {
                flat++;
            }
            if (checked >= 20) break;
        }
        return checked > 0 && flat == checked;
    }

    private static boolean barsHaveDistinctRange(List<Map<String, Object>> bars) {
        int checked = 0;
        for (Map<String, Object> bar : bars) {
            double close = num(bar.get("close"));
            double high = num(bar.get("high"));
            double low = num(bar.get("low"));
            if (!(close > 0)) continue;
            checked++;
            if (high > 0 && low > 0 && (Math.abs(high - close) >= 0.011 || Math.abs(low - close) >= 0.011)) {
                return true;
            }
            if (checked >= 20) break;
        }
        return false;
    }

    private Map<String, Object> finishWindow(Map<String, Object> row, int lookbackYears) {
        if (row == null || !Boolean.TRUE.equals(row.get("found"))) {
            return row;
        }
        row.put("sharpeRiskFreeRatePct", WindowReturn.RISK_FREE_RATE * 100.0);
        attachIndexComparison(row, lookbackYears);
        return row;
    }

    /**
     * Nifty 50 uses the existing Yahoo index symbol. No sector-index price series is wired,
     * so the sector comparison stays null.
     */
    private void attachIndexComparison(Map<String, Object> row, int lookbackYears) {
        row.put("sectorIndexReturnPct", null);
        row.put("sectorIndexLabel", null);
        row.put("sectorIndexStartDate", null);
        row.put("sectorIndexEndDate", null);

        LocalDate stockStart = parseDate(row.get("start_date"));
        LocalDate stockEnd = parseDate(row.get("end_date"));
        Map<String, Object> nifty = indexWindow("^NSEI", lookbackYears, stockStart, stockEnd);
        if (nifty == null) {
            row.put("nifty50ReturnPct", null);
            row.put("nifty50StartDate", null);
            row.put("nifty50EndDate", null);
            return;
        }
        row.put("nifty50ReturnPct", nifty.get("returnPct"));
        row.put("nifty50StartDate", nifty.get("startDate"));
        row.put("nifty50EndDate", nifty.get("endDate"));
    }

    private Map<String, Object> indexWindow(String yahooSymbol, int lookbackYears, LocalDate stockStart, LocalDate stockEnd) {
        YahooChartService yahoo = yahooChartProvider == null ? null : yahooChartProvider.getIfAvailable();
        if (yahoo == null || stockStart == null || stockEnd == null) {
            return null;
        }
        if (!WindowReturn.coversYears(stockStart, stockEnd, lookbackYears)) {
            return null;
        }
        YahooChartService.ChartRead read = readYahooBars(yahoo, yahooSymbol, 3650);
        List<Map<String, Object>> bars = read.bars();
        if (bars == null || bars.isEmpty()) {
            return null;
        }
        List<Map<String, Object>> window = new ArrayList<>();
        for (Map<String, Object> bar : bars) {
            LocalDate date = parseDate(bar.get("date"));
            if (date != null && !date.isBefore(stockStart) && !date.isAfter(stockEnd)) {
                window.add(bar);
            }
        }
        if (window.size() < 2) {
            return null;
        }
        LocalDate start = parseDate(window.get(0).get("date"));
        LocalDate end = parseDate(window.get(window.size() - 1).get("date"));
        if (!WindowReturn.sameWindow(stockStart, stockEnd, start, end, lookbackYears)) {
            return null;
        }
        Double first = positiveOrNull(window.get(0).get("close"));
        Double last = positiveOrNull(window.get(window.size() - 1).get("close"));
        Double returnPct = WindowReturn.annualizedReturnPct(first, last, start, end, window.size(), lookbackYears);
        if (returnPct == null) {
            return null;
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("returnPct", r2(returnPct));
        out.put("startDate", start.toString());
        out.put("endDate", end.toString());
        return out;
    }

    private static Double positiveOrNull(Object value) {
        if (value == null || value.toString().isBlank()) {
            return null;
        }
        double n = value instanceof Number number ? number.doubleValue() : num(value);
        return n > 0 ? n : null;
    }

    private static LocalDate parseDate(Object value) {
        if (value == null) {
            return null;
        }
        String text = String.valueOf(value).trim();
        if (text.length() < 10) {
            return null;
        }
        try {
            return LocalDate.parse(text.substring(0, 10));
        } catch (RuntimeException ex) {
            return null;
        }
    }

    private static double positiveOr(Object value, double fallback) {
        double n = num(value);
        return n > 0 ? n : fallback;
    }

    private static double num(Object o) {
        return o instanceof Number n ? n.doubleValue() : 0.0;
    }

    private static double r2(double v) {
        return Math.round(v * 100.0) / 100.0;
    }

    private static String sha256(Path file) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        md.update(Files.readAllBytes(file));
        return HexFormat.of().formatHex(md.digest());
    }

    private static void deleteQuietly(Path p) {
        if (p != null) {
            try {
                Files.deleteIfExists(p);
            } catch (IOException ignored) {
            }
        }
    }
}

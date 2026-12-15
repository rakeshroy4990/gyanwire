package com.gyanwire.analytics.market;

import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import com.gyanwire.analytics.duckdb.DuckDbEngine;
import com.gyanwire.analytics.duckdb.DuckDbQueryGuard;
import com.gyanwire.analytics.duckdb.LakeCatalogRepository;
import com.gyanwire.analytics.duckdb.LakeStorage;
import com.gyanwire.analytics.pipeline.HistoricalPriceBackfillService;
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

    private final DuckDbEngine duckDb;
    private final LakeStorage storage;
    private final LakeCatalogRepository catalog;
    private final HistoricalPriceBackfillService backfill;
    private final AnalyticsProperties props;
    private final ObjectProvider<YahooChartService> yahooChartProvider;
    private final Object yahooCacheLock = new Object();

    public MarketAnalyticsService(
            DuckDbEngine duckDb,
            LakeStorage storage,
            LakeCatalogRepository catalog,
            HistoricalPriceBackfillService backfill,
            AnalyticsProperties props,
            ObjectProvider<YahooChartService> yahooChartProvider) {
        this.duckDb = duckDb;
        this.storage = storage;
        this.catalog = catalog;
        this.backfill = backfill;
        this.props = props;
        this.yahooChartProvider = yahooChartProvider;
    }

    /**
     * UC1: Computes 10Y CAGR (`tr_adj_close`), annualized volatility, max drawdown,
     * SMA-50 / SMA-200, RSI-14, period high/low, and recent price series for any Indian equity symbol.
     *
     * Lookup order (minimizing external web calls while maximizing offline resilience):
     * 1. Primary DuckDB Parquet (`silver/prices_daily.parquet`) -> 0 web calls.
     * 2. DuckDB Yahoo write-through cache (`silver/prices_yahoo_cache.parquet`) if fresh (<= 3 days) -> 0 web calls.
     * 3. Live `YahooChartService` fetch (always 10Y window once so 1Y/3Y/5Y/10Y toggles never re-fetch),
     *    backed by Postgres `web_response_cache`, then persisted into `silver/prices_yahoo_cache.parquet`.
     * 4. If Yahoo is unreachable and an older Parquet copy exists in `silver/prices_yahoo_cache.parquet`,
     *    serve the stale DuckDB Parquet copy cleanly.
     */
    public Map<String, Object> analyze10YStock(String rawSymbol, int years) {
        String symbol = DuckDbQueryGuard.requireSymbol(rawSymbol);
        int lookbackYears = Math.max(1, Math.min(years, 15));
        Path pricesPath = resolvePricesParquet();

        // 1. Primary DuckDB Parquet lake
        Map<String, Object> primary = queryParquetAnalytics(pricesPath, symbol, lookbackYears, "DUCKDB_LAKE");
        if (primary != null) {
            return primary;
        }

        // 2. Write-through DuckDB Yahoo cache Parquet (0 external web calls if fresh)
        Path yahooCachePath = resolveYahooCacheParquet();
        Map<String, Object> cached = yahooCachePath == null
                ? null
                : queryParquetAnalytics(yahooCachePath, symbol, lookbackYears, "DUCKDB_YAHOO_CACHE");
        if (cached != null && isFreshEndDate(cached.get("end_date"))) {
            return cached;
        }

        // 3. Fetch full 10Y window once from Yahoo (with Postgres web_response_cache backup) & persist into DuckDB Parquet
        Map<String, Object> live = fetchAndPersistYahoo(symbol, lookbackYears);
        if (live != null) {
            return live;
        }

        // 4. Offline resilience: if Yahoo failed, serve stale DuckDB Parquet copy if available
        if (cached != null) {
            cached.put("source", "DUCKDB_YAHOO_CACHE_STALE");
            return cached;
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
                           LAG(tr_adj_close) OVER (ORDER BY trade_date) AS prev_tr,
                           AVG(split_adj_close) OVER (ORDER BY trade_date ROWS BETWEEN 49 PRECEDING AND CURRENT ROW) AS sma50,
                           AVG(split_adj_close) OVER (ORDER BY trade_date ROWS BETWEEN 199 PRECEDING AND CURRENT ROW) AS sma200,
                           MAX(tr_adj_close) OVER (ORDER BY trade_date ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS running_peak
                    FROM read_parquet(?)
                    WHERE symbol = ?
                      AND trade_date >= CURRENT_DATE - INTERVAL '15' YEAR
                ),
                filtered AS (
                    SELECT *,
                           CASE WHEN prev_tr > 0 THEN LN(tr_adj_close / prev_tr) ELSE NULL END AS log_ret,
                           CASE WHEN prev_tr > 0 THEN GREATEST(tr_adj_close - prev_tr, 0) ELSE 0 END AS gain,
                           CASE WHEN prev_tr > 0 THEN GREATEST(prev_tr - tr_adj_close, 0) ELSE 0 END AS loss,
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
                    LAST(sma50 ORDER BY trade_date) AS sma50,
                    LAST(sma200 ORDER BY trade_date) AS sma200,
                    MAX(split_adj_close) AS period_high,
                    MIN(split_adj_close) AS period_low,
                    MIN(drawdown) AS max_drawdown,
                    STDDEV_SAMP(log_ret) * SQRT(252.0) AS annualized_vol,
                    LAST(CASE WHEN avg_loss14 = 0 THEN 100.0 ELSE 100.0 - (100.0 / (1.0 + avg_gain14 / avg_loss14)) END ORDER BY trade_date) AS rsi14,
                    LAST(adv20_inr ORDER BY trade_date) AS adv20_inr
                FROM rsi_calc
                """, List.of(parquetPath.toAbsolutePath().toString(), symbol, lookbackYears), 1);

        if (summaryRows.isEmpty() || summaryRows.get(0).get("symbol") == null) {
            return null;
        }
        Map<String, Object> row = new LinkedHashMap<>(summaryRows.get(0));
        double firstTr = num(row.get("first_tr_close"));
        double lastTr = num(row.get("last_tr_close"));
        long days = row.get("trading_days") instanceof Number n ? n.longValue() : 0L;
        double yrsActual = Math.max(0.1, days / 252.0);
        double cagr = (firstTr > 0 && lastTr > 0) ? Math.pow(lastTr / firstTr, 1.0 / yrsActual) - 1.0 : 0.0;
        double vol = num(row.get("annualized_vol"));
        double sharpeApprox = vol > 1e-6 ? (cagr - 0.065) / vol : 0.0;

        row.put("found", true);
        row.put("source", source);
        row.put("yearsRequested", lookbackYears);
        row.put("cagrPct", r2(cagr * 100.0));
        row.put("annualizedVolPct", r2(vol * 100.0));
        row.put("maxDrawdownPct", r2(num(row.get("max_drawdown")) * 100.0));
        row.put("sharpeVsRf65", r2(sharpeApprox));

        List<Map<String, Object>> series = duckDb.queryRows("""
                SELECT trade_date, raw_close, split_adj_close, tr_adj_close, volume
                FROM read_parquet(?)
                WHERE symbol = ?
                ORDER BY trade_date DESC
                LIMIT 260
                """, List.of(parquetPath.toAbsolutePath().toString(), symbol), 260);
        row.put("recentSeries", series);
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
        List<Map<String, Object>> bars = fetchYahooBars(yahoo, symbol + ".NS", fetchDays);
        if (bars.isEmpty()) {
            bars = fetchYahooBars(yahoo, symbol + ".BO", fetchDays);
        }
        if (bars.size() < 20) {
            return null;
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
        double[] closes = new double[n];
        double[] volumes = new double[n];
        String[] dates = new String[n];
        int valid = 0;

        for (Map<String, Object> b : bars) {
            String d = b.get("date") == null ? "" : String.valueOf(b.get("date")).trim();
            double c = num(b.get("close"));
            double v = Math.max(0.0, num(b.get("volume")));
            if (d.length() < 10 || c <= 0) continue;
            dates[valid] = d.substring(0, 10);
            closes[valid] = c;
            volumes[valid] = v;
            valid++;
        }
        if (valid == 0) return 0;

        try (BufferedWriter w = Files.newBufferedWriter(out, StandardCharsets.UTF_8)) {
            w.write("symbol,isin,sector,cap_tier,trade_date,raw_open,raw_high,raw_low,raw_close,split_adj_close,tr_adj_close,volume,adv20_inr,delivery_pct,hit_circuit\n");
            for (int i = 0; i < valid; i++) {
                double c = closes[i];
                double v = volumes[i];
                int advStart = Math.max(0, i - 19);
                double advSum = 0.0;
                for (int j = advStart; j <= i; j++) {
                    advSum += closes[j] * volumes[j];
                }
                double adv20 = advSum / (i - advStart + 1);
                w.write(String.format(Locale.US,
                        "%s,,NSE/BSE,EQUITY,%s,%.2f,%.2f,%.2f,%.2f,%.2f,%.2f,%.0f,%.2f,0.0,false%n",
                        symbol, dates[i], c, c, c, c, c, c, v, adv20));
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
        if (window.size() < 20) window = bars;

        int n = window.size();
        double[] closes = new double[n];
        double[] vols = new double[n];
        for (int i = 0; i < n; i++) {
            closes[i] = num(window.get(i).get("close"));
            vols[i] = num(window.get(i).get("volume"));
        }

        double first = closes[0];
        double last = closes[n - 1];
        double peak = first;
        double maxDd = 0.0;
        double periodHigh = first;
        double periodLow = first;
        List<Double> logRets = new ArrayList<>(n);

        for (int i = 0; i < n; i++) {
            double c = closes[i];
            if (c > peak) peak = c;
            if (peak > 0) {
                double dd = c / peak - 1.0;
                if (dd < maxDd) maxDd = dd;
            }
            if (c > periodHigh) periodHigh = c;
            if (c < periodLow) periodLow = c;
            if (i > 0 && closes[i - 1] > 0 && c > 0) {
                logRets.add(Math.log(c / closes[i - 1]));
            }
        }

        double yrsActual = Math.max(0.1, n / 252.0);
        double cagr = (first > 0 && last > 0) ? Math.pow(last / first, 1.0 / yrsActual) - 1.0 : 0.0;
        double annVol = sampleStdDev(logRets) * Math.sqrt(252.0);
        double sharpe = annVol > 1e-6 ? (cagr - 0.065) / annVol : 0.0;
        double sma50 = trailingMean(closes, 50);
        double sma200 = trailingMean(closes, 200);
        double rsi14 = computeRsi14(closes);

        double adv20 = 0.0;
        int advCount = Math.min(20, n);
        for (int i = n - advCount; i < n; i++) {
            adv20 += closes[i] * vols[i];
        }
        adv20 = advCount > 0 ? adv20 / advCount : 0.0;

        List<Map<String, Object>> recent = new ArrayList<>();
        int startIdx = Math.max(0, n - 260);
        for (int i = n - 1; i >= startIdx; i--) {
            Map<String, Object> b = window.get(i);
            recent.add(Map.of(
                    "trade_date", String.valueOf(b.get("date")),
                    "raw_close", num(b.get("close")),
                    "split_adj_close", num(b.get("close")),
                    "tr_adj_close", num(b.get("close")),
                    "volume", num(b.get("volume"))));
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("symbol", symbol);
        out.put("found", true);
        out.put("source", "YAHOO_LIVE");
        out.put("trading_days", n);
        out.put("start_date", String.valueOf(window.get(0).get("date")));
        out.put("end_date", String.valueOf(window.get(n - 1).get("date")));
        out.put("last_raw_close", r2(last));
        out.put("sma50", r2(sma50));
        out.put("sma200", r2(sma200));
        out.put("period_high", r2(periodHigh));
        out.put("period_low", r2(periodLow));
        out.put("rsi14", r2(rsi14));
        out.put("adv20_inr", r2(adv20));
        out.put("yearsRequested", lookbackYears);
        out.put("cagrPct", r2(cagr * 100.0));
        out.put("annualizedVolPct", r2(annVol * 100.0));
        out.put("maxDrawdownPct", r2(maxDd * 100.0));
        out.put("sharpeVsRf65", r2(sharpe));
        out.put("recentSeries", recent);
        return out;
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

    private static List<Map<String, Object>> fetchYahooBars(YahooChartService yahoo, String sym, int days) {
        try {
            YahooChartService.ChartRead read = yahoo.bars(sym, days);
            return read == null || read.bars() == null ? Collections.emptyList() : read.bars();
        } catch (RuntimeException ex) {
            return Collections.emptyList();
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

    private static double computeRsi14(double[] closes) {
        if (closes.length < 15) return 50.0;
        double gain = 0.0;
        double loss = 0.0;
        for (int i = closes.length - 14; i < closes.length; i++) {
            double diff = closes[i] - closes[i - 1];
            if (diff > 0) gain += diff;
            else loss -= diff;
        }
        if (loss <= 1e-12) return 100.0;
        double rs = (gain / 14.0) / (loss / 14.0);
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

        long totalRows = sectors.stream()
                .mapToLong(r -> r.get("rows_scanned") instanceof Number n ? n.longValue() : 0L)
                .sum();
        return Map.of(
                "totalRowsScanned", totalRows,
                "buckets", sectors);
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

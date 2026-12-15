package com.gyanwire.analytics.market;

import com.gyanwire.analytics.duckdb.DuckDbEngine;
import com.gyanwire.analytics.duckdb.LakeCatalogRepository;
import com.gyanwire.analytics.duckdb.LakeStorage;
import com.gyanwire.analytics.jobs.TradingCalendarService;
import com.gyanwire.analytics.pipeline.HistoricalPriceBackfillService;
import org.springframework.stereotype.Service;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * UC6: Daily Market Analytics Report generator (advance/decline breadth, % above SMA-200,
 * 52-week breakouts, sector performance heatmap, and macro snapshot).
 */
@Service
public class DailyQuantReportService {

    private final DuckDbEngine duckDb;
    private final LakeStorage storage;
    private final LakeCatalogRepository catalog;
    private final MarketAnalyticsService marketAnalytics;
    private final TradingCalendarService calendar;

    public DailyQuantReportService(
            DuckDbEngine duckDb,
            LakeStorage storage,
            LakeCatalogRepository catalog,
            MarketAnalyticsService marketAnalytics,
            TradingCalendarService calendar) {
        this.duckDb = duckDb;
        this.storage = storage;
        this.catalog = catalog;
        this.marketAnalytics = marketAnalytics;
        this.calendar = calendar;
    }

    public Map<String, Object> generateDailyReport(LocalDate requestedDate) {
        Path pricesPath = marketAnalytics.resolvePricesParquet();
        LocalDate reportDate = requestedDate != null
                ? requestedDate
                : calendar.latestTradingDayOnOrBefore(calendar.todayIst()).orElse(LocalDate.now());

        List<Map<String, Object>> breadth = duckDb.queryRows("""
                WITH enriched AS (
                    SELECT symbol, sector, trade_date, split_adj_close, volume,
                           LAG(split_adj_close) OVER (PARTITION BY symbol ORDER BY trade_date) AS prev_close,
                           AVG(split_adj_close) OVER (PARTITION BY symbol ORDER BY trade_date ROWS BETWEEN 199 PRECEDING AND CURRENT ROW) AS sma200,
                           MAX(split_adj_close) OVER (PARTITION BY symbol ORDER BY trade_date ROWS BETWEEN 251 PRECEDING AND CURRENT ROW) AS high_52w
                    FROM read_parquet(?)
                ),
                latest_day AS (
                    SELECT * FROM enriched
                    WHERE trade_date = (SELECT MAX(trade_date) FROM enriched WHERE trade_date <= ?)
                )
                SELECT
                    MAX(trade_date) AS as_of_date,
                    COUNT(*) AS universe_size,
                    SUM(CASE WHEN prev_close > 0 AND split_adj_close > prev_close THEN 1 ELSE 0 END) AS advancers,
                    SUM(CASE WHEN prev_close > 0 AND split_adj_close < prev_close THEN 1 ELSE 0 END) AS decliners,
                    ROUND(100.0 * AVG(CASE WHEN split_adj_close > sma200 THEN 1.0 ELSE 0.0 END), 1) AS pct_above_sma200,
                    SUM(CASE WHEN split_adj_close >= high_52w * 0.995 THEN 1 ELSE 0 END) AS near_52w_high_count
                FROM latest_day
                """, List.of(pricesPath.toAbsolutePath().toString(), java.sql.Date.valueOf(reportDate)), 1);

        List<Map<String, Object>> breakouts = duckDb.queryRows("""
                WITH enriched AS (
                    SELECT symbol, sector, trade_date, split_adj_close, raw_close, volume,
                           LAG(split_adj_close) OVER (PARTITION BY symbol ORDER BY trade_date) AS prev_close,
                           AVG(split_adj_close) OVER (PARTITION BY symbol ORDER BY trade_date ROWS BETWEEN 49 PRECEDING AND CURRENT ROW) AS sma50,
                           AVG(split_adj_close) OVER (PARTITION BY symbol ORDER BY trade_date ROWS BETWEEN 199 PRECEDING AND CURRENT ROW) AS sma200,
                           MAX(split_adj_close) OVER (PARTITION BY symbol ORDER BY trade_date ROWS BETWEEN 251 PRECEDING AND CURRENT ROW) AS high_52w
                    FROM read_parquet(?)
                )
                SELECT symbol, sector, raw_close,
                       ROUND((split_adj_close / NULLIF(prev_close, 0) - 1.0) * 100.0, 2) AS day_change_pct,
                       ROUND((split_adj_close / NULLIF(high_52w, 0) - 1.0) * 100.0, 2) AS dist_52w_high_pct,
                       CASE WHEN split_adj_close > sma50 AND sma50 > sma200 THEN 'UPTREND' ELSE 'NEUTRAL' END AS trend_state
                FROM enriched
                WHERE trade_date = (SELECT MAX(trade_date) FROM enriched WHERE trade_date <= ?)
                ORDER BY day_change_pct DESC
                """, List.of(pricesPath.toAbsolutePath().toString(), java.sql.Date.valueOf(reportDate)), 15);

        List<Map<String, Object>> sectorHeatmap = duckDb.queryRows("""
                WITH enriched AS (
                    SELECT symbol, sector, trade_date, split_adj_close,
                           LAG(split_adj_close) OVER (PARTITION BY symbol ORDER BY trade_date) AS prev_close,
                           LAG(split_adj_close, 21) OVER (PARTITION BY symbol ORDER BY trade_date) AS close_1m
                    FROM read_parquet(?)
                )
                SELECT sector,
                       COUNT(*) AS stocks,
                       ROUND(AVG(split_adj_close / NULLIF(prev_close, 0) - 1.0) * 100.0, 2) AS avg_1d_pct,
                       ROUND(AVG(split_adj_close / NULLIF(close_1m, 0) - 1.0) * 100.0, 2) AS avg_1m_pct
                FROM enriched
                WHERE trade_date = (SELECT MAX(trade_date) FROM enriched WHERE trade_date <= ?)
                GROUP BY sector
                ORDER BY avg_1m_pct DESC
                """, List.of(pricesPath.toAbsolutePath().toString(), java.sql.Date.valueOf(reportDate)), 30);

        Map<String, Object> macro = loadLatestMacroSnapshot();

        Map<String, Object> report = new LinkedHashMap<>();
        report.put("generatedAt", Instant.now().toString());
        report.put("requestedDate", reportDate.toString());
        report.put("breadth", breadth.isEmpty() ? Map.of() : breadth.get(0));
        report.put("macro", macro);
        report.put("sectorHeatmap", sectorHeatmap);
        report.put("topMovers", breakouts);
        return report;
    }

    private Map<String, Object> loadLatestMacroSnapshot() {
        var active = catalog.findActiveDataset(HistoricalPriceBackfillService.DATASET_MACRO_INDICES);
        if (active.isEmpty()) return Map.of();
        Path p = storage.resolveReadablePath(active.get().activeUri());
        if (!Files.exists(p)) return Map.of();
        List<Map<String, Object>> rows = duckDb.queryRows("""
                SELECT index_code,
                       LAST(close_val ORDER BY trade_date) AS latest_value,
                       MAX(trade_date) AS as_of_date
                FROM read_parquet(?)
                GROUP BY index_code
                ORDER BY index_code
                """, List.of(p.toAbsolutePath().toString()), 20);
        Map<String, Object> out = new LinkedHashMap<>();
        for (Map<String, Object> r : rows) {
            out.put(String.valueOf(r.get("index_code")), r.get("latest_value"));
        }
        return out;
    }
}

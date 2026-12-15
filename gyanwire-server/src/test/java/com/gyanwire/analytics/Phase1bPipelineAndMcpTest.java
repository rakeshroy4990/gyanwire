package com.gyanwire.analytics;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import com.gyanwire.analytics.duckdb.DuckDbEngine;
import com.gyanwire.analytics.duckdb.LakeCatalogRepository;
import com.gyanwire.analytics.duckdb.LocalLakeStorage;
import com.gyanwire.analytics.jobs.TradingCalendarService;
import com.gyanwire.analytics.market.DailyQuantReportService;
import com.gyanwire.analytics.market.MarketAnalyticsService;
import com.gyanwire.analytics.market.StockScreenerService;
import com.gyanwire.analytics.mcp.McpLakeIngestionService;
import com.gyanwire.analytics.pipeline.HistoricalPriceBackfillService;
import com.gyanwire.analytics.pipeline.ParquetPipelineService;
import com.gyanwire.analytics.security.HmacPepperProvider;
import com.gyanwire.analytics.security.LocalKeyEnvelopeProvider;
import com.gyanwire.stocks.YahooChartService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.JdbcTemplate;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class Phase1bPipelineAndMcpTest {

    @TempDir
    Path tempDir;

    @Test
    void uc1Uc2Uc3Uc4Uc6EndToEndOnLocalLake() throws Exception {
        AnalyticsProperties props = new AnalyticsProperties();
        props.setLocalDir(tempDir.resolve("lake").toString());
        props.setSpillDir(tempDir.resolve("spill").toString());
        props.setMemoryLimit("512MB");

        DuckDbEngine duckDb = new DuckDbEngine(props);
        LocalLakeStorage storage = new LocalLakeStorage(props);
        LakeCatalogRepository catalog = inMemoryCatalog();
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.query(anyString(), any(org.springframework.jdbc.core.RowMapper.class), any())).thenReturn(List.of());

        try {
            // UC4: CSV with malformed row quarantined via store_rejects=true
            ParquetPipelineService pipeline = new ParquetPipelineService(duckDb, storage, catalog);
            Path csv = tempDir.resolve("sample.csv");
            Files.writeString(csv, """
                    symbol,trade_date,raw_close,split_adj_close
                    TESTA,2025-01-01,100.0,100.0
                    TESTA,2025-01-02,160.0,160.0
                    BADROW,not-a-date,NaN,NaN
                    """);
            ParquetPipelineService.IngestResult ing = pipeline.ingestCsvToParquet(
                    csv, "test_prices", "silver", "trade_date",
                    Map.of("symbol", "VARCHAR", "trade_date", "DATE", "raw_close", "DOUBLE", "split_adj_close", "DOUBLE"));
            assertThat(ing.rowsOut()).isEqualTo(2L);
            assertThat(ing.rowsRejected()).isGreaterThanOrEqualTo(1L);

            Path pq = storage.resolveReadablePath(catalog.findActiveDataset("test_prices").orElseThrow().activeUri());
            List<String> jumps = pipeline.detectUnexplainedPriceJumps(pq, "test_prices");
            assertThat(jumps).contains("TESTA@2025-01-02");

            // Seed 10Y dual-adjusted OHLCV + macro + fundamentals
            HistoricalPriceBackfillService backfill = new HistoricalPriceBackfillService(duckDb, storage, catalog);
            HistoricalPriceBackfillService.BackfillSummary summary = backfill.ensureSampleLakeReady(5);
            assertThat(summary.priceRows()).isGreaterThan(15_000L);
            assertThat(summary.fundamentalRows()).isEqualTo(HistoricalPriceBackfillService.NIFTY_SAMPLE_UNIVERSE.size());

            // UC1: 10Y Analytics
            MarketAnalyticsService market = new MarketAnalyticsService(duckDb, storage, catalog, backfill, props, null);
            Map<String, Object> rel = market.analyze10YStock("RELIANCE.NS", 5);
            assertThat(rel.get("found")).isEqualTo(true);
            assertThat(rel.get("symbol")).isEqualTo("RELIANCE");
            assertThat(((Number) rel.get("trading_days")).longValue()).isGreaterThan(1000L);

            // UC3: Sector/cap aggregation
            Map<String, Object> agg = market.aggregateBySectorAndCap();
            assertThat(((Number) agg.get("totalRowsScanned")).longValue()).isGreaterThan(15_000L);

            // UC2: Screener (>20% revenue growth, inorganic excluded, low-base >= 100 Cr)
            StockScreenerService screener = new StockScreenerService(duckDb, storage, catalog, backfill, props);
            Map<String, Object> screened = screener.screen(new StockScreenerService.ScreenerCriteria(
                    20.0, 100.0, null, null, null, null, true, null, null, "revenue_yoy_pct", "desc", 50));
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> results = (List<Map<String, Object>>) screened.get("results");
            List<String> symbols = results.stream().map(r -> String.valueOf(r.get("symbol"))).toList();
            assertThat(symbols).contains("TRENT", "DIXON", "KPITTECH");
            assertThat(symbols).doesNotContain("HDFCBANK");   // inorganic_ma_flag=true excluded
            assertThat(symbols).doesNotContain("SMALLBASE");  // ttm_revenue_cr=42 < 100 excluded

            // UC6: Daily report
            DailyQuantReportService daily = new DailyQuantReportService(
                    duckDb, storage, catalog, market, new TradingCalendarService(jdbc));
            Map<String, Object> report = daily.generateDailyReport(null);
            assertThat(report).containsKeys("breadth", "macro", "sectorHeatmap", "topMovers");
        } finally {
            duckDb.shutdown();
        }
    }

    @Test
    void mcpScrubbingAndCrossTenantIsolationWork() {
        AnalyticsProperties props = new AnalyticsProperties();
        props.setLocalDir(tempDir.resolve("lake-mcp").toString());
        props.setSpillDir(tempDir.resolve("spill-mcp").toString());
        props.setHmacPepper("test-pepper-secret");

        DuckDbEngine duckDb = new DuckDbEngine(props);
        LocalLakeStorage storage = new LocalLakeStorage(props);
        LakeCatalogRepository catalog = inMemoryCatalog();
        LocalKeyEnvelopeProvider kms = new LocalKeyEnvelopeProvider(props);
        HmacPepperProvider pepper = new HmacPepperProvider(props);
        JdbcTemplate jdbc = mock(JdbcTemplate.class);

        UUID userA = UUID.randomUUID();
        UUID userB = UUID.randomUUID();
        String hashA = pepper.userKeyHash(userA);
        String hashB = pepper.userKeyHash(userB);

        when(jdbc.queryForList(anyString(), any(Timestamp.class))).thenReturn(List.of(
                Map.of("user_key_hash", hashA, "pepper_version", 1, "broker", "kite",
                        "symbol", "INFY", "isin", "INE009A01021", "quantity", 10,
                        "average_price", 1400, "last_price", 1550, "pnl", 1500, "captured_at", Instant.now().toString()),
                Map.of("user_key_hash", hashB, "pepper_version", 1, "broker", "tickertape",
                        "symbol", "TCS", "isin", "INE467B01029", "quantity", 5,
                        "average_price", 3800, "last_price", 4000, "pnl", 1000, "captured_at", Instant.now().toString())
        ));

        try {
            McpLakeIngestionService mcp = new McpLakeIngestionService(
                    jdbc, duckDb, storage, catalog, kms, pepper, props, new ObjectMapper());

            // Verify PII scrubbing removes PAN, email, and sensitive keys
            String raw = "{\"pan\":\"ABCDE1234F\",\"email\":\"u@example.com\",\"note\":\"PAN ABCDE1234F mail a@b.co\",\"symbol\":\"INFY\"}";
            String scrubbed = mcp.scrubPiiJson(raw);
            assertThat(scrubbed).doesNotContain("ABCDE1234F").doesNotContain("u@example.com").doesNotContain("a@b.co");
            assertThat(scrubbed).contains("INFY");

            // Compact both users into single user_key_hash-sorted Silver Parquet
            String uri = mcp.compactToSilverParquet();
            assertThat(uri).contains("mcp_history.parquet");

            // Cross-tenant isolation check: User A sees ONLY INFY; User B sees ONLY TCS
            List<Map<String, Object>> rowsA = mcp.queryUserHoldingsHistory(userA, 50);
            List<Map<String, Object>> rowsB = mcp.queryUserHoldingsHistory(userB, 50);
            assertThat(rowsA).hasSize(1);
            assertThat(rowsA.get(0).get("symbol")).isEqualTo("INFY");
            assertThat(rowsB).hasSize(1);
            assertThat(rowsB.get(0).get("symbol")).isEqualTo("TCS");
        } finally {
            duckDb.shutdown();
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void analyze10YPersistsYahooHoldingIntoDuckDbParquetAndAvoidsRepeatWebCalls() {
        AnalyticsProperties props = new AnalyticsProperties();
        props.setLocalDir(tempDir.resolve("lake-yahoo").toString());
        props.setSpillDir(tempDir.resolve("spill-yahoo").toString());

        DuckDbEngine duckDb = new DuckDbEngine(props);
        LocalLakeStorage storage = new LocalLakeStorage(props);
        LakeCatalogRepository catalog = inMemoryCatalog();
        HistoricalPriceBackfillService backfill = new HistoricalPriceBackfillService(duckDb, storage, catalog);

        YahooChartService yahoo = mock(YahooChartService.class);
        List<Map<String, Object>> bars = new java.util.ArrayList<>();
        java.time.LocalDate today = java.time.LocalDate.now();
        for (int i = 59; i >= 0; i--) {
            bars.add(Map.of(
                    "date", today.minusDays(i).toString(),
                    "close", 200.0 + (60 - i) * 1.5,
                    "volume", 1_000_000.0));
        }
        when(yahoo.bars(eq("ZOMATO.NS"), anyInt()))
                .thenReturn(new YahooChartService.ChartRead(bars, false));
        ObjectProvider<YahooChartService> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(yahoo);

        try {
            backfill.ensureSampleLakeReady(1);
            MarketAnalyticsService market = new MarketAnalyticsService(duckDb, storage, catalog, backfill, props, provider);

            // First call fetches from Yahoo once and persists into DuckDB silver/prices_yahoo_cache.parquet
            Map<String, Object> first = market.analyze10YStock("ZOMATO", 10);
            assertThat(first.get("found")).isEqualTo(true);
            assertThat(first.get("source")).isEqualTo("DUCKDB_YAHOO_CACHE");
            assertThat(first.get("symbol")).isEqualTo("ZOMATO");
            assertThat(((Number) first.get("cagrPct")).doubleValue()).isGreaterThan(0.0);

            // Second call (even on a different 1Y horizon) serves straight from DuckDB Parquet -> 0 extra Yahoo calls
            Map<String, Object> second = market.analyze10YStock("ZOMATO", 1);
            assertThat(second.get("found")).isEqualTo(true);
            assertThat(second.get("source")).isEqualTo("DUCKDB_YAHOO_CACHE");
            verify(yahoo, times(1)).bars(eq("ZOMATO.NS"), anyInt());

            // Persisted symbol is now part of lakehouse autocomplete symbols
            assertThat(market.listAvailableSymbols()).contains("ZOMATO");
        } finally {
            duckDb.shutdown();
        }
    }

    private static LakeCatalogRepository inMemoryCatalog() {
        LakeCatalogRepository repo = mock(LakeCatalogRepository.class);
        Map<String, LakeCatalogRepository.ActiveDataset> store = new HashMap<>();
        when(repo.startIngestionRun(anyString(), anyString(), anyString())).thenAnswer(inv -> UUID.randomUUID());
        doAnswer(inv -> {
            String key = inv.getArgument(0);
            String layer = inv.getArgument(1);
            long ver = inv.getArgument(2);
            String uri = inv.getArgument(3);
            long rows = inv.getArgument(4);
            String sha = inv.getArgument(6);
            store.put(key, new LakeCatalogRepository.ActiveDataset(key, layer, ver, uri, rows, sha));
            return null;
        }).when(repo).upsertDatasetVersion(anyString(), anyString(), anyLong(), anyString(), anyLong(), anyLong(), anyString(), anyString());
        when(repo.findActiveDataset(anyString())).thenAnswer(inv -> Optional.ofNullable(store.get(inv.getArgument(0))));
        when(repo.listActiveDatasets()).thenAnswer(inv -> List.copyOf(store.values()));
        return repo;
    }
}

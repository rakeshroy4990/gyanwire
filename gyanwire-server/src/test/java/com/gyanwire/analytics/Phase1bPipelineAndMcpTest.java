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
    void freshStockAndBenchmarkStayInDuckDbAcrossServiceRestart() throws Exception {
        var props = new AnalyticsProperties();
        props.setLocalDir(tempDir.toRealPath().resolve("benchmark-lake").toString());
        props.setSpillDir(tempDir.resolve("benchmark-spill").toString());
        var duckDb = new DuckDbEngine(props);
        var storage = new LocalLakeStorage(props);
        var catalog = inMemoryCatalog();
        var yahoo = mock(YahooChartService.class);
        @SuppressWarnings("unchecked")
        ObjectProvider<YahooChartService> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(yahoo);
        java.time.LocalDate end = java.time.LocalDate.now();
        var bars = new java.util.ArrayList<Map<String, Object>>();
        for (int i = 380; i >= 0; i--) {
            double splitBasis = 550.0 - i;
            double factor = i >= 5 ? 2 : 1;
            bars.add(Map.of("date", end.minusDays(i).toString(), "close", splitBasis * (i >= 15 ? 0.95 : 1),
                    "rawClose", splitBasis * factor, "splitAdjustedClose", splitBasis,
                    "high", (splitBasis + 2) * factor, "low", (splitBasis - 2) * factor, "volume", 10000.0));
        }
        when(yahoo.bars(eq("TCS.NS"), anyInt())).thenReturn(new YahooChartService.ChartRead(bars, false));
        when(yahoo.bars(eq("^NSEI"), anyInt())).thenReturn(new YahooChartService.ChartRead(bars, false));

        try {
            var first = new MarketAnalyticsService(duckDb, storage, catalog, null, props, provider, null);
            var hydrated = first.analyzeVerifiedStock("TCS", 1);
            assertThat(hydrated.get("nifty50ReturnPct")).isInstanceOf(Number.class);
            verify(yahoo, times(1)).bars(eq("TCS.NS"), anyInt());
            verify(yahoo, times(1)).bars(eq("^NSEI"), anyInt());

            var offline = mock(YahooChartService.class);
            when(provider.getIfAvailable()).thenReturn(offline);
            var restarted = new MarketAnalyticsService(duckDb, storage, catalog, null, props, provider, null);
            var reread = restarted.analyzeVerifiedStock("TCS", 1);
            assertThat(reread.get("source")).isEqualTo("DUCKDB_YAHOO_CACHE");
            assertThat(reread.get("nifty50ReturnPct")).isEqualTo(hydrated.get("nifty50ReturnPct"));
            assertThat(reread.get("nifty50EndDate")).isEqualTo(end.toString());
            assertThat(reread.get("sma50")).isEqualTo(525.5);
            assertThat(reread.get("rsi14")).isEqualTo(100.0);
            assertThat(reread.get("last_raw_close")).isEqualTo(550.0);
            verify(offline, org.mockito.Mockito.never()).bars(anyString(), anyInt());
            verify(offline, org.mockito.Mockito.never()).fundamentals(anyString());
        } finally {
            duckDb.shutdown();
        }
    }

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
            MarketAnalyticsService market = new MarketAnalyticsService(duckDb, storage, catalog, backfill, props, null, null);
            Map<String, Object> rel = market.analyze10YStock("RELIANCE.NS", 5);
            assertThat(rel.get("found")).isEqualTo(true);
            assertThat(rel.get("symbol")).isEqualTo("RELIANCE");
            assertThat(((Number) rel.get("trading_days")).longValue()).isGreaterThan(1000L);
            assertThat(catalog.findActiveDataset(HistoricalPriceBackfillService.DATASET_PRICES_DAILY)
                    .orElseThrow().origin()).isEqualTo(LakeCatalogRepository.DEMO_ORIGIN);
            for (String ticker : List.of("SMALLBASE", "RELIANCE")) {
                assertThat(market.analyzeVerifiedStock(ticker, 5)).containsEntry("found", false);
            }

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
            MarketAnalyticsService market = new MarketAnalyticsService(duckDb, storage, catalog, backfill, props, provider, null);

            // First call fetches from Yahoo once and persists into DuckDB silver/prices_yahoo_cache.parquet
            Map<String, Object> first = market.analyze10YStock("ZOMATO", 10);
            assertThat(first.get("found")).isEqualTo(true);
            assertThat(first.get("source")).isEqualTo("DUCKDB_YAHOO_CACHE");
            assertThat(first.get("symbol")).isEqualTo("ZOMATO");
            assertThat(first.get("cagrPct")).isNull();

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

    @Test
    @SuppressWarnings("unchecked")
    void analyze10YPrefersRealYahooPricesOverSeededSampleLakeForSeededSymbols() {
        AnalyticsProperties props = new AnalyticsProperties();
        props.setLocalDir(tempDir.resolve("lake-seeded").toString());
        props.setSpillDir(tempDir.resolve("spill-seeded").toString());

        DuckDbEngine duckDb = new DuckDbEngine(props);
        LocalLakeStorage storage = new LocalLakeStorage(props);
        LakeCatalogRepository catalog = inMemoryCatalog();
        HistoricalPriceBackfillService backfill = new HistoricalPriceBackfillService(duckDb, storage, catalog);

        YahooChartService yahoo = mock(YahooChartService.class);
        List<Map<String, Object>> bars = new java.util.ArrayList<>();
        java.time.LocalDate today = java.time.LocalDate.now();
        for (int i = 59; i >= 0; i--) {
            bars.add(Map.of("date", today.minusDays(i).toString(), "close", 860.0, "volume", 1_000_000.0));
        }
        when(yahoo.bars(eq("HDFCBANK.NS"), anyInt())).thenReturn(new YahooChartService.ChartRead(bars, false));
        ObjectProvider<YahooChartService> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(yahoo);

        try {
            backfill.ensureSampleLakeReady(1);
            MarketAnalyticsService market = new MarketAnalyticsService(duckDb, storage, catalog, backfill, props, provider, null);

            Map<String, Object> result = market.analyze10YStock("HDFCBANK", 10);
            assertThat(result.get("source")).isEqualTo("DUCKDB_YAHOO_CACHE");
            assertThat(((Number) result.get("last_raw_close")).doubleValue()).isEqualTo(860.0);
        } finally {
            duckDb.shutdown();
        }
    }

    @Test
    void analyze10YDoesNotFallBackToUnadjustedLakeWhenYahooIsConfigured() {
        AnalyticsProperties props = new AnalyticsProperties();
        props.setLocalDir(tempDir.resolve("lake-yahoo-miss").toString());
        props.setSpillDir(tempDir.resolve("spill-yahoo-miss").toString());

        DuckDbEngine duckDb = new DuckDbEngine(props);
        LocalLakeStorage storage = new LocalLakeStorage(props);
        LakeCatalogRepository catalog = inMemoryCatalog();
        HistoricalPriceBackfillService backfill = new HistoricalPriceBackfillService(duckDb, storage, catalog);

        YahooChartService yahoo = mock(YahooChartService.class);
        when(yahoo.bars(anyString(), anyInt())).thenReturn(new YahooChartService.ChartRead(List.of(), false));
        ObjectProvider<YahooChartService> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(yahoo);

        try {
            backfill.ensureSampleLakeReady(1);
            MarketAnalyticsService market = new MarketAnalyticsService(duckDb, storage, catalog, backfill, props, provider, null);
            Map<String, Object> lakeOnly = new MarketAnalyticsService(duckDb, storage, catalog, backfill, props, null, null)
                    .analyze10YStock("HDFCBANK", 1);
            assertThat(lakeOnly.get("found")).isEqualTo(true);
            double lakeClose = ((Number) lakeOnly.get("last_raw_close")).doubleValue();

            Map<String, Object> result = market.analyze10YStock("HDFCBANK", 1);
            assertThat(result.get("found")).isEqualTo(false);
            assertThat(result.get("source")).isNotEqualTo("DUCKDB_LAKE");
            if (result.get("last_raw_close") instanceof Number close) {
                assertThat(close.doubleValue()).isNotEqualTo(lakeClose);
            }
        } finally {
            duckDb.shutdown();
        }
    }

    @Test
    void analyze10YDoesNotServePreSplitYahooCacheWhenYahooFetchFails() {
        AnalyticsProperties props = new AnalyticsProperties();
        props.setLocalDir(tempDir.resolve("lake-stale-presplit").toString());
        props.setSpillDir(tempDir.resolve("spill-stale-presplit").toString());

        DuckDbEngine duckDb = new DuckDbEngine(props);
        LocalLakeStorage storage = new LocalLakeStorage(props);
        LakeCatalogRepository catalog = inMemoryCatalog();
        HistoricalPriceBackfillService backfill = new HistoricalPriceBackfillService(duckDb, storage, catalog);

        YahooChartService yahoo = mock(YahooChartService.class);
        java.time.LocalDate staleEnd = java.time.LocalDate.now().minusDays(10);
        ObjectProvider<YahooChartService> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(yahoo);

        try {
            backfill.ensureSampleLakeReady(1);
            Map<String, Object> lakeOnly = new MarketAnalyticsService(duckDb, storage, catalog, backfill, props, null, null)
                    .analyze10YStock("HDFCBANK", 1);
            double lakeClose = ((Number) lakeOnly.get("last_raw_close")).doubleValue();
            List<Map<String, Object>> unadjusted = new java.util.ArrayList<>();
            for (int i = 59; i >= 0; i--) {
                unadjusted.add(Map.of("date", staleEnd.minusDays(i).toString(), "close", lakeClose, "volume", 1_000_000.0));
            }
            when(yahoo.bars(eq("HDFCBANK.NS"), anyInt())).thenReturn(new YahooChartService.ChartRead(unadjusted, false));

            MarketAnalyticsService market = new MarketAnalyticsService(duckDb, storage, catalog, backfill, props, provider, null);
            Map<String, Object> seeded = market.analyze10YStock("HDFCBANK", 1);
            assertThat(seeded.get("found")).isEqualTo(true);

            when(yahoo.bars(anyString(), anyInt())).thenReturn(new YahooChartService.ChartRead(List.of(), false));
            Map<String, Object> result = market.analyze10YStock("HDFCBANK", 1);
            assertThat(result.get("source")).isNotEqualTo("DUCKDB_LAKE");
            assertThat(result.get("found")).isEqualTo(true);
        } finally {
            duckDb.shutdown();
        }
    }

    @Test
    void analyze10YDoesNotTreatSavedYahooBarsAsALiveRefresh() {
        AnalyticsProperties props = new AnalyticsProperties();
        props.setLocalDir(tempDir.resolve("lake-saved-yahoo").toString());
        props.setSpillDir(tempDir.resolve("spill-saved-yahoo").toString());

        DuckDbEngine duckDb = new DuckDbEngine(props);
        LocalLakeStorage storage = new LocalLakeStorage(props);
        LakeCatalogRepository catalog = inMemoryCatalog();
        HistoricalPriceBackfillService backfill = new HistoricalPriceBackfillService(duckDb, storage, catalog);

        YahooChartService yahoo = mock(YahooChartService.class);
        ObjectProvider<YahooChartService> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(yahoo);

        try {
            backfill.ensureSampleLakeReady(1);
            Map<String, Object> lakeOnly = new MarketAnalyticsService(duckDb, storage, catalog, backfill, props, null, null)
                    .analyze10YStock("HDFCBANK", 1);
            double lakeClose = ((Number) lakeOnly.get("last_raw_close")).doubleValue();
            List<Map<String, Object>> saved = new java.util.ArrayList<>();
            java.time.LocalDate staleEnd = java.time.LocalDate.now().minusDays(10);
            for (int i = 59; i >= 0; i--) {
                saved.add(Map.of("date", staleEnd.minusDays(i).toString(), "close", lakeClose, "volume", 1_000_000.0));
            }
            when(yahoo.bars(eq("HDFCBANK.NS"), anyInt())).thenReturn(new YahooChartService.ChartRead(saved, true));
            when(yahoo.bars(eq("HDFCBANK.BO"), anyInt())).thenReturn(new YahooChartService.ChartRead(List.of(), true));

            MarketAnalyticsService market = new MarketAnalyticsService(duckDb, storage, catalog, backfill, props, provider, null);
            Map<String, Object> result = market.analyze10YStock("HDFCBANK", 1);
            assertThat(result.get("source")).isNotEqualTo("DUCKDB_LAKE");
        } finally {
            duckDb.shutdown();
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void analyze10YAttachesLiveYahooFundamentalsWhenLocalTableMisses() {
        AnalyticsProperties props = new AnalyticsProperties();
        props.setLocalDir(tempDir.resolve("lake-livefund").toString());
        props.setSpillDir(tempDir.resolve("spill-livefund").toString());

        DuckDbEngine duckDb = new DuckDbEngine(props);
        LocalLakeStorage storage = new LocalLakeStorage(props);
        LakeCatalogRepository catalog = inMemoryCatalog();
        HistoricalPriceBackfillService backfill = new HistoricalPriceBackfillService(duckDb, storage, catalog);

        YahooChartService yahoo = mock(YahooChartService.class);
        List<Map<String, Object>> bars = new java.util.ArrayList<>();
        java.time.LocalDate today = java.time.LocalDate.now();
        for (int i = 59; i >= 0; i--) {
            bars.add(Map.of("date", today.minusDays(i).toString(), "close", 1092.0, "volume", 1_000_000.0));
        }
        when(yahoo.bars(eq("SBIN.NS"), anyInt())).thenReturn(new YahooChartService.ChartRead(bars, false));
        Map<String, Object> liveFundamentals = new java.util.LinkedHashMap<>();
        liveFundamentals.put("symbol", "SBIN");
        liveFundamentals.put("ttm_revenue_cr", 392442.41);
        liveFundamentals.put("revenue_yoy_pct", 7.8);
        liveFundamentals.put("roe_pct", 14.67);
        liveFundamentals.put("opm_pct", 30.25);
        liveFundamentals.put("debt_to_equity", 1.10);
        when(yahoo.fundamentals("SBIN")).thenReturn(liveFundamentals);
        ObjectProvider<YahooChartService> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(yahoo);

        try {
            backfill.ensureSampleLakeReady(1);
            MarketAnalyticsService market = new MarketAnalyticsService(duckDb, storage, catalog, backfill, props, provider, null);

            Map<String, Object> result = market.analyze10YStock("SBIN", 10);
            verify(yahoo).fundamentals("SBIN");
            assertThat(result.get("source")).isEqualTo("DUCKDB_YAHOO_CACHE");
            Map<String, Object> fundamentals = (Map<String, Object>) result.get("fundamentals");
            assertThat(fundamentals).isNotNull();
            assertThat(((Number) fundamentals.get("revenue_yoy_pct")).doubleValue()).isEqualTo(7.8);
            assertThat(((Number) fundamentals.get("roe_pct")).doubleValue()).isEqualTo(14.67);
            assertThat(((Number) fundamentals.get("debt_to_equity")).doubleValue()).isEqualTo(1.10);
        } finally {
            duckDb.shutdown();
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void analyze10YKeepsDailyHighLowAndMarksUnrecoveredDrawdowns() {
        AnalyticsProperties props = new AnalyticsProperties();
        props.setLocalDir(tempDir.resolve("lake-ohlc").toString());
        props.setSpillDir(tempDir.resolve("spill-ohlc").toString());

        DuckDbEngine duckDb = new DuckDbEngine(props);
        LocalLakeStorage storage = new LocalLakeStorage(props);
        LakeCatalogRepository catalog = inMemoryCatalog();
        HistoricalPriceBackfillService backfill = new HistoricalPriceBackfillService(duckDb, storage, catalog);

        YahooChartService yahoo = mock(YahooChartService.class);
        List<Map<String, Object>> bars = new java.util.ArrayList<>();
        java.time.LocalDate today = java.time.LocalDate.now();
        for (int i = 79; i >= 0; i--) {
            double close = i > 20 ? 100.0 + (80 - i) : 70.0;
            bars.add(Map.of(
                    "date", today.minusDays(i).toString(),
                    "open", close,
                    "high", close + 4.5,
                    "low", close - 3.25,
                    "close", close,
                    "volume", 1_000_000.0));
        }
        when(yahoo.bars(eq("NSDL.NS"), anyInt()))
                .thenReturn(new YahooChartService.ChartRead(List.of(), false));
        when(yahoo.bars(eq("NSDL.BO"), anyInt()))
                .thenReturn(new YahooChartService.ChartRead(bars, false));
        ObjectProvider<YahooChartService> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(yahoo);

        try {
            backfill.ensureSampleLakeReady(1);
            MarketAnalyticsService market = new MarketAnalyticsService(duckDb, storage, catalog, backfill, props, provider, null);

            Map<String, Object> result = market.analyze10YStock("NSDL", 10);
            assertThat(result.get("found")).isEqualTo(true);
            assertThat(result.get("sma200")).isNull();
            assertThat(result.get("sma50")).isNotNull();
            assertThat(result.get("drawdownRecovered")).isEqualTo(false);
            List<Map<String, Object>> series = (List<Map<String, Object>>) result.get("recentSeries");
            assertThat(series).isNotEmpty();
            Map<String, Object> latest = series.get(0);
            assertThat(((Number) latest.get("raw_high")).doubleValue())
                    .isGreaterThan(((Number) latest.get("raw_close")).doubleValue());
            assertThat(((Number) latest.get("raw_low")).doubleValue())
                    .isLessThan(((Number) latest.get("raw_close")).doubleValue());
            assertThat(result.get("sma252")).isNull();
            double[] closes = new double[bars.size()];
            for (int i = 0; i < bars.size(); i++) {
                closes[i] = ((Number) bars.get(i).get("close")).doubleValue();
            }
            assertThat(((Number) result.get("rsi14")).doubleValue())
                    .isCloseTo(wilderRsi14(closes), org.assertj.core.data.Offset.offset(0.05));
        } finally {
            duckDb.shutdown();
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void analyze10YUses252DayMeanAndWilderRsi() {
        AnalyticsProperties props = new AnalyticsProperties();
        props.setLocalDir(tempDir.resolve("lake-avg").toString());
        props.setSpillDir(tempDir.resolve("spill-avg").toString());

        DuckDbEngine duckDb = new DuckDbEngine(props);
        LocalLakeStorage storage = new LocalLakeStorage(props);
        LakeCatalogRepository catalog = inMemoryCatalog();
        HistoricalPriceBackfillService backfill = new HistoricalPriceBackfillService(duckDb, storage, catalog);

        YahooChartService yahoo = mock(YahooChartService.class);
        List<Map<String, Object>> bars = new java.util.ArrayList<>();
        java.time.LocalDate today = java.time.LocalDate.now();
        for (int i = 299; i >= 0; i--) {
            double close = 100.0 + ((299 - i) % 17) - (i < 20 ? 8.0 : 0.0);
            bars.add(Map.of(
                    "date", today.minusDays(i).toString(),
                    "open", close,
                    "high", close + 2.0,
                    "low", close - 1.5,
                    "close", close,
                    "rawClose", close,
                    "volume", 1_000_000.0));
        }
        when(yahoo.bars(eq("TCS.NS"), anyInt()))
                .thenReturn(new YahooChartService.ChartRead(bars, false));
        ObjectProvider<YahooChartService> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(yahoo);

        try {
            backfill.ensureSampleLakeReady(1);
            MarketAnalyticsService market = new MarketAnalyticsService(duckDb, storage, catalog, backfill, props, provider, null);

            Map<String, Object> result = market.analyze10YStock("TCS", 10);
            double[] closes = new double[bars.size()];
            double sum252 = 0.0;
            for (int i = 0; i < bars.size(); i++) {
                closes[i] = ((Number) bars.get(i).get("close")).doubleValue();
            }
            for (int i = closes.length - 252; i < closes.length; i++) {
                sum252 += closes[i];
            }
            assertThat(result.get("sma252")).isNotNull();
            assertThat(((Number) result.get("sma252")).doubleValue())
                    .isCloseTo(sum252 / 252.0, org.assertj.core.data.Offset.offset(0.02));
            assertThat(((Number) result.get("rsi14")).doubleValue())
                    .isCloseTo(wilderRsi14(closes), org.assertj.core.data.Offset.offset(0.05));
            assertThat(((Number) result.get("rsi14")).doubleValue())
                    .isNotCloseTo(cutlerRsi14(closes), org.assertj.core.data.Offset.offset(0.2));
        } finally {
            duckDb.shutdown();
        }
    }

    private static double wilderRsi14(double[] closes) {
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
        return 100.0 - (100.0 / (1.0 + avgGain / avgLoss));
    }

    private static double cutlerRsi14(double[] closes) {
        double gain = 0.0;
        double loss = 0.0;
        for (int i = closes.length - 14; i < closes.length; i++) {
            double diff = closes[i] - closes[i - 1];
            if (diff > 0) gain += diff;
            else loss -= diff;
        }
        if (loss <= 1e-12) return 100.0;
        return 100.0 - (100.0 / (1.0 + (gain / 14.0) / (loss / 14.0)));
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
        doAnswer(inv -> {
            String key = inv.getArgument(0);
            store.put(key, new LakeCatalogRepository.ActiveDataset(
                    key, inv.getArgument(1), inv.getArgument(2), inv.getArgument(3), inv.getArgument(4),
                    inv.getArgument(6), inv.getArgument(8), inv.getArgument(9), inv.getArgument(10)));
            return null;
        }).when(repo).upsertDatasetVersion(anyString(), anyString(), anyLong(), anyString(), anyLong(),
                anyLong(), anyString(), anyString(), anyString(), anyString(), any());
        when(repo.findActiveDataset(anyString())).thenAnswer(inv -> Optional.ofNullable(store.get(inv.getArgument(0))));
        when(repo.findVerifiedDataset(anyString())).thenAnswer(inv ->
                Optional.ofNullable(store.get(inv.getArgument(0)))
                        .filter(LakeCatalogRepository.ActiveDataset::isVerifiedMarketData));
        when(repo.listActiveDatasets()).thenAnswer(inv -> List.copyOf(store.values()));
        return repo;
    }
}

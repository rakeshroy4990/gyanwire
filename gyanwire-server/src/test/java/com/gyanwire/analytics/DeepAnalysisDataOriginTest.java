package com.gyanwire.analytics;

import com.gyanwire.analytics.duckdb.LakeCatalogRepository;
import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import com.gyanwire.analytics.duckdb.DuckDbEngine;
import com.gyanwire.analytics.duckdb.DuckDbQueryGuard;
import com.gyanwire.analytics.duckdb.LocalLakeStorage;
import com.gyanwire.analytics.market.MarketAnalyticsService;
import com.gyanwire.analytics.pipeline.HistoricalPriceBackfillService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.Instant;
import java.nio.file.Path;
import java.nio.file.Files;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;

class DeepAnalysisDataOriginTest {
    @TempDir Path temp;

    @Test
    @DisplayName("04-A demo origin excludes a fictional ticker and a realistic ticker")
    void excludesDemoByOrigin() {
        var catalog = new LakeCatalogRepository(new JdbcTemplate()) {
            @Override
            public Optional<ActiveDataset> findActiveDataset(String key) {
                return Optional.of(new ActiveDataset(key, "silver", 4, "fixture.parquet", 2, "fixture",
                        "DEMO", "Backfill fixture", Instant.parse("2026-12-26T06:30:00Z")));
            }
        };
        assertThat(catalog.findActiveDataset("prices")).isPresent();
        assertThat(catalog.findVerifiedDataset("prices")).isEmpty();
    }

    @Test
    @DisplayName("04-B mixed sector inputs count only verified rows")
    void excludesDemoFromSectorAggregate() throws Exception {
        var props = new AnalyticsProperties();
        Path lake = temp.toRealPath();
        props.setLocalDir(lake.toString());
        props.setSpillDir(lake.resolve("spill").toString());
        var engine = new DuckDbEngine(props);
        var storage = new LocalLakeStorage(props);
        Path input = Files.createDirectories(lake.resolve("silver")).resolve("prices.parquet");
        try {
            engine.executeJobSql(connection -> {
                try (var statement = connection.createStatement()) {
                    statement.execute("""
                            COPY (SELECT * FROM (VALUES
                                ('REAL', 'Sector', 'LARGE', DATE '2026-12-24', 100.0, 1.0, 'VERIFIED_MARKET'),
                                ('REAL', 'Sector', 'LARGE', DATE '2026-12-25', 110.0, 1.0, 'VERIFIED_MARKET'),
                                ('REALISTIC', 'Sector', 'LARGE', DATE '2026-12-24', 10.0, 1.0, 'DEMO'),
                                ('REALISTIC', 'Sector', 'LARGE', DATE '2026-12-25', 900.0, 1.0, 'DEMO')
                            ) AS rows(symbol, sector, cap_tier, trade_date, tr_adj_close, adv20_inr, data_origin))
                            TO %s (FORMAT PARQUET)
                            """.formatted(DuckDbQueryGuard.sqlQuotePath(input)));
                }
                return null;
            });
            var catalog = new LakeCatalogRepository(new JdbcTemplate()) {
                @Override
                public Optional<ActiveDataset> findActiveDataset(String key) {
                    if (!HistoricalPriceBackfillService.DATASET_PRICES_DAILY.equals(key)) return Optional.empty();
                    return Optional.of(new ActiveDataset(key, "silver", 4, "silver/prices.parquet", 4, "fixture",
                            "VERIFIED_MARKET", "Fixture Exchange", Instant.parse("2026-12-26T06:30:00Z")));
                }
            };
            var market = new MarketAnalyticsService(engine, storage, catalog, null, props, null, null);
            var aggregate = market.aggregateVerifiedSectors();
            assertThat(aggregate.get("totalRowsScanned")).isEqualTo(2L);
            var buckets = (List<?>) aggregate.get("buckets");
            assertThat(buckets).hasSize(1);
            var bucket = (Map<?, ?>) buckets.get(0);
            assertThat(((Number) bucket.get("stock_count")).intValue()).isEqualTo(1);
            assertThat(((Number) bucket.get("avg_total_return_pct")).doubleValue()).isEqualTo(10.0);
            assertThat(bucket.get("top_stocks").toString()).doesNotContain("REALISTIC");
        } finally {
            engine.shutdown();
        }
    }

    @Test
    @DisplayName("04-C a legacy dataset with unknown origin does not qualify")
    void oldDatasetsStayUnknown() {
        var oldDataset = new LakeCatalogRepository.ActiveDataset("legacy", "silver", 1, "old.parquet", 3, "fixture");
        assertThat(oldDataset.isVerifiedMarketData()).isFalse();
    }

    @Test
    @DisplayName("04-D verified origin metadata exposes version, provider and publication time")
    void exportsVerifiedMetadata() {
        Instant effective = Instant.parse("2026-12-26T06:30:00Z");
        var row = new LakeCatalogRepository.ActiveDataset("prices", "silver", 5, "fixture.parquet", 3, "fixture",
                "VERIFIED_MARKET", "Fixture Exchange", effective);
        assertThat(row.isVerifiedMarketData()).isTrue();
        assertThat(row.provenance()).containsEntry("origin", "VERIFIED_MARKET")
                .containsEntry("datasetRevision", 5L).containsEntry("provider", "Fixture Exchange")
                .containsEntry("effectiveAt", effective.toString());
    }
}

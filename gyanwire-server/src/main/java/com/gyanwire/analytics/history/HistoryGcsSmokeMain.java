package com.gyanwire.analytics.history;

import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import com.gyanwire.analytics.duckdb.DuckDbEngine;
import com.gyanwire.analytics.duckdb.GcsLakeStorage;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/** Standalone staging-only check: no Spring context, datasource, or exchange access. */
public final class HistoryGcsSmokeMain {
    private static final String STAGING_BUCKET = "gyanwire-analytics-lake-staging-1023853361537";
    private static final LocalDate DAY = LocalDate.of(2000, 1, 1);

    private HistoryGcsSmokeMain() {}

    private static AnalyticsProperties properties(String mode) {
        if (!STAGING_BUCKET.equals(System.getenv("DUCKDB_LAKE_GCS_BUCKET"))) {
            throw new IllegalStateException("This probe requires the isolated Gyanwire staging bucket");
        }
        var props = new AnalyticsProperties();
        props.setRuntimeMode(mode);
        props.setLakeProvider("gcs");
        props.setGcsBucket(STAGING_BUCKET);
        props.setGcsMountDir("/mnt/lake");
        props.setMemoryLimit("320MB");
        props.setThreads(1);
        props.setSpillDir("/tmp/duckdb-spill");
        props.setMaxTempSize("256MB");
        props.setExtensionDir("/opt/duckdb/extensions");
        return props;
    }

    public static void main(String[] args) throws Exception {
        if (args.length > 1) throw new IllegalArgumentException("Expected zero arguments or a smoke object path");
        String path;
        if (args.length == 0) {
            var props = properties("job");
            var engine = new DuckDbEngine(props);
            try {
                var lake = new HistoryLake(engine, new GcsLakeStorage(props));
                // Non-exchange fixture; no manifest or real market data is created.
                var published = lake.publish("SMOKE", DAY, List.of(
                        new BhavCopy.Bar("smoke", "SMOKE", "EQ", "", "", "Synthetic fixture", 10, 12, 9, 11, 100)));
                path = published.path();
                System.out.println("PASS: Java SDK immutable Parquet publish: " + path + " bytes=" + published.bytes());
            } finally {
                engine.shutdown();
            }
        } else {
            path = args[0];
        }
        // Allow only synthetic objects, including in the optional read-only second execution.
        if (!path.matches("silver/exchange/SMOKE/2000/2000-01-01-[0-9a-f-]{36}\\.parquet")) {
            throw new IllegalArgumentException("Expected a synthetic smoke object path");
        }
        var readerProps = properties("api");
        var reader = new DuckDbEngine(readerProps);
        try {
            var lake = new HistoryLake(reader, new GcsLakeStorage(readerProps));
            var rows = lake.read(List.of(path), "smoke", DAY, DAY);
            var expected = Map.of("date", DAY.toString(), "open", 10d, "high", 12d, "low", 9d,
                    "rawClose", 11d, "volume", 100L);
            if (rows.size() != 1 || !expected.equals(rows.get(0))) {
                throw new IllegalStateException("Synthetic Parquet row did not match expected values: " + rows);
            }
            System.out.println("PASS: API-mode DuckDB cold read and OHLCV reconciliation: " + path);
        } finally {
            reader.shutdown();
        }
    }
}

package com.gyanwire.analytics.history;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import com.gyanwire.analytics.duckdb.DuckDbEngine;
import com.gyanwire.analytics.duckdb.DuckDbQueryGuard;
import com.gyanwire.analytics.duckdb.GcsLakeStorage;
import com.gyanwire.analytics.jobs.TradingCalendarService;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDate;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.util.HexFormat;

/** Dedicated cloud entry point: no web server, unrelated scheduled tasks or automatic migrations. */
public final class HistoryIngestionMain {
    private HistoryIngestionMain() {}

    private static String env(String name, String fallback) {
        return System.getenv().getOrDefault(name, fallback);
    }

    private static String required(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) throw new IllegalStateException("Missing " + name);
        return value;
    }

    public static void main(String[] args) throws Exception {
        if (args.length > 3) throw new IllegalArgumentException("Expected mode, optional ISO date, optional limit");
        String mode = args.length > 0 ? args[0] : "sync";
        if (!java.util.Set.of("validate", "pilot", "backfill", "sync", "mirror-plan", "mirror-apply").contains(mode)) {
            throw new IllegalArgumentException("Invalid history worker mode");
        }
        boolean readOnly = "validate".equals(mode) || "mirror-plan".equals(mode);
        if (!readOnly && !Boolean.parseBoolean(env("MARKET_ARCHIVE_AUTHORIZED", "false"))) {
            throw new IllegalStateException("Exchange archive source is not authorized; no ingestion attempted");
        }
        LocalDate day = args.length > 1 && !args[1].isBlank() ? LocalDate.parse(args[1]) : LocalDate.now(TradingCalendarService.IST);
        int limit = args.length > 2 ? Integer.parseInt(args[2]) : 20;
        boolean local = Boolean.parseBoolean(env("HISTORY_LOCAL_EXECUTION", "false"));
        if (mode.startsWith("mirror-") && !local) throw new IllegalStateException("Mirror import is local-only");
        if (local && !readOnly && (!java.util.Set.of("pilot", "mirror-apply").contains(mode) || env("MARKET_ARCHIVE_DIRECTORY", "").isBlank())) {
            throw new IllegalStateException("Local writes require explicit file-mirror mode and a supplied archive mirror; HTTP ingestion is disabled");
        }
        var props = new AnalyticsProperties();
        props.setRuntimeMode(readOnly ? "api" : "job");
        props.setLakeProvider("gcs");
        props.setGcsBucket(required("DUCKDB_LAKE_GCS_BUCKET"));
        if (local && !"gyanwire-analytics-lake".equals(props.getGcsBucket())) {
            throw new IllegalStateException("Local worker must use the shared production lake");
        }
        props.setGcsReadMode(local ? "sdk_cache" : "mount");
        props.setGcsMountDir(local ? required("DUCKDB_LAKE_GCS_MOUNT_DIR") : "/mnt/lake");
        props.setMemoryLimit("768MB");
        props.setThreads(1);
        props.setSpillDir(local ? env("DUCKDB_SPILL_DIR", "./data/duckdb-spill") : "/tmp/duckdb-spill");
        props.setMaxTempSize("256MB");
        props.setExtensionDir(local ? env("DUCKDB_EXTENSION_DIR", "./.duckdb/extensions") : "/opt/duckdb/extensions");

        var config = new HikariConfig();
        config.setJdbcUrl(required("SPRING_DATASOURCE_URL"));
        config.setUsername(required("SPRING_DATASOURCE_USERNAME"));
        config.setPassword(required("SPRING_DATASOURCE_PASSWORD"));
        config.setMaximumPoolSize(2);
        config.setMinimumIdle(0);
        config.addDataSourceProperty("prepareThreshold", "0");
        try (var datasource = new HikariDataSource(config)) {
            var jdbc = new JdbcTemplate(datasource);
            if (local && !"gyanwire".equals(jdbc.queryForObject("SELECT current_database()", String.class))) {
                throw new IllegalStateException("Local history worker must use the shared gyanwire database");
            }
            if (!Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT FROM public.gyanwire_flyway_schema_history WHERE version='68' AND success)", Boolean.class))) {
                throw new IllegalStateException("Flyway V68 must be applied by the application before ingestion");
            }
            var engine = new DuckDbEngine(props);
            try {
                var storage = new GcsLakeStorage(props);
                if ("validate".equals(mode)) {
                    validateActiveLake(jdbc, engine, storage);
                    validatePilot(jdbc, engine, storage);
                    return;
                }
                var sync = new ExchangeSync(jdbc, new TransactionTemplate(new DataSourceTransactionManager(datasource)), storage,
                        new HistoryLake(engine, storage), props, new ObjectMapper());
                sync.authorized = !readOnly;
                sync.directory = env("MARKET_ARCHIVE_DIRECTORY", "");
                sync.minimum = Integer.parseInt(env("MARKET_ARCHIVE_MIN_BARS", "100"));
                sync.nseStart = env("MARKET_ARCHIVE_NSE_START", "1994-11-03");
                sync.bseStart = env("MARKET_ARCHIVE_BSE_START", "2007-01-01");
                if (mode.startsWith("mirror-")) {
                    HistoryMirrorBatch.run(jdbc, sync, java.nio.file.Path.of(required("MARKET_ARCHIVE_DIRECTORY")),
                            Integer.parseInt(env("GW_HISTORY_BATCH_SESSIONS", "30")), env("GW_HISTORY_BATCH_FROM", ""),
                            env("GW_HISTORY_BATCH_TO", ""), sync.minimum, "mirror-apply".equals(mode));
                } else sync.run(mode, day, limit);
            } finally {
                engine.shutdown();
            }
        }
    }
    /** Read-only production cutover check; never downloads exchange archives or changes the catalog. */
    private static void validateActiveLake(JdbcTemplate jdbc, DuckDbEngine engine, GcsLakeStorage storage) throws Exception {
        var entries = jdbc.queryForList("SELECT dataset_key, active_uri, row_count, bytes_size, sha256 FROM public.lake_datasets ORDER BY dataset_key");
        if (entries.isEmpty()) throw new IllegalStateException("No active analytics datasets to validate");
        for (var entry : entries) {
            String key = entry.get("dataset_key").toString();
            var path = storage.resolveReadablePath(entry.get("active_uri").toString());
            if (Files.size(path) != ((Number)entry.get("bytes_size")).longValue()) {
                throw new IllegalStateException("Active Parquet size mismatch: " + key);
            }
            var digest = MessageDigest.getInstance("SHA-256");
            try (var in = Files.newInputStream(path)) {
                byte[] buffer = new byte[65536];
                for (int n; (n = in.read(buffer)) != -1;) digest.update(buffer, 0, n);
            }
            if (!HexFormat.of().formatHex(digest.digest()).equalsIgnoreCase(entry.get("sha256").toString())) {
                throw new IllegalStateException("Active Parquet checksum mismatch: " + key);
            }
            long actual = engine.query(conn -> {
                try (var stmt = conn.createStatement(); var rs = stmt.executeQuery("SELECT count(*) FROM read_parquet(" + DuckDbQueryGuard.sqlQuotePath(path) + ")")) {
                    rs.next(); return rs.getLong(1);
                }
            });
            if (actual != ((Number)entry.get("row_count")).longValue()) {
                throw new IllegalStateException("Active Parquet row count mismatch: " + key);
            }
            System.out.println("PASS: " + key + " rows=" + actual);
        }
        System.out.println("PASS: production catalog, immutable objects and DuckDB reads reconciled");
    }

    /** Bounded reconciliation of both retained original files against their published price rows. */
    private static void validatePilot(JdbcTemplate jdbc, DuckDbEngine engine, GcsLakeStorage storage) throws Exception {
        var day = LocalDate.of(2026, 12, 23);
        var entries = jdbc.queryForList("SELECT venue,raw_path,checksum,parquet_path,records,raw_bytes,parquet_bytes FROM public.market_archive WHERE session_date=? AND state='PUBLISHED' ORDER BY venue", day);
        if (entries.isEmpty()) {
            System.out.println("INFO: no published December 23 pilot; exchange validation not yet applicable");
            return;
        }
        if (entries.size()!=2) throw new IllegalStateException("Pilot requires both venues");
        for (var row : entries) {
            var venue = BhavCopy.Venue.valueOf(row.get("venue").toString());
            var raw = storage.resolveReadablePath(row.get("raw_path").toString());
            var parquet = storage.resolveReadablePath(row.get("parquet_path").toString());
            if (Files.size(raw) != ((Number)row.get("raw_bytes")).longValue() || Files.size(raw) > 16*1024*1024L
                    || Files.size(parquet) != ((Number)row.get("parquet_bytes")).longValue())
                throw new IllegalStateException("Pilot object size mismatch: " + venue);
            byte[] source = Files.readAllBytes(raw);
            String sha = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(source));
            String expectedSha = venue == BhavCopy.Venue.NSE
                    ? "87143fed8d1f0cfdc44fe97ddb7cc4d231dd5696ee14af0c7dbf75589e0a197f"
                    : "74ea72b8550a45f77f92e59b9cb71d7c5ef626cf573936b30948c355f8e6f356";
            int expectedCount = venue == BhavCopy.Venue.NSE ? 3112 : 4669;
            if (!expectedSha.equals(sha) || !sha.equalsIgnoreCase(row.get("checksum").toString())
                    || ((Number)row.get("records")).longValue()!=expectedCount)
                throw new IllegalStateException("Pilot source identity or manifest mismatch: " + venue);
            reconcilePilotRows(engine, parquet, day, venue, source, expectedCount);
            System.out.println("PASS: " + venue + " " + day + " source checksum and all " + expectedCount + " OHLCV rows reconciled");
        }
    }

    static void reconcilePilotRows(DuckDbEngine engine, java.nio.file.Path parquet, LocalDate day,
                                   BhavCopy.Venue venue, byte[] source, int expectedCount) throws Exception {
        var expected = new java.util.HashMap<String,BhavCopy.Bar>();
        for (var bar : BhavCopy.parse(venue, day, source)) expected.put(bar.instrument(), bar);
        if (expected.size()!=expectedCount) throw new IllegalStateException("Pilot source row count mismatch: " + venue);
        long count = engine.query(conn -> {
            try (var ps=conn.prepareStatement("SELECT instrument,raw_open,raw_high,raw_low,raw_close,volume FROM read_parquet(" + DuckDbQueryGuard.sqlQuotePath(parquet) + ") WHERE trade_date=?")) {
                ps.setDate(1, java.sql.Date.valueOf(day));
                try (var rs=ps.executeQuery()) {
                    long n=0;
                    while (rs.next()) {
                        var b=expected.remove(rs.getString(1));
                        if (b==null || Double.compare(b.open(),rs.getDouble(2))!=0 || Double.compare(b.high(),rs.getDouble(3))!=0
                                || Double.compare(b.low(),rs.getDouble(4))!=0 || Double.compare(b.close(),rs.getDouble(5))!=0
                                || b.volume()!=rs.getLong(6)) throw new IllegalStateException("Pilot Parquet row mismatch: " + venue + " " + rs.getString(1));
                        n++;
                    }
                    return n;
                }
            }
        });
        if (count!=expectedCount || !expected.isEmpty()) throw new IllegalStateException("Missing pilot Parquet rows: " + venue);
    }

}

package com.gyanwire.analytics.duckdb;

import io.opentelemetry.api.GlobalOpenTelemetry;
import io.opentelemetry.api.metrics.LongHistogram;
import io.opentelemetry.api.metrics.Meter;
import jakarta.annotation.PreDestroy;
import org.duckdb.DuckDBConnection;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.locks.ReentrantLock;

/**
 * Embedded DuckDB engine enforcing strict memory, thread, directory allowlist,
 * offline extension, and `lock_configuration = true` security posture across both
 * local development and Cloud Run.
 */
@Component
public class DuckDbEngine {

    private static final Logger log = LoggerFactory.getLogger(DuckDbEngine.class);

    private final AnalyticsProperties props;
    private final ReentrantLock writeLock = new ReentrantLock();
    private final LongHistogram queryLatencyMs;
    private volatile DuckDBConnection rootReadConnection;

    public DuckDbEngine(AnalyticsProperties props) {
        this.props = props;
        Meter meter = GlobalOpenTelemetry.getMeter("com.gyanwire.analytics.duckdb");
        this.queryLatencyMs = meter.histogramBuilder("gyanwire.duckdb.query.latency_ms")
                .setUnit("ms")
                .ofLongs()
                .build();
    }

    @FunctionalInterface
    public interface SqlTask<T> {
        T run(Connection conn) throws SQLException;
    }

    /**
     * Executes a read-only analytical query on a locked-down connection (`enable_external_access=false`,
     * `autoinstall_known_extensions=false`, `lock_configuration=true`).
     */
    public <T> T query(SqlTask<T> task) {
        long startNs = System.nanoTime();
        try (Connection conn = openLockedReadConnection()) {
            return task.run(conn);
        } catch (SQLException ex) {
            throw new IllegalStateException("DuckDB analytical query failed: " + ex.getMessage(), ex);
        } finally {
            long elapsedMs = (System.nanoTime() - startNs) / 1_000_000L;
            queryLatencyMs.record(elapsedMs);
        }
    }

    /**
     * Executes a parameterized SELECT and returns up to `maxRows` rows as ordered maps.
     */
    public List<Map<String, Object>> queryRows(String sql, List<Object> params, int maxRows) {
        int cap = DuckDbQueryGuard.clampLimit(maxRows, 500);
        return query(conn -> {
            try (PreparedStatement ps = conn.prepareStatement(sql)) {
                ps.setQueryTimeout(props.getQueryTimeoutSeconds());
                ps.setMaxRows(cap);
                if (params != null) {
                    for (int i = 0; i < params.size(); i++) {
                        ps.setObject(i + 1, params.get(i));
                    }
                }
                try (ResultSet rs = ps.executeQuery()) {
                    return readResultSet(rs, cap);
                }
            }
        });
    }

    /**
     * Executes a batch/ingestion SQL task (e.g. CSV/JSON -> Parquet COPY).
     * Strictly blocked when `APP_RUNTIME_MODE=api` so the thin Cloud Run API tier never writes to the lake.
     */
    public <T> T executeJobSql(SqlTask<T> task) {
        if (props.isApiOnly()) {
            throw new IllegalStateException("Lake write/job SQL is forbidden in APP_RUNTIME_MODE=api.");
        }
        writeLock.lock();
        long startNs = System.nanoTime();
        try (Connection conn = openJobConnection()) {
            return task.run(conn);
        } catch (SQLException ex) {
            throw new IllegalStateException("DuckDB job execution failed: " + ex.getMessage(), ex);
        } finally {
            writeLock.unlock();
            long elapsedMs = (System.nanoTime() - startNs) / 1_000_000L;
            queryLatencyMs.record(elapsedMs);
        }
    }

    private Connection openLockedReadConnection() throws SQLException {
        DuckDBConnection root = ensureRootReadConnection();
        return root.duplicate();
    }

    private DuckDBConnection ensureRootReadConnection() throws SQLException {
        DuckDBConnection current = rootReadConnection;
        if (current != null && !current.isClosed()) {
            return current;
        }
        synchronized (this) {
            if (rootReadConnection != null && !rootReadConnection.isClosed()) {
                return rootReadConnection;
            }
            DuckDBConnection conn = (DuckDBConnection) DriverManager.getConnection("jdbc:duckdb:");
            configureLockedRead(conn);
            rootReadConnection = conn;
            return conn;
        }
    }

    private void configureLockedRead(Connection conn) throws SQLException {
        String defaultMem = props.isApiOnly() ? "320MB" : "2GB";
        String mem = DuckDbQueryGuard.sanitizeMemoryLimit(props.getMemoryLimit(), defaultMem);
        int threads = props.isApiOnly() ? 1 : props.getThreads();

        Path lakeBase = props.readBasePath();
        Path goldDir = lakeBase.resolve("gold");
        Path silverDir = lakeBase.resolve("silver");
        try {
            if (!props.isGcsLake() || props.isGcsSdkCache()) {
                Files.createDirectories(goldDir);
                Files.createDirectories(silverDir);
            }
        } catch (Exception ex) {
            log.debug("Could not pre-create local lake dirs {}: {}", lakeBase, ex.getMessage());
        }

        try (Statement stmt = conn.createStatement()) {
            stmt.execute("SET memory_limit = '" + mem + "'");
            stmt.execute("SET threads = " + threads);
            configureExtensionsOffline(stmt);
            // Allow read access strictly within the configured lake directories, then lock configuration.
            stmt.execute("SET allowed_directories = ["
                    + DuckDbQueryGuard.sqlQuotePath(goldDir) + ", "
                    + DuckDbQueryGuard.sqlQuotePath(silverDir) + "]");
            stmt.execute("SET enable_external_access = false");
            stmt.execute("SET lock_configuration = true");
        }
    }

    private Connection openJobConnection() throws SQLException {
        Connection conn = DriverManager.getConnection("jdbc:duckdb:");
        String defaultMem = props.isJobOnly() ? "7GB" : "2GB";
        String mem = DuckDbQueryGuard.sanitizeMemoryLimit(props.getMemoryLimit(), defaultMem);
        String maxTemp = DuckDbQueryGuard.sanitizeMemoryLimit(props.getMaxTempSize(), "1536MB");
        try (Statement stmt = conn.createStatement()) {
            stmt.execute("SET memory_limit = '" + mem + "'");
            stmt.execute("SET threads = " + props.getThreads());
            if (props.getSpillDir() != null && !props.getSpillDir().isBlank()) {
                Path spill = Path.of(props.getSpillDir()).toAbsolutePath().normalize();
                try {
                    Files.createDirectories(spill);
                    stmt.execute("SET temp_directory = " + DuckDbQueryGuard.sqlQuotePath(spill));
                    stmt.execute("SET max_temp_directory_size = '" + maxTemp + "'");
                } catch (Exception ex) {
                    log.warn("Could not initialize DuckDB spill dir {}: {}", spill, ex.getMessage());
                }
            }
            configureExtensionsOffline(stmt);
        }
        return conn;
    }

    private void configureExtensionsOffline(Statement stmt) throws SQLException {
        if (props.getExtensionDir() != null && !props.getExtensionDir().isBlank()) {
            Path extDir = Path.of(props.getExtensionDir()).toAbsolutePath().normalize();
            if (Files.isDirectory(extDir)) {
                stmt.execute("SET extension_directory = " + DuckDbQueryGuard.sqlQuotePath(extDir));
            }
        }
        // Parquet and JSON are built-in or pre-baked; never perform network INSTALL at query time.
        stmt.execute("SET autoinstall_known_extensions = false");
        stmt.execute("SET autoload_known_extensions = false");
        tryLoadExtension(stmt, "parquet");
        tryLoadExtension(stmt, "json");
    }

    private void tryLoadExtension(Statement stmt, String name) {
        try {
            stmt.execute("LOAD " + name);
        } catch (SQLException ex) {
            log.debug("DuckDB extension {} already statically linked or unavailable: {}", name, ex.getMessage());
        }
    }

    private static List<Map<String, Object>> readResultSet(ResultSet rs, int cap) throws SQLException {
        ResultSetMetaData meta = rs.getMetaData();
        int cols = meta.getColumnCount();
        List<Map<String, Object>> rows = new ArrayList<>();
        while (rs.next() && rows.size() < cap) {
            Map<String, Object> row = new LinkedHashMap<>(cols);
            for (int i = 1; i <= cols; i++) {
                row.put(meta.getColumnLabel(i), rs.getObject(i));
            }
            rows.add(row);
        }
        return rows;
    }

    @PreDestroy
    public void shutdown() {
        DuckDBConnection root = rootReadConnection;
        if (root != null) {
            try {
                root.close();
            } catch (SQLException ignored) {
                // Best-effort shutdown.
            }
        }
    }
}

package com.gyanwire.analytics.pipeline;

import com.gyanwire.analytics.duckdb.DuckDbEngine;
import com.gyanwire.analytics.duckdb.DuckDbQueryGuard;
import com.gyanwire.analytics.duckdb.LakeCatalogRepository;
import com.gyanwire.analytics.duckdb.LakeStorage;
import org.springframework.stereotype.Service;

import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;

/**
 * UC4: Zero-copy CSV/JSON -> ZSTD Parquet ingestion pipeline with DuckDB `store_rejects=true`
 * quarantine, `data_quality_issues` logging, and unexplained `>35%` raw-close jump detection.
 */
@Service
public class ParquetPipelineService {

    public record IngestResult(
            String datasetKey,
            long version,
            String parquetUri,
            long rowsOut,
            long rowsRejected,
            long unexplainedJumpsFlagged) {}

    private final DuckDbEngine duckDb;
    private final LakeStorage storage;
    private final LakeCatalogRepository catalog;

    public ParquetPipelineService(
            DuckDbEngine duckDb,
            LakeStorage storage,
            LakeCatalogRepository catalog) {
        this.duckDb = duckDb;
        this.storage = storage;
        this.catalog = catalog;
    }

    public IngestResult ingestCsvToParquet(Path csvPath, String datasetKey, String layer, String orderByColumn) {
        return ingestCsvToParquet(csvPath, datasetKey, layer, orderByColumn, null);
    }

    /**
     * Ingests a raw CSV file using DuckDB `read_csv(..., store_rejects=true)` so malformed rows
     * are quarantined rather than crashing the batch, then publishes an immutable ZSTD Parquet object.
     */
    public IngestResult ingestCsvToParquet(
            Path csvPath,
            String datasetKey,
            String layer,
            String orderByColumn,
            java.util.Map<String, String> columnTypes) {
        String cleanKey = datasetKey.trim().toLowerCase().replaceAll("[^a-z0-9_]", "_");
        UUID runId = catalog.startIngestionRun("csv_to_parquet", cleanKey, sha256File(csvPath));
        try {
            Path staged = Files.createTempFile("stage-" + cleanKey + "-", ".parquet");
            try {
                String orderClause = (orderByColumn != null && orderByColumn.matches("^[a-zA-Z_][a-zA-Z0-9_]*$"))
                        ? " ORDER BY " + orderByColumn
                        : "";
                String typesClause = buildTypesClause(columnTypes);
                long[] counts = duckDb.executeJobSql(conn -> {
                    long rowsOut = 0L;
                    long rowsRejected = 0L;
                    try (Statement st = conn.createStatement()) {
                        st.execute("CREATE TEMP TABLE raw_stage AS SELECT * FROM read_csv("
                                + DuckDbQueryGuard.sqlQuotePath(csvPath)
                                + ", auto_detect=true, ignore_errors=true, store_rejects=true"
                                + typesClause + ")");
                        try (ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM raw_stage")) {
                            if (rs.next()) rowsOut = rs.getLong(1);
                        }
                        try (ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM reject_errors")) {
                            if (rs.next()) rowsRejected = rs.getLong(1);
                        } catch (Exception ignored) {
                            rowsRejected = 0L;
                        }
                        st.execute("COPY (SELECT * FROM raw_stage" + orderClause + ") TO "
                                + DuckDbQueryGuard.sqlQuotePath(staged)
                                + " (FORMAT PARQUET, COMPRESSION ZSTD, ROW_GROUP_SIZE 100000)");
                    }
                    return new long[]{rowsOut, rowsRejected};
                });

                long nextVer = catalog.findActiveDataset(cleanKey).map(d -> d.activeVersion() + 1).orElse(1L);
                String relPath = layer + "/" + cleanKey + "/v" + nextVer + "/" + cleanKey + ".parquet";
                String uri = storage.publishImmutable(staged, relPath);
                long bytes = Files.size(staged);
                String sha = sha256File(staged);

                if (counts[1] > 0) {
                    catalog.recordDataQualityIssue(cleanKey, "CSV_REJECTED_ROWS", "WARN", null, LocalDate.now(),
                            "{\"rejectedRows\":" + counts[1] + ",\"source\":\"" + csvPath.getFileName() + "\"}");
                }

                catalog.upsertDatasetVersion(cleanKey, layer, nextVer, relPath, counts[0], bytes, sha, "v1");
                catalog.finishIngestionRun(runId, "SUCCEEDED", counts[0] + counts[1], counts[0], counts[1], null);
                return new IngestResult(cleanKey, nextVer, uri, counts[0], counts[1], 0L);
            } finally {
                Files.deleteIfExists(staged);
            }
        } catch (Exception ex) {
            catalog.finishIngestionRun(runId, "FAILED", 0, 0, 0, ex.getMessage());
            throw new IllegalStateException("CSV->Parquet ingestion failed for " + cleanKey + ": " + ex.getMessage(), ex);
        }
    }

    /**
     * Ingests a JSON / NDJSON file via DuckDB `read_json_auto` into an immutable ZSTD Parquet dataset.
     */
    public IngestResult ingestJsonToParquet(Path jsonPath, String datasetKey, String layer) {
        String cleanKey = datasetKey.trim().toLowerCase().replaceAll("[^a-z0-9_]", "_");
        UUID runId = catalog.startIngestionRun("json_to_parquet", cleanKey, sha256File(jsonPath));
        try {
            Path staged = Files.createTempFile("stage-" + cleanKey + "-", ".parquet");
            try {
                long rowsOut = duckDb.executeJobSql(conn -> {
                    long c = 0L;
                    try (Statement st = conn.createStatement()) {
                        st.execute("CREATE TEMP TABLE raw_json AS SELECT * FROM read_json_auto("
                                + DuckDbQueryGuard.sqlQuotePath(jsonPath) + ")");
                        try (ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM raw_json")) {
                            if (rs.next()) c = rs.getLong(1);
                        }
                        st.execute("COPY (SELECT * FROM raw_json) TO "
                                + DuckDbQueryGuard.sqlQuotePath(staged)
                                + " (FORMAT PARQUET, COMPRESSION ZSTD, ROW_GROUP_SIZE 100000)");
                    }
                    return c;
                });

                long nextVer = catalog.findActiveDataset(cleanKey).map(d -> d.activeVersion() + 1).orElse(1L);
                String relPath = layer + "/" + cleanKey + "/v" + nextVer + "/" + cleanKey + ".parquet";
                String uri = storage.publishImmutable(staged, relPath);
                catalog.upsertDatasetVersion(cleanKey, layer, nextVer, relPath, rowsOut, Files.size(staged), sha256File(staged), "v1");
                catalog.finishIngestionRun(runId, "SUCCEEDED", rowsOut, rowsOut, 0, null);
                return new IngestResult(cleanKey, nextVer, uri, rowsOut, 0, 0);
            } finally {
                Files.deleteIfExists(staged);
            }
        } catch (Exception ex) {
            catalog.finishIngestionRun(runId, "FAILED", 0, 0, 0, ex.getMessage());
            throw new IllegalStateException("JSON->Parquet ingestion failed for " + cleanKey + ": " + ex.getMessage(), ex);
        }
    }

    /**
     * Scans a dual-adjusted price Parquet dataset for unexplained single-day `|raw_close jump| > 35%`
     * without a corresponding `split_factor` change and logs them to `data_quality_issues`.
     */
    public List<String> detectUnexplainedPriceJumps(Path pricesParquetPath, String datasetKey) {
        List<String> flagged = new ArrayList<>();
        var rows = duckDb.queryRows("""
                WITH lagged AS (
                    SELECT symbol,
                           trade_date,
                           raw_close,
                           LAG(raw_close) OVER (PARTITION BY symbol ORDER BY trade_date) AS prev_raw_close,
                           split_adj_close,
                           LAG(split_adj_close) OVER (PARTITION BY symbol ORDER BY trade_date) AS prev_adj_close
                    FROM read_parquet(?)
                )
                SELECT symbol, trade_date, raw_close, prev_raw_close,
                       ABS(raw_close / NULLIF(prev_raw_close, 0) - 1.0) AS raw_jump,
                       ABS(split_adj_close / NULLIF(prev_adj_close, 0) - 1.0) AS adj_jump
                FROM lagged
                WHERE prev_raw_close > 0
                  AND ABS(raw_close / prev_raw_close - 1.0) > 0.35
                  AND ABS(split_adj_close / NULLIF(prev_adj_close, 0) - 1.0) > 0.35
                ORDER BY trade_date DESC
                """, List.of(pricesParquetPath.toAbsolutePath().toString()), 250);

        for (var r : rows) {
            String sym = String.valueOf(r.get("symbol"));
            LocalDate dt = r.get("trade_date") instanceof java.sql.Date d ? d.toLocalDate()
                    : LocalDate.parse(String.valueOf(r.get("trade_date")));
            double rawJump = r.get("raw_jump") instanceof Number n ? n.doubleValue() : 0.0;
            flagged.add(sym + "@" + dt);
            catalog.recordDataQualityIssue(datasetKey, "UNEXPLAINED_JUMP_GT_35PCT", "HIGH", sym, dt,
                    "{\"rawJumpPct\":" + Math.round(rawJump * 10000.0) / 100.0 + "}");
        }
        return flagged;
    }

    private static String buildTypesClause(java.util.Map<String, String> columnTypes) {
        if (columnTypes == null || columnTypes.isEmpty()) return "";
        StringBuilder sb = new StringBuilder(", types={");
        boolean first = true;
        for (var e : columnTypes.entrySet()) {
            String k = e.getKey().replaceAll("[^a-zA-Z0-9_]", "");
            String v = e.getValue().replaceAll("[^A-Z0-9_]", "");
            if (k.isEmpty() || v.isEmpty()) continue;
            if (!first) sb.append(", ");
            sb.append("'").append(k).append("': '").append(v).append("'");
            first = false;
        }
        sb.append('}');
        return first ? "" : sb.toString();
    }

    private static String sha256File(Path path) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(Files.readAllBytes(path)));
        } catch (Exception ex) {
            return "";
        }
    }
}

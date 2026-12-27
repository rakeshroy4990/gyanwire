package com.gyanwire.analytics.duckdb;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Postgres metadata catalog for the DuckDB lakehouse (`V60__duckdb_analytics_catalog.sql`).
 * Thin `api` instances resolve exact active Parquet paths from `lake_datasets` (zero wildcard FUSE listing)
 * and coordinate singleton jobs via Postgres advisory locks (`pg_try_advisory_lock`).
 */
@Repository
public class LakeCatalogRepository {
    public static final String UNKNOWN_ORIGIN = "UNKNOWN";
    public static final String DEMO_ORIGIN = "DEMO";
    public static final String VERIFIED_MARKET_ORIGIN = "VERIFIED_MARKET";

    public record ActiveDataset(
            String datasetKey,
            String layer,
            long activeVersion,
            String activeUri,
            long rowCount,
            String sha256,
            String origin,
            String provider,
            Instant effectiveAt) {
        public ActiveDataset(String datasetKey, String layer, long activeVersion, String activeUri,
                            long rowCount, String sha256) {
            this(datasetKey, layer, activeVersion, activeUri, rowCount, sha256, UNKNOWN_ORIGIN, "", null);
        }

        public boolean isVerifiedMarketData() {
            return VERIFIED_MARKET_ORIGIN.equals(origin)
                    && provider != null && !provider.isBlank() && effectiveAt != null;
        }

        public Map<String, Object> provenance() {
            return Map.of("origin", origin == null ? UNKNOWN_ORIGIN : origin,
                    "datasetRevision", activeVersion,
                    "provider", provider == null ? "" : provider,
                    "effectiveAt", effectiveAt == null ? "" : effectiveAt.toString());
        }
    }

    private final JdbcTemplate jdbc;

    public LakeCatalogRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public boolean tryAdvisoryLock(String lockKey) {
        Boolean acquired = jdbc.queryForObject(
                "SELECT pg_try_advisory_lock(hashtext(?))",
                Boolean.class,
                lockKey);
        return Boolean.TRUE.equals(acquired);
    }

    public void releaseAdvisoryLock(String lockKey) {
        jdbc.queryForObject("SELECT pg_advisory_unlock(hashtext(?))", Boolean.class, lockKey);
    }

    public void upsertDatasetVersion(
            String datasetKey,
            String layer,
            long version,
            String uri,
            long rowCount,
            long bytesSize,
            String sha256,
            String schemaVersion) {
        upsertDatasetVersion(datasetKey, layer, version, uri, rowCount, bytesSize, sha256, schemaVersion,
                UNKNOWN_ORIGIN, "", null);
    }

    public void upsertDatasetVersion(
            String datasetKey, String layer, long version, String uri, long rowCount, long bytesSize,
            String sha256, String schemaVersion, String origin, String provider, Instant effectiveAt) {
        jdbc.update("""
                INSERT INTO lake_datasets (dataset_key, layer, active_version, active_uri, row_count, bytes_size,
                                           sha256, schema_version, data_origin, provider, effective_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, now())
                ON CONFLICT (dataset_key) DO UPDATE SET
                    layer = EXCLUDED.layer,
                    active_version = EXCLUDED.active_version,
                    active_uri = EXCLUDED.active_uri,
                    row_count = EXCLUDED.row_count,
                    bytes_size = EXCLUDED.bytes_size,
                    sha256 = EXCLUDED.sha256,
                    schema_version = EXCLUDED.schema_version,
                    data_origin = EXCLUDED.data_origin,
                    provider = EXCLUDED.provider,
                    effective_at = EXCLUDED.effective_at,
                    updated_at = now()
                WHERE lake_datasets.data_origin <> 'VERIFIED_MARKET' OR EXCLUDED.data_origin = 'VERIFIED_MARKET'
                """,
                datasetKey, layer, version, uri, rowCount, bytesSize, sha256, schemaVersion, origin, provider,
                effectiveAt == null ? null : Timestamp.from(effectiveAt));
    }

    public Optional<ActiveDataset> findVerifiedDataset(String datasetKey) {
        return findActiveDataset(datasetKey).filter(ActiveDataset::isVerifiedMarketData);
    }

    private static ActiveDataset readDataset(ResultSet row, int rowNumber) throws SQLException {
        Timestamp effectiveAt = row.getTimestamp("effective_at");
        return new ActiveDataset(row.getString("dataset_key"), row.getString("layer"),
                row.getLong("active_version"), row.getString("active_uri"), row.getLong("row_count"),
                row.getString("sha256"), row.getString("data_origin"), row.getString("provider"),
                effectiveAt == null ? null : effectiveAt.toInstant());
    }

    public Optional<ActiveDataset> findActiveDataset(String datasetKey) {
        List<ActiveDataset> rows = jdbc.query("""
                SELECT dataset_key, layer, active_version, active_uri, row_count, sha256, data_origin, provider, effective_at
                FROM lake_datasets
                WHERE dataset_key = ?
                """,
                LakeCatalogRepository::readDataset,
                datasetKey);
        return rows.stream().findFirst();
    }

    public List<ActiveDataset> listActiveDatasets() {
        return jdbc.query("""
                SELECT dataset_key, layer, active_version, active_uri, row_count, sha256, data_origin, provider, effective_at
                FROM lake_datasets
                ORDER BY dataset_key
                """,
                LakeCatalogRepository::readDataset);
    }

    public UUID startIngestionRun(String jobName, String datasetKey, String sourceHash) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO lake_ingestion_runs (id, job_name, dataset_key, status, source_hash, started_at)
                VALUES (?, ?, ?, 'RUNNING', ?, now())
                """,
                id, jobName, datasetKey, sourceHash);
        return id;
    }

    public void finishIngestionRun(UUID runId, String status, long rowsIn, long rowsOut, long rowsRejected, String errorMessage) {
        jdbc.update("""
                UPDATE lake_ingestion_runs
                SET status = ?, rows_in = ?, rows_out = ?, rows_rejected = ?, error_message = ?, finished_at = now()
                WHERE id = ?
                """,
                status, rowsIn, rowsOut, rowsRejected, errorMessage, runId);
    }

    public void recordDataQualityIssue(
            String datasetKey,
            String issueType,
            String severity,
            String symbol,
            LocalDate eventDate,
            String detailsJson) {
        jdbc.update("""
                INSERT INTO data_quality_issues (dataset_key, issue_type, severity, symbol, event_date, details_json)
                VALUES (?, ?, ?, ?, ?, CAST(? AS jsonb))
                """,
                datasetKey, issueType, severity, symbol, eventDate,
                detailsJson == null ? "{}" : detailsJson);
    }

    public List<Map<String, Object>> listOpenDataQualityIssues(int limit) {
        return jdbc.queryForList("""
                SELECT id, dataset_key, issue_type, severity, symbol, event_date, details_json, status, created_at
                FROM data_quality_issues
                WHERE status = 'OPEN'
                ORDER BY created_at DESC
                LIMIT ?
                """, Math.max(1, Math.min(limit, 500)));
    }

    public List<Map<String, Object>> listFeatureCatalog() {
        return jdbc.queryForList("""
                SELECT feature_id, pillar, description, update_cadence, core_tier,
                       standardization_scope, sector_applicability, active
                FROM feature_catalog
                WHERE active = true
                ORDER BY pillar, feature_id
                """);
    }

    public Instant nowUtc() {
        return Instant.now();
    }
}

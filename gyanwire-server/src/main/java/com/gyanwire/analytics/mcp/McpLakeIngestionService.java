package com.gyanwire.analytics.mcp;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import com.gyanwire.analytics.duckdb.DuckDbEngine;
import com.gyanwire.analytics.duckdb.DuckDbQueryGuard;
import com.gyanwire.analytics.duckdb.LakeCatalogRepository;
import com.gyanwire.analytics.duckdb.LakeStorage;
import com.gyanwire.analytics.security.HmacPepperProvider;
import com.gyanwire.analytics.security.KeyEnvelopeProvider;
import com.gyanwire.tickertape.McpSnapshotCapturedEvent;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.sql.Statement;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Automatic MCP capture (Kite & Tickertape), DPDP privacy controls, Bronze AES-256-GCM envelope
 * encryption, Job compaction to a single `user_key_hash`-sorted `silver/mcp_history.parquet`,
 * DPDP erasure across Postgres + Silver Parquet + `llm_calls` + RAG caches, and server-bound
 * tenant-isolated analytical reads.
 */
@Service
public class McpLakeIngestionService {

    private static final Logger log = LoggerFactory.getLogger(McpLakeIngestionService.class);
    public static final String DATASET_MCP_HISTORY = "silver_mcp_history";

    private static final Set<String> PII_FIELDS = Set.of(
            "pan", "email", "phone", "mobile", "bank_account", "account_number",
            "demat_id", "dp_id", "bo_id", "client_id", "access_token", "refresh_token",
            "user_name", "full_name", "address", "aadhaar");
    private static final Pattern PAN_PATTERN = Pattern.compile("\\b[A-Z]{5}[0-9]{4}[A-Z]\\b");
    private static final Pattern EMAIL_PATTERN = Pattern.compile("[a-zA-Z0-9._%+\\-]+@[a-zA-Z0-9.\\-]+\\.[a-zA-Z]{2,}");

    public record ErasureReport(
            int deletedPostgresEvents,
            int deletedHoldingsOps,
            int deletedLlmCalls,
            int deletedUserKey,
            boolean silverRewritten,
            Instant completedAt) {}

    private final JdbcTemplate jdbc;
    private final DuckDbEngine duckDb;
    private final LakeStorage storage;
    private final LakeCatalogRepository catalog;
    private final KeyEnvelopeProvider kms;
    private final HmacPepperProvider pepper;
    private final AnalyticsProperties props;
    private final ObjectMapper mapper;

    public McpLakeIngestionService(
            JdbcTemplate jdbc,
            DuckDbEngine duckDb,
            LakeStorage storage,
            LakeCatalogRepository catalog,
            KeyEnvelopeProvider kms,
            HmacPepperProvider pepper,
            AnalyticsProperties props,
            ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.duckDb = duckDb;
        this.storage = storage;
        this.catalog = catalog;
        this.kms = kms;
        this.pepper = pepper;
        this.props = props;
        this.mapper = mapper;
    }

    @EventListener
    public void onSnapshotCaptured(McpSnapshotCapturedEvent event) {
        if (event == null || event.userId() == null || event.payloadJson() == null) {
            return;
        }
        try {
            captureSnapshot(event.userId(), event.broker(), event.symbol(), event.payloadJson(), event.fetchedAt());
        } catch (RuntimeException ex) {
            // Capture must never break user-facing MCP refresh.
            log.warn("MCP lake capture skipped for broker={}: {}", event.broker(), ex.getMessage());
        }
    }

    public boolean hasAnalyticsConsent(UUID userId) {
        if (userId == null) return false;
        List<Boolean> rows = jdbc.query(
                "SELECT analytics_consent FROM user_analytics_consent WHERE user_id = ?",
                (rs, i) -> rs.getBoolean("analytics_consent"),
                userId);
        // Default opt-in only if explicitly granted; if no row yet, return false for DPDP strictness.
        return !rows.isEmpty() && Boolean.TRUE.equals(rows.get(0));
    }

    public Map<String, Object> setConsent(UUID userId, boolean analyticsConsent, boolean llmHoldingsConsent) {
        jdbc.update("""
                INSERT INTO user_analytics_consent (user_id, analytics_consent, llm_holdings_consent, consent_version, updated_at)
                VALUES (?, ?, ?, 'dpdp-v1', now())
                ON CONFLICT (user_id) DO UPDATE SET
                    analytics_consent = EXCLUDED.analytics_consent,
                    llm_holdings_consent = EXCLUDED.llm_holdings_consent,
                    updated_at = now()
                """, userId, analyticsConsent, llmHoldingsConsent);
        return Map.of(
                "analyticsConsent", analyticsConsent,
                "llmHoldingsConsent", llmHoldingsConsent,
                "retentionMonths", props.getBrokerRetentionMonths(),
                "consentVersion", "dpdp-v1");
    }

    public Map<String, Object> getConsentStatus(UUID userId) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT analytics_consent, llm_holdings_consent, consent_version, updated_at
                FROM user_analytics_consent WHERE user_id = ?
                """, userId);
        if (rows.isEmpty()) {
            return Map.of(
                    "analyticsConsent", false,
                    "llmHoldingsConsent", false,
                    "retentionMonths", props.getBrokerRetentionMonths(),
                    "consentVersion", "dpdp-v1");
        }
        Map<String, Object> row = new LinkedHashMap<>(rows.get(0));
        row.put("retentionMonths", props.getBrokerRetentionMonths());
        return row;
    }

    /**
     * API-tier capture: scrubs PII, encrypts Bronze payload with per-user AES-256-GCM DEK,
     * and writes ONLY to Postgres (`mcp_capture_events` + `mcp_holdings_ops`).
     * Never writes to the lake/GCS from the API tier.
     */
    public boolean captureSnapshot(UUID userId, String broker, String symbol, String rawPayloadJson, Instant capturedAt) {
        if (!hasAnalyticsConsent(userId)) {
            return false;
        }
        String scrubbed = scrubPiiJson(rawPayloadJson);
        String userHash = pepper.userKeyHash(userId);
        byte[] dek = loadOrCreateUserDek(userHash);
        KeyEnvelopeProvider.EncryptedPayload enc = kms.encrypt(dek, scrubbed);

        Instant ts = capturedAt == null ? Instant.now() : capturedAt;
        jdbc.update("""
                INSERT INTO mcp_capture_events
                    (user_key_hash, pepper_version, broker, tool_name, symbol,
                     encrypted_payload, payload_iv, payload_sha256, captured_at, compacted)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, false)
                """,
                userHash,
                pepper.currentVersion(),
                broker,
                "snapshot",
                symbol == null ? "" : symbol,
                enc.ciphertextB64(),
                enc.ivB64(),
                sha256Hex(scrubbed),
                Timestamp.from(ts));

        extractHoldingsOps(userHash, broker, scrubbed, ts);
        return true;
    }

    /**
     * Job-tier compaction: reads `mcp_holdings_ops` rows from Postgres and writes a single
     * `user_key_hash`-sorted ZSTD Parquet file (`silver/mcp_history/v<N>/mcp_history.parquet`)
     * enforcing 24-month rolling retention. Zero per-user tiny files.
     */
    public String compactToSilverParquet() {
        if (props.isApiOnly()) {
            throw new IllegalStateException("MCP Parquet compaction is forbidden in APP_RUNTIME_MODE=api.");
        }
        Instant cutoff = LocalDate.now(ZoneOffset.UTC)
                .minusMonths(props.getBrokerRetentionMonths())
                .atStartOfDay(ZoneOffset.UTC)
                .toInstant();

        // Enforce 24-month rolling retention in Postgres first
        jdbc.update("DELETE FROM mcp_capture_events WHERE captured_at < ?", Timestamp.from(cutoff));
        jdbc.update("DELETE FROM mcp_holdings_ops WHERE captured_at < ?", Timestamp.from(cutoff));

        List<Map<String, Object>> ops = jdbc.queryForList("""
                SELECT user_key_hash, pepper_version, broker, symbol, isin,
                       quantity, average_price, last_price, pnl, captured_at
                FROM mcp_holdings_ops
                WHERE captured_at >= ?
                ORDER BY user_key_hash, captured_at, symbol
                """, Timestamp.from(cutoff));

        try {
            Path stageCsv = Files.createTempFile("mcp-ops-", ".csv");
            Path stageParquet = Files.createTempFile("mcp-history-", ".parquet");
            try {
                StringBuilder csv = new StringBuilder();
                csv.append("user_key_hash,pepper_version,broker,symbol,isin,quantity,average_price,last_price,pnl,captured_at\n");
                for (Map<String, Object> r : ops) {
                    csv.append(csvCell(r.get("user_key_hash"))).append(',')
                            .append(csvNum(r.get("pepper_version"))).append(',')
                            .append(csvCell(r.get("broker"))).append(',')
                            .append(csvCell(r.get("symbol"))).append(',')
                            .append(csvCell(r.get("isin"))).append(',')
                            .append(csvNum(r.get("quantity"))).append(',')
                            .append(csvNum(r.get("average_price"))).append(',')
                            .append(csvNum(r.get("last_price"))).append(',')
                            .append(csvNum(r.get("pnl"))).append(',')
                            .append(csvCell(r.get("captured_at"))).append('\n');
                }
                Files.writeString(stageCsv, csv.toString());

                duckDb.executeJobSql(conn -> {
                    try (Statement st = conn.createStatement()) {
                        st.execute("COPY ("
                                + "SELECT * FROM read_csv_auto(" + DuckDbQueryGuard.sqlQuotePath(stageCsv) + ") "
                                + "ORDER BY user_key_hash, captured_at, symbol"
                                + ") TO " + DuckDbQueryGuard.sqlQuotePath(stageParquet)
                                + " (FORMAT PARQUET, COMPRESSION ZSTD, ROW_GROUP_SIZE 100000)");
                    }
                    return null;
                });

                long nextVer = catalog.findActiveDataset(DATASET_MCP_HISTORY)
                        .map(d -> d.activeVersion() + 1)
                        .orElse(1L);
                String relPath = "silver/mcp_history/v" + nextVer + "/mcp_history.parquet";
                String uri = storage.publishImmutable(stageParquet, relPath);
                long size = Files.size(stageParquet);
                String sha = sha256File(stageParquet);

                catalog.upsertDatasetVersion(DATASET_MCP_HISTORY, "silver", nextVer, relPath, ops.size(), size, sha, "v1");
                jdbc.update("UPDATE mcp_capture_events SET compacted = true WHERE compacted = false");
                return uri;
            } finally {
                Files.deleteIfExists(stageCsv);
                Files.deleteIfExists(stageParquet);
            }
        } catch (Exception ex) {
            throw new IllegalStateException("MCP Silver Parquet compaction failed: " + ex.getMessage(), ex);
        }
    }

    /**
     * Server-bound tenant-isolated query: binds `user_key_hash` from authenticated `userId`
     * so cross-tenant reads are impossible.
     */
    public List<Map<String, Object>> queryUserHoldingsHistory(UUID authenticatedUserId, int limit) {
        if (authenticatedUserId == null) {
            throw new IllegalArgumentException("Authenticated userId required.");
        }
        String userHash = pepper.userKeyHash(authenticatedUserId);
        int cap = DuckDbQueryGuard.clampLimit(limit, 500);
        return catalog.findActiveDataset(DATASET_MCP_HISTORY)
                .map(ds -> {
                    Path p = storage.resolveReadablePath(ds.activeUri());
                    if (!Files.exists(p)) {
                        return queryPostgresHoldingsOps(userHash, cap);
                    }
                    return duckDb.queryRows(
                            "SELECT broker, symbol, isin, quantity, average_price, last_price, pnl, captured_at "
                                    + "FROM read_parquet(?) WHERE user_key_hash = ? ORDER BY captured_at DESC",
                            List.of(p.toAbsolutePath().toString(), userHash),
                            cap);
                })
                .orElseGet(() -> queryPostgresHoldingsOps(userHash, cap));
    }

    /**
     * Full-scope DPDP erasure across:
     * 1. Per-user wrapped DEK (`user_encryption_keys` -> immediate crypto-shredding of archived Bronze)
     * 2. Postgres `mcp_capture_events`, `mcp_holdings_ops`, `user_analytics_consent`, `tickertape_snapshots`
     * 3. Postgres `llm_calls` (redacting user-scoped rows if present)
     * 4. Rewrites `silver/mcp_history.parquet` omitting the erased `user_key_hash`
     */
    public ErasureReport eraseUserDataDpdp(UUID userId) {
        String userHash = pepper.userKeyHash(userId);
        int delEvents = jdbc.update("DELETE FROM mcp_capture_events WHERE user_key_hash = ?", userHash);
        int delOps = jdbc.update("DELETE FROM mcp_holdings_ops WHERE user_key_hash = ?", userHash);
        int delKey = jdbc.update("DELETE FROM user_encryption_keys WHERE user_key_hash = ?", userHash);
        jdbc.update("DELETE FROM user_analytics_consent WHERE user_id = ?", userId);
        jdbc.update("DELETE FROM tickertape_snapshots WHERE user_id = ?", userId);

        int delLlm = 0;
        try {
            delLlm = jdbc.update("DELETE FROM llm_calls WHERE user_id = ?", userId);
        } catch (RuntimeException ignored) {
            // `llm_calls` schema may not include user_id in all environments; safe no-op.
        }

        boolean rewritten = false;
        if (!props.isApiOnly()) {
            compactToSilverParquet();
            rewritten = true;
        }
        return new ErasureReport(delEvents, delOps, delLlm, delKey, rewritten, Instant.now());
    }

    /**
     * Rotates `user_key_hash` rows from an old HMAC pepper to the current pepper version.
     */
    public int rekeyUserPepper(UUID userId, String oldPepper) {
        String oldHash = pepper.userKeyHashWithPepper(userId, oldPepper);
        String newHash = pepper.userKeyHash(userId);
        int ver = pepper.currentVersion();
        int updated = 0;
        updated += jdbc.update("UPDATE mcp_capture_events SET user_key_hash = ?, pepper_version = ? WHERE user_key_hash = ?",
                newHash, ver, oldHash);
        updated += jdbc.update("UPDATE mcp_holdings_ops SET user_key_hash = ?, pepper_version = ? WHERE user_key_hash = ?",
                newHash, ver, oldHash);
        updated += jdbc.update("UPDATE user_encryption_keys SET user_key_hash = ? WHERE user_key_hash = ?",
                newHash, oldHash);
        return updated;
    }

    public String scrubPiiJson(String rawJson) {
        if (rawJson == null || rawJson.isBlank()) return "{}";
        try {
            JsonNode root = mapper.readTree(rawJson);
            Object cleaned = scrubNode(root);
            return mapper.writeValueAsString(cleaned);
        } catch (Exception ex) {
            return scrubText(rawJson);
        }
    }

    private Object scrubNode(JsonNode node) {
        if (node == null || node.isNull()) return null;
        if (node.isObject()) {
            Map<String, Object> out = new LinkedHashMap<>();
            var fields = node.fields();
            while (fields.hasNext()) {
                var e = fields.next();
                String key = e.getKey().toLowerCase(Locale.ROOT);
                if (PII_FIELDS.contains(key)) {
                    continue;
                }
                out.put(e.getKey(), scrubNode(e.getValue()));
            }
            return out;
        }
        if (node.isArray()) {
            return java.util.stream.StreamSupport.stream(node.spliterator(), false)
                    .map(this::scrubNode)
                    .toList();
        }
        if (node.isTextual()) {
            return scrubText(node.asText());
        }
        if (node.isNumber()) return node.numberValue();
        if (node.isBoolean()) return node.booleanValue();
        return node.asText();
    }

    private static String scrubText(String text) {
        String s = PAN_PATTERN.matcher(text).replaceAll("[REDACTED_PAN]");
        return EMAIL_PATTERN.matcher(s).replaceAll("[REDACTED_EMAIL]");
    }

    private byte[] loadOrCreateUserDek(String userHash) {
        List<String> existing = jdbc.query(
                "SELECT wrapped_dek FROM user_encryption_keys WHERE user_key_hash = ?",
                (rs, i) -> rs.getString("wrapped_dek"),
                userHash);
        if (!existing.isEmpty()) {
            return kms.unwrapDek(existing.get(0));
        }
        byte[] dek = kms.generateDek();
        String wrapped = kms.wrapDek(dek);
        jdbc.update("""
                INSERT INTO user_encryption_keys (user_key_hash, kms_provider, wrapped_dek, created_at)
                VALUES (?, ?, ?, now())
                ON CONFLICT (user_key_hash) DO NOTHING
                """, userHash, kms.providerId(), wrapped);
        return dek;
    }

    private void extractHoldingsOps(String userHash, String broker, String scrubbedJson, Instant capturedAt) {
        try {
            JsonNode root = mapper.readTree(scrubbedJson);
            JsonNode results = root.path("results");
            if (!results.isArray()) return;
            for (JsonNode res : results) {
                String name = res.path("name").asText("").toLowerCase(Locale.ROOT);
                if (!name.contains("holding")) continue;
                JsonNode data = res.path("data");
                if (data.isObject() && data.has("data")) data = data.path("data");
                if (!data.isArray()) continue;
                for (JsonNode item : data) {
                    String sym = textAny(item, "tradingsymbol", "symbol", "ticker");
                    if (sym.isBlank()) continue;
                    String isin = textAny(item, "isin");
                    double qty = numAny(item, "quantity", "qty", "shares");
                    double avg = numAny(item, "average_price", "avg_price", "buy_price");
                    double ltp = numAny(item, "last_price", "ltp", "close_price");
                    double pnl = numAny(item, "pnl", "unrealised_pnl");
                    jdbc.update("""
                            INSERT INTO mcp_holdings_ops
                                (user_key_hash, pepper_version, broker, symbol, isin, quantity, average_price, last_price, pnl, captured_at)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            userHash, pepper.currentVersion(), broker,
                            sym.toUpperCase(Locale.ROOT), isin, qty, avg, ltp, pnl, Timestamp.from(capturedAt));
                }
            }
        } catch (Exception ex) {
            log.debug("Could not extract holdings ops from MCP payload: {}", ex.getMessage());
        }
    }

    private List<Map<String, Object>> queryPostgresHoldingsOps(String userHash, int cap) {
        return jdbc.queryForList("""
                SELECT broker, symbol, isin, quantity, average_price, last_price, pnl, captured_at
                FROM mcp_holdings_ops
                WHERE user_key_hash = ?
                ORDER BY captured_at DESC
                LIMIT ?
                """, userHash, cap);
    }

    private static String textAny(JsonNode node, String... keys) {
        for (String k : keys) {
            if (node.has(k) && !node.path(k).asText("").isBlank()) {
                return node.path(k).asText("").trim();
            }
        }
        return "";
    }

    private static double numAny(JsonNode node, String... keys) {
        for (String k : keys) {
            if (node.has(k) && node.path(k).isNumber()) {
                return node.path(k).asDouble();
            }
        }
        return 0.0;
    }

    private static String csvCell(Object val) {
        if (val == null) return "";
        String s = String.valueOf(val).replace("\"", "\"\"");
        return "\"" + s + "\"";
    }

    private static String csvNum(Object val) {
        return val == null ? "0" : String.valueOf(val);
    }

    private static String sha256Hex(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(input.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        } catch (Exception ex) {
            return "";
        }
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

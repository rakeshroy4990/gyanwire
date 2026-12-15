package com.gyanwire.analytics.ledger;

import com.gyanwire.analytics.duckdb.LakeCatalogRepository;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDate;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;

/**
 * Append-only, Postgres-advisory-lock serialized, ECDSA/KMS-signed SHA-256 hash-chained
 * `signal_ledger` service (`LIVE` vs `BACKTEST_REPLAY`, strictly ZERO Gate-B personalized rows),
 * with daily WORM root anchoring via `LedgerAnchorPublisher`.
 */
@Service
public class SignalLedgerService {

    private static final String LEDGER_LOCK_KEY = "gyanwire:quant:signal_ledger_append";
    public static final String GENESIS_HASH = "0000000000000000000000000000000000000000000000000000000000000000";

    public record LedgerAppendResult(
            long sequenceId,
            String ledgerMode,
            String symbol,
            String prevHash,
            String rowHash,
            String signatureB64,
            String signerKeyId) {}

    public record ChainVerification(boolean valid, long rowsChecked, String latestHash, String detail) {}

    private final JdbcTemplate jdbc;
    private final LakeCatalogRepository catalog;
    private final LedgerSigner signer;
    private final LedgerAnchorPublisher anchorPublisher;

    public SignalLedgerService(
            JdbcTemplate jdbc,
            LakeCatalogRepository catalog,
            LedgerSigner signer,
            LedgerAnchorPublisher anchorPublisher) {
        this.jdbc = jdbc;
        this.catalog = catalog;
        this.signer = signer;
        this.anchorPublisher = anchorPublisher;
    }

    /**
     * Appends an immutable, non-personalized signal row (`LIVE` or `BACKTEST_REPLAY`).
     * Acquires a Postgres advisory lock so parallel writers cannot fork the hash chain.
     */
    public LedgerAppendResult appendSignal(
            String ledgerMode,
            LocalDate signalDate,
            String symbol,
            String regime,
            double compositeScore,
            String hysteresisState,
            double targetWeight,
            String modelVersion) {
        String mode = "BACKTEST_REPLAY".equalsIgnoreCase(ledgerMode) ? "BACKTEST_REPLAY" : "LIVE";
        if (!catalog.tryAdvisoryLock(LEDGER_LOCK_KEY)) {
            throw new IllegalStateException("Could not acquire signal_ledger advisory lock; retry shortly.");
        }
        try {
            List<String> prevRows = jdbc.query(
                    "SELECT row_hash FROM signal_ledger WHERE ledger_mode = ? ORDER BY id DESC LIMIT 1",
                    (rs, i) -> rs.getString("row_hash"),
                    mode);
            String prevHash = prevRows.isEmpty() ? GENESIS_HASH : prevRows.get(0);

            String canonical = canonicalPayload(mode, signalDate, symbol, regime, compositeScore,
                    hysteresisState, targetWeight, modelVersion, prevHash);
            String rowHash = sha256Hex(canonical);
            String sig = signer.signBase64(rowHash.getBytes(StandardCharsets.UTF_8));

            Long id = jdbc.queryForObject("""
                    INSERT INTO signal_ledger
                        (ledger_mode, signal_date, symbol, regime, composite_score,
                         hysteresis_state, target_weight, model_version,
                         prev_hash, row_hash, signature_b64, signer_key_id)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    RETURNING id
                    """,
                    Long.class,
                    mode, signalDate, symbol, regime, compositeScore,
                    hysteresisState, targetWeight, modelVersion,
                    prevHash, rowHash, sig, signer.keyId());

            return new LedgerAppendResult(id == null ? 0L : id, mode, symbol, prevHash, rowHash, sig, signer.keyId());
        } finally {
            catalog.releaseAdvisoryLock(LEDGER_LOCK_KEY);
        }
    }

    public String publishDailyWormAnchor(LocalDate anchorDate, String ledgerMode) {
        String mode = "BACKTEST_REPLAY".equalsIgnoreCase(ledgerMode) ? "BACKTEST_REPLAY" : "LIVE";
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT row_hash, signature_b64 FROM signal_ledger
                WHERE ledger_mode = ? AND signal_date <= ?
                ORDER BY id DESC LIMIT 1
                """, mode, anchorDate);
        Long count = jdbc.queryForObject(
                "SELECT COUNT(*) FROM signal_ledger WHERE ledger_mode = ? AND signal_date <= ?",
                Long.class, mode, anchorDate);
        String rootHash = rows.isEmpty() ? GENESIS_HASH : String.valueOf(rows.get(0).get("row_hash"));
        String sig = rows.isEmpty()
                ? signer.signBase64(GENESIS_HASH.getBytes(StandardCharsets.UTF_8))
                : String.valueOf(rows.get(0).get("signature_b64"));
        return anchorPublisher.publishDailyAnchor(anchorDate, rootHash, sig, count == null ? 0L : count);
    }

    public List<Map<String, Object>> recentSignals(int limit) {
        int cap = Math.max(1, Math.min(limit, 200));
        return jdbc.queryForList("""
                SELECT id, ledger_mode, signal_date, symbol, regime, composite_score,
                       hysteresis_state, target_weight, model_version, prev_hash, row_hash,
                       signer_key_id, created_at
                FROM signal_ledger
                ORDER BY id DESC
                LIMIT ?
                """, cap);
    }

    public ChainVerification verifyChain(List<Map<String, Object>> orderedRows) {
        String expectedPrev = GENESIS_HASH;
        long checked = 0;
        for (Map<String, Object> r : orderedRows) {
            String prev = String.valueOf(r.get("prev_hash"));
            String hash = String.valueOf(r.get("row_hash"));
            String sig = String.valueOf(r.get("signature_b64"));
            if (!expectedPrev.equals(prev)) {
                return new ChainVerification(false, checked, expectedPrev, "Hash chain broken at row " + r.get("id"));
            }
            if (!signer.verifyBase64(hash.getBytes(StandardCharsets.UTF_8), sig)) {
                return new ChainVerification(false, checked, hash, "Signature verification failed at row " + r.get("id"));
            }
            expectedPrev = hash;
            checked++;
        }
        return new ChainVerification(true, checked, expectedPrev, "OK");
    }

    public static String canonicalPayload(
            String mode, LocalDate date, String symbol, String regime,
            double score, String state, double weight, String modelVer, String prevHash) {
        return mode + "|" + date + "|" + symbol + "|" + regime + "|"
                + String.format(java.util.Locale.ROOT, "%.4f", score) + "|" + state + "|"
                + String.format(java.util.Locale.ROOT, "%.6f", weight) + "|" + modelVer + "|" + prevHash;
    }

    public static String sha256Hex(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(input.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception ex) {
            throw new IllegalStateException("SHA-256 failed.", ex);
        }
    }
}

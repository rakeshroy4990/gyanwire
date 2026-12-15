package com.gyanwire.analytics.duckdb;

import com.gyanwire.analytics.ledger.LocalEcdsaLedgerSigner;
import com.gyanwire.analytics.security.HmacPepperProvider;
import com.gyanwire.analytics.security.KeyEnvelopeProvider;
import com.gyanwire.analytics.security.LocalKeyEnvelopeProvider;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Statement;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class DuckDbEngineTest {

    @TempDir
    Path tempDir;

    @Test
    void writesAndReadsParquetWithLockedReadConnection() throws Exception {
        AnalyticsProperties props = new AnalyticsProperties();
        props.setLocalDir(tempDir.resolve("lake").toString());
        props.setSpillDir(tempDir.resolve("spill").toString());
        props.setExtensionDir(tempDir.resolve("ext").toString());
        props.setMemoryLimit("256MB");
        props.setThreads(2);

        DuckDbEngine engine = new DuckDbEngine(props);
        try {
            Path silverDir = tempDir.resolve("lake/silver");
            Files.createDirectories(silverDir);
            Path parquet = silverDir.resolve("test_prices.parquet");
            engine.executeJobSql(conn -> {
                try (Statement st = conn.createStatement()) {
                    st.execute("""
                            COPY (
                                SELECT 'RELIANCE' AS symbol, DATE '2025-01-15' AS trade_date, 2500.5::DOUBLE AS raw_close
                                UNION ALL
                                SELECT 'TCS' AS symbol, DATE '2025-01-15' AS trade_date, 4100.0::DOUBLE AS raw_close
                            ) TO """ + DuckDbQueryGuard.sqlQuotePath(parquet) + " (FORMAT PARQUET, COMPRESSION ZSTD)");
                }
                return null;
            });

            List<Map<String, Object>> rows = engine.queryRows(
                    "SELECT symbol, raw_close FROM read_parquet(?) WHERE raw_close > ? ORDER BY symbol",
                    List.of(parquet.toAbsolutePath().toString(), 2000.0),
                    100);

            assertThat(rows).hasSize(2);
            assertThat(rows.get(0).get("symbol")).isEqualTo("RELIANCE");
            assertThat(rows.get(1).get("symbol")).isEqualTo("TCS");

            // Locked read connection must reject external access / config mutations
            assertThatThrownBy(() -> engine.query(conn -> {
                try (Statement st = conn.createStatement()) {
                    st.execute("SET enable_external_access = true");
                }
                return null;
            })).isInstanceOf(IllegalStateException.class);
        } finally {
            engine.shutdown();
        }
    }

    @Test
    void apiModeForbidsJobWrites() {
        AnalyticsProperties props = new AnalyticsProperties();
        props.setRuntimeMode("api");
        DuckDbEngine engine = new DuckDbEngine(props);
        assertThatThrownBy(() -> engine.executeJobSql(conn -> null))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("APP_RUNTIME_MODE=api");
    }

    @Test
    void queryGuardValidatesIdentifiersSymbolsAndLimits() {
        assertThat(DuckDbQueryGuard.requireSymbol("reliance.ns")).isEqualTo("RELIANCE");
        assertThat(DuckDbQueryGuard.requireIdentifier("revenue_yoy", Set.of("revenue_yoy"))).isEqualTo("revenue_yoy");
        assertThat(DuckDbQueryGuard.clampLimit(99_999, 100)).isEqualTo(DuckDbQueryGuard.MAX_API_ROWS);
        assertThatThrownBy(() -> DuckDbQueryGuard.requireIdentifier("bad; DROP TABLE x", Set.of("revenue_yoy")))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> DuckDbQueryGuard.requireSymbol("BAD;SQL"))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void cryptoPrimitivesWorkForDpdpAndLedger() {
        AnalyticsProperties props = new AnalyticsProperties();
        props.setLocalMasterKey("unit-test-master-key");
        props.setHmacPepper("unit-test-pepper");
        props.setHmacPepperVersion(2);

        LocalKeyEnvelopeProvider kms = new LocalKeyEnvelopeProvider(props);
        byte[] dek = kms.generateDek();
        String wrapped = kms.wrapDek(dek);
        byte[] unwrapped = kms.unwrapDek(wrapped);
        assertThat(unwrapped).isEqualTo(dek);

        KeyEnvelopeProvider.EncryptedPayload enc = kms.encrypt(unwrapped, "{\"symbol\":\"INFY\",\"qty\":10}");
        assertThat(enc.ciphertextB64()).doesNotContain("INFY");
        assertThat(kms.decrypt(unwrapped, enc.ciphertextB64(), enc.ivB64()))
                .isEqualTo("{\"symbol\":\"INFY\",\"qty\":10}");

        HmacPepperProvider pepper = new HmacPepperProvider(props);
        UUID userId = UUID.randomUUID();
        String hash = pepper.userKeyHash(userId);
        assertThat(hash).hasSize(64).doesNotContain(userId.toString());
        assertThat(pepper.currentVersion()).isEqualTo(2);

        LocalEcdsaLedgerSigner signer = new LocalEcdsaLedgerSigner();
        byte[] payload = "signal-row-hash-v1".getBytes(StandardCharsets.UTF_8);
        String sig = signer.signBase64(payload);
        assertThat(signer.verifyBase64(payload, sig)).isTrue();
        assertThat(signer.verifyBase64("tampered".getBytes(StandardCharsets.UTF_8), sig)).isFalse();
    }
}

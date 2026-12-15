package com.gyanwire.analytics.ledger;

import com.gyanwire.analytics.duckdb.LakeStorage;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;

@Component
@ConditionalOnProperty(name = "app.analytics.ledger-anchor-provider", havingValue = "gcs_worm")
public class GcsWormLedgerAnchorPublisher implements LedgerAnchorPublisher {

    private final LakeStorage lakeStorage;

    public GcsWormLedgerAnchorPublisher(LakeStorage lakeStorage) {
        this.lakeStorage = lakeStorage;
    }

    @Override
    public String publishDailyAnchor(LocalDate anchorDate, String rootHash, String signatureB64, long rowCount) {
        String key = "anchors/signal_ledger/date=" + anchorDate + "/anchor.json";
        String body = "{\"anchorDate\":\"" + anchorDate
                + "\",\"rootHash\":\"" + rootHash
                + "\",\"signatureB64\":\"" + signatureB64
                + "\",\"rowCount\":" + rowCount
                + ",\"publishedAt\":\"" + Instant.now() + "\"}\n";
        try {
            Path tmp = Files.createTempFile("ledger-anchor-", ".json");
            try {
                Files.writeString(tmp, body, StandardCharsets.UTF_8);
                return lakeStorage.publishImmutable(tmp, key);
            } finally {
                Files.deleteIfExists(tmp);
            }
        } catch (IOException ex) {
            throw new IllegalStateException("Failed to stage GCS WORM ledger anchor.", ex);
        }
    }
}

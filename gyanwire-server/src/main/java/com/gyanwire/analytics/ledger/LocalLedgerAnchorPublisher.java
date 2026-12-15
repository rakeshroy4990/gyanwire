package com.gyanwire.analytics.ledger;

import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.time.LocalDate;

@Component
@ConditionalOnProperty(name = "app.analytics.ledger-anchor-provider", havingValue = "local", matchIfMissing = true)
public class LocalLedgerAnchorPublisher implements LedgerAnchorPublisher {

    private final Path anchorDir;

    public LocalLedgerAnchorPublisher(AnalyticsProperties props) {
        this.anchorDir = Path.of(props.getLocalDir()).toAbsolutePath().normalize().resolve("_worm_anchors");
    }

    @Override
    public String publishDailyAnchor(LocalDate anchorDate, String rootHash, String signatureB64, long rowCount) {
        try {
            Files.createDirectories(anchorDir);
            Path file = anchorDir.resolve("ledger_anchor_" + anchorDate + ".json");
            String body = "{\"anchorDate\":\"" + anchorDate
                    + "\",\"rootHash\":\"" + rootHash
                    + "\",\"signatureB64\":\"" + signatureB64
                    + "\",\"rowCount\":" + rowCount
                    + ",\"publishedAt\":\"" + Instant.now() + "\"}\n";
            Files.writeString(file, body, StandardCharsets.UTF_8,
                    StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING);
            return file.toString();
        } catch (IOException ex) {
            throw new IllegalStateException("Failed to publish local ledger anchor.", ex);
        }
    }
}

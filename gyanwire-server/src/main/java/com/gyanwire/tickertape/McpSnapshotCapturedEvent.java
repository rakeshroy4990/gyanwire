package com.gyanwire.tickertape;

import java.time.Instant;
import java.util.UUID;

/**
 * Published whenever a fresh Kite or Tickertape MCP snapshot is saved.
 * Consumed by `McpLakeIngestionService` to write scrubbed, envelope-encrypted
 * capture events into Postgres (`mcp_capture_events`, `mcp_holdings_ops`).
 */
public record McpSnapshotCapturedEvent(
        UUID userId,
        String broker,
        String symbol,
        String payloadJson,
        Instant fetchedAt) {}

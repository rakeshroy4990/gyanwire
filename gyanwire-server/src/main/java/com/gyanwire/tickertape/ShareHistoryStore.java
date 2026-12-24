package com.gyanwire.tickertape;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface ShareHistoryStore {

    void save(UUID userId, String broker, ShareHoldingsDiff.Trade trade, Instant recordedAt);

    List<Event> list(UUID userId, String broker, String symbol);

    record Event(
            UUID userId,
            String broker,
            String symbol,
            String side,
            double quantity,
            Double price,
            Double pnl,
            Instant recordedAt
    ) {}
}

package com.gyanwire.tickertape;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface ShareHistoryStore {

    void save(UUID userId, String broker, ShareHoldingsDiff.Trade trade, Instant recordedAt);

    boolean fillBlank(UUID userId, String broker, ShareHoldingsDiff.Trade trade);

    boolean fillInferred(UUID userId, String broker, ShareHoldingsDiff.Trade trade);

    List<Event> list(UUID userId, String broker, String symbol);

    record Event(
            UUID userId,
            String broker,
            String symbol,
            String side,
            double quantity,
            Double price,
            Double pnl,
            Instant recordedAt,
            String sourceId,
            Double averagePrice
    ) {
        public Event(
                UUID userId,
                String broker,
                String symbol,
                String side,
                double quantity,
                Double price,
                Double pnl,
                Instant recordedAt
        ) {
            this(userId, broker, symbol, side, quantity, price, pnl, recordedAt, "", null);
        }

        public Event(
                UUID userId,
                String broker,
                String symbol,
                String side,
                double quantity,
                Double price,
                Double pnl,
                Instant recordedAt,
                String sourceId
        ) {
            this(userId, broker, symbol, side, quantity, price, pnl, recordedAt, sourceId, null);
        }
    }
}

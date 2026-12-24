package com.gyanwire.tickertape;

import com.gyanwire.research.ResearchException;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Service
public class ShareHistoryService {

    private final ShareHistoryStore store;
    private final ShareHoldingsReader reader;

    public ShareHistoryService(ShareHistoryStore store, ShareHoldingsReader reader) {
        this.store = store;
        this.reader = reader;
    }

    @EventListener
    public void onBookRefresh(ShareBookRefreshedEvent event) {
        if (event == null) return;
        recordRefresh(event.userId(), event.broker(), event.previousPayload(), event.payloadJson(), event.fetchedAt());
    }

    public void recordRefresh(UUID userId, String broker, String previousPayload, String nextPayload, Instant recordedAt) {
        if (userId == null || broker == null || broker.isBlank()) return;
        if (previousPayload == null || previousPayload.isBlank()) return;
        ShareHoldingsReader.Book previous = reader.read(broker, previousPayload);
        ShareHoldingsReader.Book next = reader.read(broker, nextPayload);
        if (!previous.readable() || !next.readable()) return;
        Instant at = recordedAt == null ? Instant.now() : recordedAt;
        for (ShareHoldingsDiff.Trade trade : ShareHoldingsDiff.changes(previous.holdings(), next.holdings())) {
            store.save(userId, broker, trade, at);
        }
    }

    public List<Map<String, Object>> list(UUID userId, String broker, String symbol) {
        if (userId == null) {
            throw new ResearchException("Sign in to see share history.", "AUTH_UNAUTHORIZED", 401);
        }
        String ticker = symbol == null || symbol.isBlank() ? null : symbol.trim().toUpperCase(Locale.ROOT);
        if (ticker != null && !ticker.matches("^[A-Z0-9][A-Z0-9.\\-]{0,14}$")) {
            throw new ResearchException("Send a valid share symbol.", "VALIDATION_ERROR", 400);
        }
        List<Map<String, Object>> rows = new ArrayList<>();
        for (ShareHistoryStore.Event event : store.list(userId, broker, ticker)) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("symbol", event.symbol());
            row.put("side", event.side());
            row.put("quantity", event.quantity());
            row.put("price", event.price());
            row.put("pnl", event.pnl());
            row.put("recordedAt", event.recordedAt() == null ? null : event.recordedAt().toString());
            rows.add(row);
        }
        return rows;
    }
}

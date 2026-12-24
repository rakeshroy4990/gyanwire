package com.gyanwire.tickertape;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.research.ResearchException;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ShareHistoryServiceTest {

    private static final UUID USER = UUID.fromString("33333333-3333-3333-3333-333333333333");
    private static final Instant FIRST = Instant.parse("2026-12-01T10:00:00Z");
    private static final Instant SECOND = Instant.parse("2026-12-02T10:00:00Z");

    @Test
    void firstRefreshStoresNoHistory() {
        MemoryHistory store = new MemoryHistory();
        ShareHistoryService history = service(store);

        history.recordRefresh(USER, "kite", null, kiteHoldings("INFY", 10, 100, 110), FIRST);

        assertThat(history.list(USER, "kite", null)).isEmpty();
    }

    @Test
    void laterQuantityIncreaseWritesABuy() {
        MemoryHistory store = new MemoryHistory();
        ShareHistoryService history = service(store);
        history.recordRefresh(USER, "kite", null, kiteHoldings("INFY", 10, 100, 110), FIRST);

        history.recordRefresh(USER, "kite", kiteHoldings("INFY", 10, 100, 110), kiteHoldings("INFY", 15, 110, 120), SECOND);

        List<Map<String, Object>> rows = history.list(USER, "kite", null);
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0)).containsEntry("symbol", "INFY");
        assertThat(rows.get(0)).containsEntry("side", "buy");
        assertThat(rows.get(0)).containsEntry("quantity", 5.0);
        assertThat(rows.get(0)).containsEntry("price", 130.0);
        assertThat(rows.get(0).get("pnl")).isNull();
        assertThat(rows.get(0)).containsEntry("recordedAt", SECOND.toString());
    }

    @Test
    void unreadableRefreshWritesNothing() {
        MemoryHistory store = new MemoryHistory();
        ShareHistoryService history = service(store);
        history.recordRefresh(USER, "kite", kiteHoldings("INFY", 10, 100, 110), "{\"results\":[]}", SECOND);

        assertThat(history.list(USER, "kite", null)).isEmpty();
    }

    @Test
    void unreadablePreviousRefreshWritesNothing() {
        MemoryHistory store = new MemoryHistory();
        ShareHistoryService history = service(store);

        history.recordRefresh(USER, "kite", "{\"results\":[]}", kiteHoldings("INFY", 15, 110, 120), SECOND);

        assertThat(history.list(USER, "kite", null)).isEmpty();
    }

    @Test
    void listCanKeepOneSymbol() {
        MemoryHistory store = new MemoryHistory();
        ShareHistoryService history = service(store);
        history.recordRefresh(
                USER,
                "kite",
                kiteTwo("INFY", 10, "TCS", 4),
                kiteTwo("INFY", 12, "TCS", 4),
                SECOND
        );

        assertThat(history.list(USER, "kite", "INFY")).hasSize(1);
        assertThat(history.list(USER, "kite", "TCS")).isEmpty();
    }

    @Test
    void signedOutHistoryIsRejected() {
        ShareHistoryService history = service(new MemoryHistory());

        assertThatThrownBy(() -> history.list(null, "kite", null))
                .isInstanceOf(ResearchException.class)
                .extracting("status")
                .isEqualTo(401);
    }

    private static ShareHistoryService service(ShareHistoryStore store) {
        return new ShareHistoryService(store, new ShareHoldingsReader(new ObjectMapper()));
    }

    private static String kiteHoldings(String symbol, int quantity, int average, int last) {
        return """
                {"results":[{"name":"get_holdings","ok":true,"data":[
                  {"tradingsymbol":"%s","quantity":%d,"average_price":%d,"last_price":%d}
                ]}]}
                """.formatted(symbol, quantity, average, last);
    }

    private static String kiteTwo(String first, int firstQty, String second, int secondQty) {
        return """
                {"results":[{"name":"get_holdings","ok":true,"data":[
                  {"tradingsymbol":"%s","quantity":%d,"average_price":100,"last_price":110},
                  {"tradingsymbol":"%s","quantity":%d,"average_price":200,"last_price":210}
                ]}]}
                """.formatted(first, firstQty, second, secondQty);
    }

    static final class MemoryHistory implements ShareHistoryStore {
        final List<ShareHistoryStore.Event> rows = new ArrayList<>();

        @Override
        public void save(UUID userId, String broker, ShareHoldingsDiff.Trade trade, Instant recordedAt) {
            rows.add(new ShareHistoryStore.Event(
                    userId, broker, trade.symbol(), trade.side(), trade.quantity(), trade.price(), trade.pnl(), recordedAt
            ));
        }

        @Override
        public List<ShareHistoryStore.Event> list(UUID userId, String broker, String symbol) {
            return rows.stream()
                    .filter(row -> row.userId().equals(userId) && row.broker().equals(broker))
                    .filter(row -> symbol == null || symbol.isBlank() || row.symbol().equalsIgnoreCase(symbol))
                    .toList();
        }
    }
}

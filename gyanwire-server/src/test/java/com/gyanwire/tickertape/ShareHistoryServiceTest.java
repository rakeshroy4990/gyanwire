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

    @Test
    void fullSellUsesTheTradeFillInsteadOfTheStaleLastPrice() {
        MemoryHistory store = new MemoryHistory();
        ShareHistoryService history = service(store);
        String previous = kiteHoldings("OLECTRA", 250, 1004, 987);
        String next = kiteSoldWithFill("OLECTRA", 250, 1014, 987);

        history.recordRefresh(USER, "kite", previous, next, SECOND);

        List<Map<String, Object>> rows = history.list(USER, "kite", "OLECTRA");
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0)).containsEntry("side", "sell");
        assertThat(rows.get(0)).containsEntry("quantity", 250.0);
        assertThat(rows.get(0)).containsEntry("price", 1014.0);
        assertThat(rows.get(0)).containsEntry("pnl", 2500.0);
    }

    @Test
    void fullSellWithoutAFillDoesNotUseTheLastPrice() {
        MemoryHistory store = new MemoryHistory();
        ShareHistoryService history = service(store);

        history.recordRefresh(
                USER,
                "kite",
                kiteHoldings("OLECTRA", 250, 1004, 987),
                "{\"results\":[{\"name\":\"get_holdings\",\"ok\":true,\"data\":[]}]}",
                SECOND
        );

        List<Map<String, Object>> rows = history.list(USER, "kite", "OLECTRA");
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0)).containsEntry("side", "sell");
        assertThat(rows.get(0)).containsEntry("quantity", 250.0);
        assertThat(rows.get(0).get("price")).isNull();
        assertThat(rows.get(0).get("pnl")).isNull();
    }

    @Test
    void sameIsinRenameWritesNothing() {
        MemoryHistory store = new MemoryHistory();
        ShareHistoryService history = service(store);
        String previous = """
                {"results":[{"name":"get_holdings","ok":true,"data":[
                  {"tradingsymbol":"SGBDE31III","isin":"IN0020230168","quantity":4,"average_price":6149,"last_price":13267}
                ]}]}
                """;
        String next = """
                {"results":[{"name":"get_holdings","ok":true,"data":[
                  {"tradingsymbol":"SGBDE31III-GB","isin":"IN0020230168","quantity":4,"average_price":6149,"last_price":12899}
                ]}]}
                """;

        history.recordRefresh(USER, "kite", previous, next, SECOND);

        assertThat(history.list(USER, "kite", null)).isEmpty();
    }

    @Test
    void kiteTradeBuyIsRecordedEvenWhenHoldingsHaveNotSettled() {
        MemoryHistory store = new MemoryHistory();
        ShareHistoryService history = service(store);
        String book = kiteHoldings("INFY", 10, 100, 110);
        String next = """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[
                    {"tradingsymbol":"INFY","quantity":10,"average_price":100,"last_price":110}
                  ]},
                  {"name":"get_trades","ok":true,"data":[
                    {"tradingsymbol":"OLECTRA","transaction_type":"BUY","quantity":271,"average_price":969.7,
                     "order_id":"buy-271","fill_timestamp":"2026-12-24T13:09:02+05:30"}
                  ]}
                ]}
                """;

        history.recordRefresh(USER, "kite", book, next, SECOND);

        List<Map<String, Object>> rows = history.list(USER, "kite", "OLECTRA");
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0)).containsEntry("side", "buy");
        assertThat(rows.get(0)).containsEntry("quantity", 271.0);
        assertThat(rows.get(0)).containsEntry("price", 969.7);
        assertThat(rows.get(0).get("pnl")).isNull();
    }

    @Test
    void kiteT1RowAfterTheTradeDayDoesNotWriteASecondBuy() {
        MemoryHistory store = new MemoryHistory();
        ShareHistoryService history = service(store);
        String book = kiteHoldings("INFY", 10, 100, 110);
        String tradeDay = """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[
                    {"tradingsymbol":"INFY","quantity":10,"average_price":100,"last_price":110}
                  ]},
                  {"name":"get_trades","ok":true,"data":[
                    {"tradingsymbol":"OLECTRA","transaction_type":"BUY","quantity":271,"average_price":969.7,
                     "order_id":"buy-271","fill_timestamp":"2026-12-24T13:09:02+05:30"}
                  ]}
                ]}
                """;
        String t1Day = """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[
                    {"tradingsymbol":"INFY","quantity":10,"average_price":100,"last_price":110},
                    {"tradingsymbol":"OLECTRA","quantity":0,"t1_quantity":271,"average_price":969.7,"last_price":969.35}
                  ]},
                  {"name":"get_trades","ok":true,"data":[]}
                ]}
                """;
        String settled = t1Day.replace("\"quantity\":0,\"t1_quantity\":271", "\"quantity\":271,\"t1_quantity\":0");

        history.recordRefresh(USER, "kite", book, tradeDay, FIRST);
        history.recordRefresh(USER, "kite", tradeDay, t1Day, SECOND);
        history.recordRefresh(USER, "kite", t1Day, settled, SECOND.plusSeconds(86_400));

        List<Map<String, Object>> rows = history.list(USER, "kite", "OLECTRA");
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0)).containsEntry("side", "buy");
        assertThat(rows.get(0)).containsEntry("quantity", 271.0);
        assertThat(rows.get(0)).containsEntry("price", 969.7);
    }

    @Test
    void kiteT1RowWithARoundedAverageDoesNotWriteASecondBuy() {
        MemoryHistory store = new MemoryHistory();
        ShareHistoryService history = service(store);
        String book = kiteHoldings("INFY", 10, 100, 110);
        String tradeDay = """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[
                    {"tradingsymbol":"INFY","quantity":10,"average_price":100,"last_price":110}
                  ]},
                  {"name":"get_trades","ok":true,"data":[
                    {"tradingsymbol":"OLECTRA","transaction_type":"BUY","quantity":100,"average_price":969.5,
                     "order_id":"buy-a","trade_id":"t-a","fill_timestamp":"2026-12-24T13:09:02+05:30"},
                    {"tradingsymbol":"OLECTRA","transaction_type":"BUY","quantity":171,"average_price":969.85,
                     "order_id":"buy-a","trade_id":"t-b","fill_timestamp":"2026-12-24T13:09:03+05:30"}
                  ]}
                ]}
                """;
        String t1Day = """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[
                    {"tradingsymbol":"INFY","quantity":10,"average_price":100,"last_price":110},
                    {"tradingsymbol":"OLECTRA","quantity":0,"t1_quantity":271,"average_price":969.72,"last_price":969.35}
                  ]},
                  {"name":"get_trades","ok":true,"data":[]}
                ]}
                """;

        history.recordRefresh(USER, "kite", book, tradeDay, FIRST);
        history.recordRefresh(USER, "kite", tradeDay, t1Day, SECOND);

        List<Map<String, Object>> rows = history.list(USER, "kite", "OLECTRA");
        assertThat(rows).hasSize(1);
        assertThat((Double) rows.get(0).get("price")).isCloseTo(969.7208, org.assertj.core.data.Offset.offset(1e-3));

        String laterBuy = t1Day.replace("\"quantity\":0,\"t1_quantity\":271", "\"quantity\":542,\"t1_quantity\":0");
        history.recordRefresh(USER, "kite", t1Day, laterBuy, SECOND.plus(java.time.Duration.ofDays(2)));

        assertThat(history.list(USER, "kite", "OLECTRA")).hasSize(2);
    }

    @Test
    void repeatRefreshDoesNotDuplicateTheSameFill() {
        MemoryHistory store = new MemoryHistory();
        ShareHistoryService history = service(store);
        String book = kiteHoldings("INFY", 10, 100, 110);
        String next = """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[
                    {"tradingsymbol":"INFY","quantity":10,"average_price":100,"last_price":110}
                  ]},
                  {"name":"get_trades","ok":true,"data":[
                    {"tradingsymbol":"OLECTRA","transaction_type":"BUY","quantity":271,"average_price":969.7,
                     "order_id":"buy-271","fill_timestamp":"2026-12-24T13:09:02+05:30"}
                  ]}
                ]}
                """;

        history.recordRefresh(USER, "kite", book, next, SECOND);
        history.recordRefresh(USER, "kite", next, next, SECOND);

        assertThat(history.list(USER, "kite", "OLECTRA")).hasSize(1);
    }

    @Test
    void sourceIdChangingFromOrderIdToTradeIdDoesNotDuplicate() {
        MemoryHistory store = new MemoryHistory();
        ShareHistoryService history = service(store);
        String book = kiteHoldings("INFY", 10, 100, 110);
        String withOrder = """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[
                    {"tradingsymbol":"INFY","quantity":10,"average_price":100,"last_price":110}
                  ]},
                  {"name":"get_trades","ok":true,"data":[
                    {"tradingsymbol":"OLECTRA","transaction_type":"BUY","quantity":271,"average_price":969.7,
                     "order_id":"buy-271","fill_timestamp":"2026-12-24T13:09:02+05:30"}
                  ]}
                ]}
                """;
        String withTrade = """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[
                    {"tradingsymbol":"INFY","quantity":10,"average_price":100,"last_price":110}
                  ]},
                  {"name":"get_trades","ok":true,"data":[
                    {"tradingsymbol":"OLECTRA","transaction_type":"BUY","quantity":271,"average_price":969.7,
                     "trade_id":"trade-271","order_id":"buy-271","fill_timestamp":"2026-12-24T13:09:02+05:30"}
                  ]}
                ]}
                """;

        history.recordRefresh(USER, "kite", book, withOrder, SECOND);
        history.recordRefresh(USER, "kite", withOrder, withTrade, SECOND);

        assertThat(history.list(USER, "kite", "OLECTRA")).hasSize(1);
    }

    @Test
    void aStoredBareOrderIdDoesNotDuplicateWhenTheFillReturnsWithATradeId() {
        MemoryHistory store = new MemoryHistory();
        ShareHistoryService history = service(store);
        store.save(
                USER,
                "kite",
                new ShareHoldingsDiff.Trade("OLECTRA", "buy", 271, 969.7, null, "2135951993112817664"),
                SECOND
        );
        String book = kiteHoldings("INFY", 10, 100, 110);
        String withTrade = """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[
                    {"tradingsymbol":"INFY","quantity":10,"average_price":100,"last_price":110}
                  ]},
                  {"name":"get_trades","ok":true,"data":[
                    {"tradingsymbol":"OLECTRA","transaction_type":"BUY","quantity":271,"average_price":969.7,
                     "trade_id":"404617965","order_id":"2135951993112817664",
                     "fill_timestamp":"2026-12-24T13:09:02+05:30"}
                  ]}
                ]}
                """;

        history.recordRefresh(USER, "kite", book, withTrade, SECOND);

        assertThat(history.list(USER, "kite", "OLECTRA")).hasSize(1);
    }

    private static ShareHistoryService service(ShareHistoryStore store) {
        ObjectMapper mapper = new ObjectMapper();
        return new ShareHistoryService(store, new ShareHoldingsReader(mapper), new ShareFillsReader(mapper));
    }

    private static String kiteHoldings(String symbol, int quantity, int average, int last) {
        return """
                {"results":[{"name":"get_holdings","ok":true,"data":[
                  {"tradingsymbol":"%s","quantity":%d,"average_price":%d,"last_price":%d}
                ]}]}
                """.formatted(symbol, quantity, average, last);
    }

    private static String kiteSoldWithFill(String symbol, int quantity, int fill, int last) {
        return """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[]},
                  {"name":"get_trades","ok":true,"data":[
                    {"tradingsymbol":"%s","transaction_type":"SELL","quantity":%d,"average_price":%d,
                     "order_id":"sell-fill","fill_timestamp":"2026-12-02T10:00:00Z","last_price":%d}
                  ]}
                ]}
                """.formatted(symbol, quantity, fill, last);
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
                    userId, broker, trade.symbol(), trade.side(), trade.quantity(), trade.price(), trade.pnl(), recordedAt,
                    trade.sourceId(), trade.averagePrice()
            ));
        }

        @Override
        public boolean fillBlank(UUID userId, String broker, ShareHoldingsDiff.Trade trade) {
            if (trade == null || trade.price() == null) return false;
            for (int i = 0; i < rows.size(); i++) {
                ShareHistoryStore.Event event = rows.get(i);
                if (!event.userId().equals(userId) || !event.broker().equals(broker)) continue;
                if (!event.symbol().equals(trade.symbol()) || !event.side().equals(trade.side())) continue;
                if (Math.abs(event.quantity() - trade.quantity()) > 1e-9) continue;
                if (event.price() != null) continue;
                Double pnl = trade.pnl();
                Double average = event.averagePrice() != null ? event.averagePrice() : trade.averagePrice();
                if (pnl == null && "sell".equals(trade.side()) && average != null) {
                    pnl = ShareHistoryService.roundPaise((trade.price() - average) * trade.quantity());
                }
                rows.set(i, new ShareHistoryStore.Event(
                        event.userId(), event.broker(), event.symbol(), event.side(), event.quantity(),
                        trade.price(), pnl, event.recordedAt(), trade.sourceId(), average
                ));
                return true;
            }
            return false;
        }

        @Override
        public boolean fillInferred(UUID userId, String broker, ShareHoldingsDiff.Trade trade) {
            if (trade == null || trade.price() == null) return false;
            for (int i = 0; i < rows.size(); i++) {
                ShareHistoryStore.Event event = rows.get(i);
                if (!event.userId().equals(userId) || !event.broker().equals(broker)) continue;
                if (!event.symbol().equals(trade.symbol()) || !event.side().equals(trade.side())) continue;
                if (Math.abs(event.quantity() - trade.quantity()) > 1e-9) continue;
                String existingId = event.sourceId() == null ? "" : event.sourceId();
                if (!existingId.isBlank()) continue;
                Double pnl = trade.pnl();
                Double average = event.averagePrice() != null ? event.averagePrice() : trade.averagePrice();
                if (pnl == null && "sell".equals(trade.side()) && average != null) {
                    pnl = ShareHistoryService.roundPaise((trade.price() - average) * trade.quantity());
                }
                rows.set(i, new ShareHistoryStore.Event(
                        event.userId(), event.broker(), event.symbol(), event.side(), event.quantity(),
                        trade.price(), pnl, event.recordedAt(), trade.sourceId(), average
                ));
                return true;
            }
            return false;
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

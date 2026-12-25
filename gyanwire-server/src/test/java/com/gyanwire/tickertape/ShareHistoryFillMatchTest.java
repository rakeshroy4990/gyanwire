package com.gyanwire.tickertape;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

class ShareHistoryFillMatchTest {

    private static final UUID USER = UUID.fromString("33333333-3333-3333-3333-333333333333");
    private static final Instant SECOND = Instant.parse("2026-12-02T10:00:00Z");
    private static final Instant THIRD = Instant.parse("2026-12-02T11:00:00Z");

    @Test
    void olectraSellPnlUsesFillMinusAverageCost() {
        ShareHistoryServiceTest.MemoryHistory store = new ShareHistoryServiceTest.MemoryHistory();
        ShareHistoryService history = service(store);
        String previous = """
                {"results":[{"name":"get_holdings","ok":true,"data":[
                  {"tradingsymbol":"OLECTRA","quantity":250,"average_price":1003.9528,"last_price":987.35}
                ]}]}
                """;
        String next = """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[]},
                  {"name":"get_trades","ok":true,"data":[
                    {"tradingsymbol":"OLECTRA","transaction_type":"SELL","quantity":250,"average_price":1014,
                     "trade_id":"sell-1014","fill_timestamp":"2026-12-16T10:00:00+05:30"}
                  ]}
                ]}
                """;

        history.recordRefresh(USER, "kite", previous, next, SECOND);

        List<Map<String, Object>> rows = history.list(USER, "kite", "OLECTRA");
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0)).containsEntry("price", 1014.0);
        assertThat((Double) rows.get(0).get("pnl")).isCloseTo(2511.80, within(1e-6));
    }

    @Test
    void splitFillsOnOneOrderKeepBothQuantitiesAndTheWeightedPrice() {
        ShareHistoryServiceTest.MemoryHistory store = new ShareHistoryServiceTest.MemoryHistory();
        ShareHistoryService history = service(store);
        String previous = holdings("OLECTRA", 250, 1000, 990);
        String next = """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[]},
                  {"name":"get_trades","ok":true,"data":[
                    {"tradingsymbol":"OLECTRA","transaction_type":"SELL","quantity":100,"average_price":1010,
                     "order_id":"same-order","fill_timestamp":"2026-12-02T10:00:00Z"},
                    {"tradingsymbol":"OLECTRA","transaction_type":"SELL","quantity":150,"average_price":1020,
                     "order_id":"same-order","fill_timestamp":"2026-12-02T10:00:01Z"}
                  ]}
                ]}
                """;

        history.recordRefresh(USER, "kite", previous, next, SECOND);

        List<Map<String, Object>> rows = history.list(USER, "kite", "OLECTRA");
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0)).containsEntry("quantity", 250.0);
        assertThat((Double) rows.get(0).get("price")).isCloseTo(1016.0, within(1e-9));
        assertThat((Double) rows.get(0).get("pnl")).isCloseTo(4000.0, within(1e-6));
    }

    @Test
    void holdingsSellDoesNotTakeAFillPriceWhenFillQuantityDiffers() {
        ShareHistoryServiceTest.MemoryHistory store = new ShareHistoryServiceTest.MemoryHistory();
        ShareHistoryService history = service(store);
        String previous = holdings("OLECTRA", 250, 1000, 990);
        String next = """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[]},
                  {"name":"get_trades","ok":true,"data":[
                    {"tradingsymbol":"OLECTRA","transaction_type":"SELL","quantity":100,"average_price":1014,
                     "trade_id":"partial","fill_timestamp":"2026-12-02T10:00:00Z"}
                  ]}
                ]}
                """;

        history.recordRefresh(USER, "kite", previous, next, SECOND);

        List<Map<String, Object>> rows = history.list(USER, "kite", "OLECTRA");
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0)).containsEntry("quantity", 250.0);
        assertThat(rows.get(0).get("price")).isNull();
        assertThat(rows.get(0).get("pnl")).isNull();
    }

    @Test
    void laterFillPricesABlankSellInsteadOfWritingASecondRow() {
        ShareHistoryServiceTest.MemoryHistory store = new ShareHistoryServiceTest.MemoryHistory();
        ShareHistoryService history = service(store);
        String held = holdings("OLECTRA", 250, 1003.9528, 987.35);
        String soldBlank = "{\"results\":[{\"name\":\"get_holdings\",\"ok\":true,\"data\":[]}]}";
        String soldWithFill = """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[]},
                  {"name":"get_trades","ok":true,"data":[
                    {"tradingsymbol":"OLECTRA","transaction_type":"SELL","quantity":250,"average_price":1014,
                     "trade_id":"sell-1014","fill_timestamp":"2026-12-02T10:30:00Z"}
                  ]}
                ]}
                """;

        history.recordRefresh(USER, "kite", held, soldBlank, SECOND);
        history.recordRefresh(USER, "kite", soldBlank, soldWithFill, THIRD);

        List<Map<String, Object>> rows = history.list(USER, "kite", "OLECTRA");
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0)).containsEntry("price", 1014.0);
        assertThat((Double) rows.get(0).get("pnl")).isCloseTo(2511.80, within(1e-6));
    }

    @Test
    void twoSamePriceSellsWithDifferentFillIdsAreBothKept() {
        ShareHistoryServiceTest.MemoryHistory store = new ShareHistoryServiceTest.MemoryHistory();
        ShareHistoryService history = service(store);
        String first = holdings("INFY", 20, 100, 110);
        String afterFirst = """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[
                    {"tradingsymbol":"INFY","quantity":10,"average_price":100,"last_price":110}
                  ]},
                  {"name":"get_trades","ok":true,"data":[
                    {"tradingsymbol":"INFY","transaction_type":"SELL","quantity":10,"average_price":120,
                     "trade_id":"sell-a","fill_timestamp":"2026-12-02T10:00:00Z"}
                  ]}
                ]}
                """;
        String afterSecond = """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[]},
                  {"name":"get_trades","ok":true,"data":[
                    {"tradingsymbol":"INFY","transaction_type":"SELL","quantity":10,"average_price":120,
                     "trade_id":"sell-b","fill_timestamp":"2026-12-03T10:00:00Z"}
                  ]}
                ]}
                """;

        history.recordRefresh(USER, "kite", first, afterFirst, SECOND);
        history.recordRefresh(USER, "kite", afterFirst, afterSecond, THIRD);

        assertThat(history.list(USER, "kite", "INFY")).hasSize(2);
    }

    @Test
    void secondSameDaySellStillMatchesWhenMorningFillIsStillInTodaysTrades() {
        ShareHistoryServiceTest.MemoryHistory store = new ShareHistoryServiceTest.MemoryHistory();
        ShareHistoryService history = service(store);
        String start = holdings("INFY", 20, 100, 110);
        String afterMorning = """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[
                    {"tradingsymbol":"INFY","quantity":15,"average_price":100,"last_price":110}
                  ]},
                  {"name":"get_trades","ok":true,"data":[
                    {"tradingsymbol":"INFY","transaction_type":"SELL","quantity":5,"average_price":120,
                     "trade_id":"sell-morning","fill_timestamp":"2026-12-02T10:00:00Z"}
                  ]}
                ]}
                """;
        String afterAfternoon = """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[
                    {"tradingsymbol":"INFY","quantity":5,"average_price":100,"last_price":111}
                  ]},
                  {"name":"get_trades","ok":true,"data":[
                    {"tradingsymbol":"INFY","transaction_type":"SELL","quantity":5,"average_price":120,
                     "trade_id":"sell-morning","fill_timestamp":"2026-12-02T10:00:00Z"},
                    {"tradingsymbol":"INFY","transaction_type":"SELL","quantity":10,"average_price":130,
                     "trade_id":"sell-afternoon","fill_timestamp":"2026-12-02T14:00:00Z"}
                  ]}
                ]}
                """;

        history.recordRefresh(USER, "kite", start, afterMorning, SECOND);
        history.recordRefresh(USER, "kite", afterMorning, afterAfternoon, THIRD);

        List<Map<String, Object>> rows = history.list(USER, "kite", "INFY");
        assertThat(rows).hasSize(2);
        assertThat(rows).extracting(row -> row.get("quantity")).containsExactlyInAnyOrder(5.0, 10.0);
        assertThat(rows).extracting(row -> row.get("price")).containsExactlyInAnyOrder(120.0, 130.0);
    }

    @Test
    void aSecondSameQuantityBuyStillWritesItsOwnRow() {
        ShareHistoryServiceTest.MemoryHistory store = new ShareHistoryServiceTest.MemoryHistory();
        ShareHistoryService history = service(store);
        String start = holdings("INFY", 10, 100, 110);
        String afterFirst = holdings("INFY", 15, 110, 120);
        String afterSecond = """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[
                    {"tradingsymbol":"INFY","quantity":20,"average_price":117.5,"last_price":120}
                  ]},
                  {"name":"get_trades","ok":true,"data":[
                    {"tradingsymbol":"INFY","transaction_type":"BUY","quantity":5,"average_price":140,
                     "trade_id":"buy-second"}
                  ]}
                ]}
                """;

        history.recordRefresh(USER, "kite", start, afterFirst, SECOND);
        history.recordRefresh(USER, "kite", afterFirst, afterSecond, THIRD);

        assertThat(history.list(USER, "kite", "INFY")).hasSize(2);
    }

    @Test
    void laterFillUpdatesAnInferredBuyInsteadOfWritingASecondRow() {
        ShareHistoryServiceTest.MemoryHistory store = new ShareHistoryServiceTest.MemoryHistory();
        ShareHistoryService history = service(store);
        String previous = holdings("INFY", 10, 100, 110);
        String boughtNoFill = holdings("INFY", 15, 110, 120);
        String boughtWithFill = """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[
                    {"tradingsymbol":"INFY","quantity":15,"average_price":110,"last_price":120}
                  ]},
                  {"name":"get_trades","ok":true,"data":[
                    {"tradingsymbol":"INFY","transaction_type":"BUY","quantity":5,"average_price":140,
                     "trade_id":"buy-140"}
                  ]}
                ]}
                """;

        history.recordRefresh(USER, "kite", previous, boughtNoFill, SECOND);
        history.recordRefresh(USER, "kite", boughtNoFill, boughtWithFill, THIRD);

        List<Map<String, Object>> rows = history.list(USER, "kite", "INFY");
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0)).containsEntry("price", 140.0);
    }

    @Test
    void fillsReaderUsesTradeTextWhenStructuredDataIsMissing() {
        ShareFillsReader reader = new ShareFillsReader(new ObjectMapper());
        String payload = """
                {"results":[{"name":"get_trades","ok":true,"text":"[{\\"tradingsymbol\\":\\"OLECTRA\\",\\"transaction_type\\":\\"BUY\\",\\"quantity\\":271,\\"average_price\\":969.7,\\"trade_id\\":\\"buy-271\\"}]"}]}
                """;

        List<ShareFillsReader.Fill> fills = reader.read(payload);
        assertThat(fills).hasSize(1);
        assertThat(fills.get(0).symbol()).isEqualTo("OLECTRA");
        assertThat(fills.get(0).price()).isEqualTo(969.7);
        assertThat(fills.get(0).quantity()).isEqualTo(271.0);
    }

    private static ShareHistoryService service(ShareHistoryServiceTest.MemoryHistory store) {
        ObjectMapper mapper = new ObjectMapper();
        return new ShareHistoryService(store, new ShareHoldingsReader(mapper), new ShareFillsReader(mapper));
    }

    private static String holdings(String symbol, double quantity, double average, double last) {
        return """
                {"results":[{"name":"get_holdings","ok":true,"data":[
                  {"tradingsymbol":"%s","quantity":%s,"average_price":%s,"last_price":%s}
                ]}]}
                """.formatted(symbol, quantity, average, last);
    }
}

package com.gyanwire.tickertape;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.research.ResearchException;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Adversarial cases for inferred share buys and sells. */
class ShareHistoryAttackTest {

    private static final UUID USER = UUID.fromString("33333333-3333-3333-3333-333333333333");
    private static final UUID OTHER = UUID.fromString("44444444-4444-4444-4444-444444444444");
    private static final Instant FIRST = Instant.parse("2026-12-01T10:00:00Z");
    private static final Instant SECOND = Instant.parse("2026-12-02T10:00:00Z");

    private final ShareHoldingsReader reader = new ShareHoldingsReader(new ObjectMapper());

    @Test
    void priceOnlyRefreshWritesNothing() {
        ShareHistoryService history = history();
        history.recordRefresh(USER, "kite", kite("INFY", 10, 100, 110), kite("INFY", 10, 100, 140), SECOND);
        history.recordRefresh(USER, "kite", kite("INFY", 10, 100, 140), kite("INFY", 10, 125, 140), SECOND);
        assertThat(history.list(USER, "kite", null)).isEmpty();
    }

    @Test
    void failedKiteHoldingsDoNotSellOut() {
        ShareHistoryService history = history();
        history.recordRefresh(
                USER,
                "kite",
                kite("INFY", 10, 100, 110),
                "{\"results\":[{\"name\":\"get_holdings\",\"ok\":false,\"text\":\"blocked\",\"data\":[]}]}",
                SECOND
        );
        assertThat(history.list(USER, "kite", null)).isEmpty();
    }

    @Test
    void failedTickertapePortfolioDoesNotSellOut() {
        ShareHistoryService history = history();
        history.recordRefresh(
                USER,
                "tickertape",
                tape("TCS", 3, 200, 220),
                "{\"results\":[{\"name\":\"get_portfolio\",\"ok\":false,\"text\":\"blocked\",\"data\":[]},{\"name\":\"get_news\",\"ok\":true,\"data\":[]}]}",
                SECOND
        );
        assertThat(history.list(USER, "tickertape", null)).isEmpty();
    }

    @Test
    void kiteMutualFundQuantityChangeWritesNothing() {
        ShareHistoryService history = history();
        String previous = """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[{"tradingsymbol":"INFY","quantity":10,"average_price":100,"last_price":110}]},
                  {"name":"get_mf_holdings","ok":true,"data":[{"fund":"Index Fund","tradingsymbol":"AXISBLUE","quantity":20,"average_price":10,"last_price":12}]}
                ]}
                """;
        String next = """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[{"tradingsymbol":"INFY","quantity":10,"average_price":100,"last_price":110}]},
                  {"name":"get_mf_holdings","ok":true,"data":[{"fund":"Index Fund","tradingsymbol":"AXISBLUE","quantity":40,"average_price":10,"last_price":12}]}
                ]}
                """;
        history.recordRefresh(USER, "kite", previous, next, SECOND);
        assertThat(history.list(USER, "kite", null)).isEmpty();
        assertThat(reader.read("kite", next).holdings()).containsOnlyKeys("INFY");
    }

    @Test
    void tickertapeFundUnitsChangeWritesNothing() {
        ShareHistoryService history = history();
        String previous = """
                {"results":[{"name":"get_portfolio","ok":true,"data":{
                  "holdings":[{"symbol":"TCS","quantity":3,"averagePrice":200,"lastPrice":220}],
                  "mutualFunds":[{"mfId":"M_ABC123","name":"Index Fund","investedValue":1000,"units":20,"symbol":"INDEX"}]
                }}]}
                """;
        String next = """
                {"results":[{"name":"get_portfolio","ok":true,"data":{
                  "holdings":[{"symbol":"TCS","quantity":3,"averagePrice":200,"lastPrice":220}],
                  "mutualFunds":[{"mfId":"m_abc123","name":"Index Fund","investedValue":2000,"units":40,"symbol":"INDEX"}]
                }}]}
                """;
        history.recordRefresh(USER, "tickertape", previous, next, SECOND);
        assertThat(history.list(USER, "tickertape", null)).isEmpty();
        assertThat(reader.read("tickertape", next).holdings()).containsOnlyKeys("TCS");
    }

    @Test
    void quoteToolsDoNotCreateShareTrades() {
        ShareHistoryService history = history();
        String previous = """
                {"results":[
                  {"name":"get_portfolio","ok":true,"data":{"holdings":[{"symbol":"TCS","quantity":3,"averagePrice":200,"lastPrice":220}]}},
                  {"name":"get_quote","ok":true,"data":{"symbol":"INFY","quantity":10,"price":1500}}
                ]}
                """;
        String next = """
                {"results":[
                  {"name":"get_portfolio","ok":true,"data":{"holdings":[{"symbol":"TCS","quantity":3,"averagePrice":200,"lastPrice":220}]}},
                  {"name":"get_quote","ok":true,"data":{"symbol":"INFY","quantity":50,"price":1510}}
                ]}
                """;
        history.recordRefresh(USER, "tickertape", previous, next, SECOND);
        assertThat(history.list(USER, "tickertape", null)).isEmpty();
        assertThat(reader.read("tickertape", next).holdings()).containsOnlyKeys("TCS");
    }

    @Test
    void duplicateExchangeRowsKeepCombinedQuantity() {
        ShareHistoryService history = history();
        String previous = """
                {"results":[{"name":"get_holdings","ok":true,"data":[
                  {"tradingsymbol":"INFY","exchange":"NSE","quantity":10,"average_price":100,"last_price":110},
                  {"tradingsymbol":"INFY","exchange":"BSE","quantity":5,"average_price":110,"last_price":111}
                ]}]}
                """;
        String next = """
                {"results":[{"name":"get_holdings","ok":true,"data":[
                  {"tradingsymbol":"INFY","exchange":"NSE","quantity":10,"average_price":100,"last_price":140},
                  {"tradingsymbol":"INFY","exchange":"BSE","quantity":5,"average_price":110,"last_price":141}
                ]}]}
                """;
        history.recordRefresh(USER, "kite", previous, next, SECOND);
        assertThat(history.list(USER, "kite", null)).isEmpty();
        assertThat(reader.read("kite", next).holdings().get("INFY").quantity()).isEqualTo(15);
    }

    @Test
    void firstSnapshotWritesNoOpeningRows() {
        ShareHistoryService history = history();
        history.recordRefresh(USER, "kite", null, kite("INFY", 10, 100, 110), FIRST);
        history.recordRefresh(USER, "kite", "", kite("INFY", 10, 100, 110), FIRST);
        history.recordRefresh(USER, "tickertape", null, tape("TCS", 3, 200, 220), FIRST);
        assertThat(history.list(USER, "kite", null)).isEmpty();
        assertThat(history.list(USER, "tickertape", null)).isEmpty();
    }

    @Test
    void unreadableNextSnapshotDoesNotInventASellOut() {
        ShareHistoryService history = history();
        history.recordRefresh(USER, "kite", kite("INFY", 10, 100, 110), "not-json", SECOND);
        history.recordRefresh(USER, "kite", kite("INFY", 10, 100, 110), "{\"results\":[{\"name\":\"get_holdings\",\"ok\":true,\"text\":\"INFY 10 shares\"}]}", SECOND);
        history.recordRefresh(USER, "tickertape", tape("TCS", 3, 200, 220), "{\"results\":[]}", SECOND);
        assertThat(history.list(USER, "kite", null)).isEmpty();
        assertThat(history.list(USER, "tickertape", null)).isEmpty();
    }

    @Test
    void kiteFundsStayOutWhenTheTickertapeParserSeesAKiteSnapshot() {
        String kiteWithFunds = """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[{"tradingsymbol":"INFY","quantity":10,"average_price":100,"last_price":110}]},
                  {"name":"get_mf_holdings","ok":true,"data":[{"fund":"Index Fund","tradingsymbol":"AXISBLUE","quantity":20,"average_price":10,"last_price":12}]}
                ]}
                """;
        assertThat(reader.read("kite", kiteWithFunds).holdings()).containsOnlyKeys("INFY");
        assertThat(reader.read("tickertape", kiteWithFunds).holdings()).containsOnlyKeys("INFY");
        assertThat(reader.read("other", kiteWithFunds).readable()).isFalse();
    }

    @Test
    void tickertapeSnapshotReadAsKiteIsUnreadable() {
        ShareHoldingsReader.Book book = reader.read("kite", tape("TCS", 3, 200, 220));
        assertThat(book.readable()).isFalse();
    }

    @Test
    void listDoesNotReturnAnotherUsersRows() {
        ShareHistoryServiceTest.MemoryHistory store = new ShareHistoryServiceTest.MemoryHistory();
        ShareHistoryService history = new ShareHistoryService(store, reader, new ShareFillsReader(new ObjectMapper()));
        history.recordRefresh(USER, "kite", kite("INFY", 10, 100, 110), kite("INFY", 15, 110, 120), SECOND);
        history.recordRefresh(OTHER, "kite", kite("TCS", 4, 200, 210), kite("TCS", 1, 200, 210), SECOND);

        List<Map<String, Object>> mine = history.list(USER, "kite", null);
        assertThat(mine).hasSize(1);
        assertThat(mine.get(0)).containsEntry("symbol", "INFY");
        assertThat(history.list(OTHER, "kite", null)).extracting(row -> row.get("symbol")).containsExactly("TCS");
        assertThat(history.list(USER, "tickertape", null)).isEmpty();
    }

    @Test
    void kitePositionsDoNotCountAsHoldings() {
        String previous = """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[{"tradingsymbol":"INFY","quantity":10,"average_price":100,"last_price":110}]},
                  {"name":"get_positions","ok":true,"data":{"net":[{"tradingsymbol":"TCS","quantity":2,"product":"CNC"}]}}
                ]}
                """;
        String next = """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[{"tradingsymbol":"INFY","quantity":10,"average_price":100,"last_price":110}]},
                  {"name":"get_positions","ok":true,"data":{"net":[{"tradingsymbol":"TCS","quantity":9,"product":"CNC"}]}}
                ]}
                """;
        ShareHistoryService history = history();
        history.recordRefresh(USER, "kite", previous, next, SECOND);
        assertThat(history.list(USER, "kite", null)).isEmpty();
    }

    @Test
    void tickertapeSidHoldingsKeepTheShareInsteadOfSellingOut() {
        ShareHistoryService history = history();
        String next = """
                {"results":[{"name":"get_portfolio","ok":true,"data":{
                  "holdings":[{"sid":"TCS","quantity":3,"averagePrice":200,"lastPrice":220}]
                }}]}
                """;
        history.recordRefresh(USER, "tickertape", tape("TCS", 3, 200, 220), next, SECOND);
        assertThat(history.list(USER, "tickertape", null)).isEmpty();
        assertThat(reader.read("tickertape", next).holdings()).containsOnlyKeys("TCS");
    }

    @Test
    void nestedTickertapeTickerKeepsTheShareInsteadOfSellingOut() {
        ShareHistoryService history = history();
        String next = """
                {"results":[{"name":"get_portfolio","ok":true,"data":{
                  "holdings":[{"security":{"ticker":"TCS"},"quantity":3,"averagePrice":200,"lastPrice":220}]
                }}]}
                """;
        history.recordRefresh(USER, "tickertape", tape("TCS", 3, 200, 220), next, SECOND);
        assertThat(history.list(USER, "tickertape", null)).isEmpty();
        assertThat(reader.read("tickertape", next).holdings().get("TCS").quantity()).isEqualTo(3);
    }

    @Test
    void unnamedQuantityRowsDoNotSellOutTheBook() {
        ShareHistoryService history = history();
        String next = """
                {"results":[{"name":"get_portfolio","ok":true,"data":{
                  "holdings":[{"quantity":3,"averagePrice":200,"lastPrice":220}]
                }}]}
                """;
        history.recordRefresh(USER, "tickertape", tape("TCS", 3, 200, 220), next, SECOND);
        assertThat(reader.read("tickertape", next).readable()).isFalse();
        assertThat(history.list(USER, "tickertape", null)).isEmpty();
    }

    @Test
    void tickertapeParentAndChildAreNotDoubleCounted() {
        String payload = """
                {"results":[{"name":"get_portfolio","ok":true,"data":{
                  "symbol":"TCS","quantity":3,
                  "holdings":[{"symbol":"TCS","quantity":3,"averagePrice":200,"lastPrice":220}]
                }}]}
                """;
        assertThat(reader.read("tickertape", payload).holdings().get("TCS").quantity()).isEqualTo(3);
    }

    @Test
    void sameIsinRenameWithCorporateActionFillsWritesNothing() {
        ShareHistoryService history = history();
        String previous = """
                {"results":[{"name":"get_holdings","ok":true,"data":[
                  {"tradingsymbol":"SGBDE31III","isin":"IN0020230168","quantity":4,"average_price":6149,"last_price":13267}
                ]}]}
                """;
        String next = """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[
                    {"tradingsymbol":"SGBDE31III-GB","isin":"IN0020230168","quantity":4,"average_price":6149,"last_price":12899}
                  ]},
                  {"name":"get_trades","ok":true,"data":[
                    {"tradingsymbol":"SGBDE31III","transaction_type":"SELL","quantity":4,"average_price":12899,"trade_id":"corp-sell"},
                    {"tradingsymbol":"SGBDE31III-GB","transaction_type":"BUY","quantity":4,"average_price":12899,"trade_id":"corp-buy"}
                  ]}
                ]}
                """;
        history.recordRefresh(USER, "kite", previous, next, SECOND);
        assertThat(history.list(USER, "kite", null)).isEmpty();
    }

    @Test
    void tickertapeSellDoesNotNeedKiteTrades() {
        ShareHistoryService history = history();
        history.recordRefresh(USER, "tickertape", tape("TCS", 3, 200, 220), tape("TCS", 1, 200, 210), SECOND);
        List<Map<String, Object>> rows = history.list(USER, "tickertape", null);
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0)).containsEntry("side", "sell");
        assertThat(rows.get(0)).containsEntry("quantity", 2.0);
        assertThat(rows.get(0).get("price")).isNull();
    }

    @Test
    void tickertapeHistoryIgnoresAGetTradesBlock() {
        ShareHistoryService history = history();
        String next = """
                {"results":[
                  {"name":"get_portfolio","ok":true,"data":{
                    "holdings":[{"symbol":"TCS","quantity":3,"averagePrice":200,"lastPrice":220}]
                  }},
                  {"name":"get_trades","ok":true,"data":[
                    {"tradingsymbol":"TCS","transaction_type":"SELL","quantity":3,"average_price":999,"trade_id":"nope"}
                  ]}
                ]}
                """;
        history.recordRefresh(USER, "tickertape", tape("TCS", 3, 200, 220), next, SECOND);
        assertThat(history.list(USER, "tickertape", null)).isEmpty();
    }

    @Test
    void staleLastPriceIsNotUsedAsASellFill() {
        ShareHistoryService history = history();
        history.recordRefresh(
                USER,
                "kite",
                kite("OLECTRA", 250, 1004, 987),
                "{\"results\":[{\"name\":\"get_holdings\",\"ok\":true,\"data\":[]}]}",
                SECOND
        );
        List<Map<String, Object>> rows = history.list(USER, "kite", "OLECTRA");
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0).get("price")).isNull();
        assertThat(rows.get(0).get("pnl")).isNull();
    }

    @Test
    void badSymbolIsRejected() {
        ShareHistoryService history = history();
        assertThatThrownBy(() -> history.list(USER, "kite", "NOPE!!"))
                .isInstanceOf(ResearchException.class)
                .extracting("status")
                .isEqualTo(400);
    }

    private ShareHistoryService history() {
        return new ShareHistoryService(
                new ShareHistoryServiceTest.MemoryHistory(),
                reader,
                new ShareFillsReader(new ObjectMapper())
        );
    }

    private static String kite(String symbol, int quantity, int average, int last) {
        return """
                {"results":[{"name":"get_holdings","ok":true,"data":[
                  {"tradingsymbol":"%s","quantity":%d,"average_price":%d,"last_price":%d}
                ]}]}
                """.formatted(symbol, quantity, average, last);
    }

    private static String tape(String symbol, int quantity, int average, int last) {
        return """
                {"results":[{"name":"get_portfolio","ok":true,"data":{
                  "holdings":[{"symbol":"%s","quantity":%d,"averagePrice":%d,"lastPrice":%d}]
                }}]}
                """.formatted(symbol, quantity, average, last);
    }
}

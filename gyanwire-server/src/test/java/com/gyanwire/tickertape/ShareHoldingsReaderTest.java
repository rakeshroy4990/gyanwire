package com.gyanwire.tickertape;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class ShareHoldingsReaderTest {

    private final ShareHoldingsReader reader = new ShareHoldingsReader(new ObjectMapper());

    @Test
    void readsKiteShareHoldingsAndIgnoresMutualFunds() {
        String payload = """
                {"results":[
                  {"name":"get_holdings","ok":true,"data":[
                    {"tradingsymbol":"INFY","quantity":10,"average_price":100,"last_price":110}
                  ]},
                  {"name":"get_mf_holdings","ok":true,"data":[
                    {"fund":"Index Fund","quantity":20,"average_price":10,"last_price":12}
                  ]}
                ]}
                """;

        ShareHoldingsReader.Book book = reader.read("kite", payload);

        assertThat(book.readable()).isTrue();
        assertThat(book.holdings()).containsOnlyKeys("INFY");
        assertThat(book.holdings().get("INFY").quantity()).isEqualTo(10);
        assertThat(book.holdings().get("INFY").averagePrice()).isEqualTo(100.0);
        assertThat(book.holdings().get("INFY").lastPrice()).isEqualTo(110.0);
    }

    @Test
    void kiteT1OnlyHoldingUsesTheKiteWebQuantity() {
        String payload = """
                {"results":[{"name":"get_holdings","ok":true,"data":[
                  {"tradingsymbol":"OLECTRA","quantity":0,"t1_quantity":271,"average_price":969.7,"last_price":969.35}
                ]}]}
                """;

        ShareHoldingsReader.Book book = reader.read("kite", payload);

        assertThat(book.readable()).isTrue();
        assertThat(book.holdings()).containsOnlyKeys("OLECTRA");
        assertThat(book.holdings().get("OLECTRA").quantity()).isEqualTo(271);
    }

    @Test
    void kiteSettlementKeepsTheSameWebQuantity() {
        String t1 = """
                {"results":[{"name":"get_holdings","ok":true,"data":[
                  {"tradingsymbol":"OLECTRA","quantity":0,"t1_quantity":271,"average_price":969.7,"last_price":969.35}
                ]}]}
                """;
        String settled = """
                {"results":[{"name":"get_holdings","ok":true,"data":[
                  {"tradingsymbol":"OLECTRA","quantity":271,"t1_quantity":0,"average_price":969.7,"last_price":969.35}
                ]}]}
                """;

        assertThat(reader.read("kite", t1).holdings().get("OLECTRA").quantity()).isEqualTo(271);
        assertThat(reader.read("kite", settled).holdings().get("OLECTRA").quantity()).isEqualTo(271);
    }

    @Test
    void kiteQuantityAddsT1CollateralAndMtf() {
        String payload = """
                {"results":[{"name":"get_holdings","ok":true,"data":[
                  {"tradingsymbol":"AARON","quantity":1,"t1_quantity":2,"collateral_quantity":3,
                   "average_price":161,"last_price":352.95,"mtf":{"quantity":1000}}
                ]}]}
                """;

        ShareHoldingsDiff.Holding aaron = reader.read("kite", payload).holdings().get("AARON");

        assertThat(aaron.quantity()).isEqualTo(1006);
    }

    @Test
    void tickertapeQuantityIgnoresKiteOnlyQuantityKeys() {
        String payload = """
                {"results":[{"name":"get_portfolio","ok":true,"data":{"holdings":[
                  {"symbol":"INFY","quantity":10,"t1_quantity":5,"collateral_quantity":3,
                   "averagePrice":100,"lastPrice":110}
                ]}}]}
                """;

        assertThat(reader.read("tickertape", payload).holdings().get("INFY").quantity()).isEqualTo(10);
    }

    @Test
    void failedKiteHoldingsAreUnreadable() {
        String payload = """
                {"results":[{"name":"get_holdings","ok":false,"text":"blocked","data":[]}]}
                """;

        ShareHoldingsReader.Book book = reader.read("kite", payload);

        assertThat(book.readable()).isFalse();
        assertThat(book.holdings()).isEmpty();
    }

    @Test
    void readsTickertapeShareHoldingsAndIgnoresFunds() {
        String payload = """
                {"results":[
                  {"name":"get_portfolio","ok":true,"data":{
                    "holdings":[{"symbol":"TCS","quantity":3,"averagePrice":200,"lastPrice":220}],
                    "mutualFunds":[{"mfId":"M_ABC123","name":"Index Fund","investedValue":1000,"pnl":10}]
                  }}
                ]}
                """;

        ShareHoldingsReader.Book book = reader.read("tickertape", payload);

        assertThat(book.readable()).isTrue();
        assertThat(book.holdings()).containsOnlyKeys("TCS");
        assertThat(book.holdings().get("TCS").quantity()).isEqualTo(3);
        assertThat(book.holdings().get("TCS").averagePrice()).isEqualTo(200.0);
        assertThat(book.holdings().get("TCS").lastPrice()).isEqualTo(220.0);
    }

    @Test
    void missingHoldingsPayloadIsUnreadable() {
        ShareHoldingsReader.Book book = reader.read("kite", "{\"results\":[]}");

        assertThat(book.readable()).isFalse();
    }

    @Test
    void kiteHoldingsNestedUnderDataAreRead() {
        String payload = """
                {"results":[{"name":"get_holdings","ok":true,"data":{"data":[
                  {"tradingsymbol":"HDFCBANK","quantity":2,"average_price":50,"last_price":55}
                ]}}]}
                """;

        Map<String, ShareHoldingsDiff.Holding> holdings = reader.read("kite", payload).holdings();

        assertThat(holdings).containsOnlyKeys("HDFCBANK");
        assertThat(holdings.get("HDFCBANK").quantity()).isEqualTo(2);
    }

    @Test
    void kiteSameSymbolOnTwoExchangesAddsQuantities() {
        String payload = """
                {"results":[{"name":"get_holdings","ok":true,"data":[
                  {"tradingsymbol":"INFY","exchange":"NSE","quantity":10,"average_price":100,"last_price":110},
                  {"tradingsymbol":"INFY","exchange":"BSE","quantity":5,"average_price":110,"last_price":111}
                ]}]}
                """;

        ShareHoldingsDiff.Holding infy = reader.read("kite", payload).holdings().get("INFY");

        assertThat(infy.quantity()).isEqualTo(15);
        assertThat(infy.averagePrice()).isEqualTo((10 * 100.0 + 5 * 110.0) / 15);
        assertThat(infy.lastPrice()).isEqualTo(111.0);
    }

    @Test
    void kiteHoldingsJsonInTextIsReadWhenDataIsMissing() {
        String payload = """
                {"results":[{"name":"get_holdings","ok":true,"text":"[{\\"tradingsymbol\\":\\"INFY\\",\\"quantity\\":10,\\"average_price\\":100,\\"last_price\\":110}]"}]}
                """;

        ShareHoldingsReader.Book book = reader.read("kite", payload);

        assertThat(book.readable()).isTrue();
        assertThat(book.holdings()).containsOnlyKeys("INFY");
        assertThat(book.holdings().get("INFY").quantity()).isEqualTo(10);
    }

    @Test
    void kiteHoldingsWithNoRowsAndNoHoldingsShapeAreUnreadable() {
        String payload = """
                {"results":[{"name":"get_holdings","ok":true,"text":"INFY 10 shares"}]}
                """;

        ShareHoldingsReader.Book book = reader.read("kite", payload);

        assertThat(book.readable()).isFalse();
    }

    @Test
    void tickertapeHoldingsJsonInTextAreRead() {
        String payload = """
                {"results":[{"name":"get_portfolio","ok":true,"text":"{\\"holdings\\":[{\\"symbol\\":\\"TCS\\",\\"quantity\\":3,\\"averagePrice\\":200,\\"lastPrice\\":220}]}"}]}
                """;

        ShareHoldingsReader.Book book = reader.read("tickertape", payload);

        assertThat(book.readable()).isTrue();
        assertThat(book.holdings()).containsOnlyKeys("TCS");
        assertThat(book.holdings().get("TCS").quantity()).isEqualTo(3);
        assertThat(book.holdings().get("TCS").averagePrice()).isEqualTo(200.0);
        assertThat(book.holdings().get("TCS").lastPrice()).isEqualTo(220.0);
    }

    @Test
    void failedTickertapePortfolioStaysUnreadableWhenAnotherToolReturnsAnArray() {
        String payload = """
                {"results":[
                  {"name":"get_portfolio","ok":false,"text":"blocked","data":[]},
                  {"name":"get_news","ok":true,"data":[]}
                ]}
                """;

        ShareHoldingsReader.Book book = reader.read("tickertape", payload);

        assertThat(book.readable()).isFalse();
        assertThat(book.holdings()).isEmpty();
    }

    @Test
    void tickertapeSidAndNestedTickerAreRead() {
        String sid = """
                {"results":[{"name":"get_portfolio","ok":true,"data":{
                  "holdings":[{"sid":"TCS","quantity":3,"averagePrice":200,"lastPrice":220}]
                }}]}
                """;
        String nested = """
                {"results":[{"name":"get_portfolio","ok":true,"data":{
                  "holdings":[{"stock":{"info":{"ticker":"INFY"}},"quantity":2,"averagePrice":100,"lastPrice":110}]
                }}]}
                """;

        assertThat(reader.read("tickertape", sid).holdings()).containsOnlyKeys("TCS");
        assertThat(reader.read("tickertape", nested).holdings()).containsOnlyKeys("INFY");
    }

    @Test
    void emptySuccessfulTickertapePortfolioIsAReadableEmptyBook() {
        String payload = """
                {"results":[{"name":"get_portfolio","ok":true,"data":{"holdings":[]}}]}
                """;

        ShareHoldingsReader.Book book = reader.read("tickertape", payload);

        assertThat(book.readable()).isTrue();
        assertThat(book.holdings()).isEmpty();
    }
}

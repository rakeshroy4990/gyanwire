package com.gyanwire.stocks;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.cache.MemoryWebResponseStore;
import com.gyanwire.cache.WebResponseStore;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class YahooChartServiceTest {

    private final MemoryWebResponseStore responses = new MemoryWebResponseStore();
    private final YahooChartService service = new YahooChartService(new ObjectMapper(), responses);

    @Test
    void normalizesNseSuffixAndRejectsBlank() {
        assertThat(service.normalizeSymbol("hdfcbank")).isEqualTo("HDFCBANK.NS");
        assertThat(service.normalizeSymbol("^NSEI")).isEqualTo("^NSEI");
        assertThatThrownBy(() -> service.normalizeSymbol(" "))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void mapsYahooChartPayloadToBars() throws Exception {
        var node = new ObjectMapper().readTree("""
                {
                  "timestamp": [1704067200, 1704153600],
                  "indicators": {
                    "quote": [{
                      "open": [100, 101],
                      "high": [102, 103],
                      "low": [99, 100],
                      "close": [101, 102],
                      "volume": [1000, 1100]
                    }],
                    "adjclose": [{ "adjclose": [101, 102] }]
                  }
                }
                """);
        List<Map<String, Object>> bars = service.mapBars(node);
        assertThat(bars).hasSize(2);
        assertThat(bars.get(0).get("close")).isEqualTo(101.0);
        assertThat(bars.get(1).get("date")).isEqualTo("2024-01-02");
    }

    @Test
    void mapsTrailingYieldAndExDividendDate() throws Exception {
        var node = new ObjectMapper().readTree("""
                {
                  "quoteSummary": {
                    "result": [{
                      "summaryDetail": {
                        "trailingAnnualDividendYield": { "raw": 0.024 },
                        "trailingAnnualDividendRate": { "raw": 18 },
                        "exDividendDate": { "raw": 1704067200 }
                      }
                    }]
                  }
                }
                """);
        Map<String, Object> quote = service.mapQuote(node);
        assertThat(quote.get("dividendYield")).isEqualTo(0.024);
        assertThat(quote.get("dividendPerShare")).isEqualTo(18.0);
        assertThat(quote.get("exDividendDate")).isEqualTo("2024-01-01");
    }

    @Test
    void leavesYieldEmptyWhenTheQuoteHasNone() throws Exception {
        var node = new ObjectMapper().readTree("""
                { "quoteSummary": { "result": [ { "summaryDetail": {} } ] } }
                """);
        Map<String, Object> quote = service.mapQuote(node);
        assertThat(quote.get("dividendYield")).isNull();
        assertThat(quote.get("exDividendDate")).isNull();
    }

    @Test
    void estimatesYieldFromChartDividendsWhenTheQuoteIsMissing() throws Exception {
        var node = new ObjectMapper().readTree("""
                {
                  "chart": {
                    "result": [{
                      "meta": { "regularMarketPrice": 1500, "longName": "Infosys Limited" },
                      "events": {
                        "dividends": {
                          "1704067200": { "amount": 18, "date": 1704067200 }
                        }
                      }
                    }]
                  }
                }
                """);
        Map<String, Object> quote = service.mapDividends(
                node,
                java.time.Instant.parse("2024-06-01T00:00:00Z"));
        assertThat((Double) quote.get("dividendYield")).isCloseTo(0.012, org.assertj.core.data.Offset.offset(0.0001));
        assertThat(quote.get("exDividendDate")).isNull();
        assertThat(quote.get("name")).isEqualTo("Infosys Limited");
    }

    @Test
    void readsTheLatestPriceFromTheChart() throws Exception {
        var node = new ObjectMapper().readTree("""
                {
                  "chart": {
                    "result": [{
                      "meta": {
                        "regularMarketPrice": 1927,
                        "regularMarketTime": 1765454400,
                        "longName": "Sun Pharmaceutical Industries Limited"
                      }
                    }]
                  }
                }
                """);
        YahooChartService.ListedQuote quote = YahooChartService.listedQuoteFromChart(node);
        assertThat(quote.price()).isEqualTo(1927.0);
        assertThat(quote.asOf()).matches("\\d{4}-\\d{2}-\\d{2}");
        assertThat(quote.name()).isEqualTo("Sun Pharmaceutical Industries Limited");
    }

    @Test
    void usesTheOtherListingWhenThisOneHasNoYield() {
        assertThat(YahooChartService.alternateListing("NSDL.NS")).isEqualTo("NSDL.BO");
        assertThat(YahooChartService.alternateListing("RELIANCE.BO")).isEqualTo("RELIANCE.NS");
        assertThat(YahooChartService.alternateListing("^NSEI")).isNull();

        Map<String, Object> nse = Map.of();
        Map<String, Object> bse = Map.of("dividendYield", 0.0053);
        assertThat(YahooChartService.chooseQuote(nse, bse)).isSameAs(bse);
        assertThat(YahooChartService.chooseQuote(bse, nse).get("dividendYield")).isEqualTo(0.0053);
    }

    @Test
    void countsTheDividendInsideTheLastYearAndIgnoresTheOlderPayment() throws Exception {
        var node = new ObjectMapper().readTree("""
                {
                  "chart": {
                    "result": [{
                      "meta": { "regularMarketPrice": 758.55 },
                      "events": {
                        "dividends": {
                          "1758240000": { "amount": 2, "date": 1758240000 },
                          "1789084800": { "amount": 4, "date": 1789084800 }
                        }
                      }
                    }]
                  }
                }
                """);
        Map<String, Object> quote = service.mapDividends(
                node,
                java.time.Instant.parse("2026-12-13T00:00:00Z"));
        assertThat((Double) quote.get("dividendYield")).isCloseTo(4 / 758.55, org.assertj.core.data.Offset.offset(0.00001));
        assertThat(quote.get("lastDividendDate")).isEqualTo("2026-09-11");
        assertThat(quote.get("lastDividendAmount")).isEqualTo(4.0);
    }

    @Test
    void keepsAnOlderDividendWhenNothingWasPaidInTheLastYear() throws Exception {
        var node = new ObjectMapper().readTree("""
                {
                  "chart": {
                    "result": [{
                      "meta": { "regularMarketPrice": 758.55 },
                      "events": {
                        "dividends": {
                          "1758240000": { "amount": 2, "date": 1758240000 }
                        }
                      }
                    }]
                  }
                }
                """);
        Map<String, Object> quote = service.mapDividends(
                node,
                java.time.Instant.parse("2026-12-13T00:00:00Z"));
        assertThat(quote.get("dividendYield")).isNull();
        assertThat(quote.get("lastDividendDate")).isEqualTo("2025-09-19");
        assertThat(quote.get("lastDividendAmount")).isEqualTo(2.0);
    }

    @Test
    void returnsTheSavedChartWhenYahooFails() {
        String body = """
                {"chart":{"result":[{
                  "timestamp":[1704067200,1704153600],
                  "indicators":{
                    "quote":[{"open":[100,101],"high":[102,103],"low":[99,100],"close":[101,102],"volume":[1000,1100]}],
                    "adjclose":[{"adjclose":[101,102]}]
                  }
                }]}}
                """;
        service.useFetcherForTest(uri -> body);
        YahooChartService.ChartRead live = service.bars("CAMS", 260);
        assertThat(live.fromCache()).isFalse();
        assertThat(live.bars()).hasSize(2);
        assertThat(responses.recall(WebResponseStore.chart("CAMS.NS", 260), new TypeReference<List<Map<String, Object>>>() {}))
                .isPresent();

        service.clearMemoryForTest();
        service.useFetcherForTest(uri -> {
            throw new IllegalStateException("Yahoo chart HTTP 500");
        });

        YahooChartService.ChartRead saved = service.bars("CAMS", 260);
        assertThat(saved.fromCache()).isTrue();
        assertThat(saved.bars()).hasSize(2);
        assertThat(saved.bars().get(1).get("close")).isEqualTo(102.0);
    }

    @Test
    void returnsTheSavedQuoteWhenYahooFails() {
        String summary = """
                {"quoteSummary":{"result":[{"summaryDetail":{
                  "trailingAnnualDividendYield":{"raw":0.02},
                  "trailingAnnualDividendRate":{"raw":18.0},
                  "exDividendDate":{"raw":1704067200}
                }}]}}
                """;
        service.useFetcherForTest(uri -> {
            if (uri.toString().contains("quoteSummary")) return summary;
            throw new IllegalStateException("Yahoo chart HTTP 500");
        });
        Map<String, Object> live = service.quote("INFY");
        assertThat(live.get("fromCache")).isNull();
        assertThat(live.get("dividendPerShare")).isEqualTo(18.0);
        assertThat(responses.recall(WebResponseStore.quote("INFY"), new TypeReference<Map<String, Object>>() {}))
                .isPresent();

        service.clearMemoryForTest();
        service.useFetcherForTest(uri -> {
            throw new IllegalStateException("Yahoo quote HTTP 429");
        });

        Map<String, Object> saved = service.quote("INFY");
        assertThat(saved.get("fromCache")).isEqualTo(true);
        assertThat(saved.get("dividendPerShare")).isEqualTo(18.0);
        assertThat(saved.get("dividendYield")).isEqualTo(0.02);
    }
}

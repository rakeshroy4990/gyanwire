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

    @Test
    void keepsSparseProviderSnapshotWithUsefulMarketContext() throws Exception {
        var mapper = new ObjectMapper();
        var payload = mapper.readTree("""
                {"quoteSummary":{"result":[{"quoteType":{"longName":"Fixture insurer"},
                "assetProfile":{"industry":"Insurance - Life"},"defaultKeyStatistics":{"priceToBook":{"raw":2.1}},
                "summaryDetail":{"dividendYield":{"raw":0.02}}}]}}
                """);
        var row = service.mapFundamentals(payload, "FIX");
        assertThat(row).containsEntry("pb",2.1).containsEntry("dividend_yield_pct",2.0);
        assertThat(row.get("as_of_date")).isNull();
        assertThat(row.get("published_at")).isNull();
        row.put("fetchedAt", java.time.Instant.now().toString());
        assertThat(YahooChartService.isUsableSavedFundamentals(row)).isTrue();
        assertThatThrownBy(() -> service.mapFundamentals(mapper.readTree("""
                {"quoteSummary":{"result":[{"quoteType":{"longName":"Identity only"}}]}}
                """), "FIX")).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void exactTrailingDividendUsesOnlySelectedListingAndRollingEvents() throws Exception {
        ObjectMapper mapper = new ObjectMapper();
        YahooChartService service = new YahooChartService(mapper, new MemoryWebResponseStore());
        var now = java.time.Instant.parse("2026-12-29T12:00:00Z");
        long end = now.getEpochSecond(), cutoff = end - 365L * 86400;
        var root = mapper.readTree("""
                {"chart":{"result":[{"meta":{"symbol":"CAMS.NS","currency":"INR","regularMarketPrice":700},
                "timestamp":[%d,%d],"events":{"dividends":{
                "a":{"date":%d,"amount":9},"b":{"date":%d,"amount":3},
                "old":{"date":%d,"amount":100},"future":{"date":%d,"amount":100}}}}]}}
                """.formatted(cutoff, end-86400, cutoff+86400, end-86400, cutoff-86400, end+86400));
        var quote = service.mapTrailingDividendQuote(root,"CAMS.NS",now);
        assertThat(quote).containsEntry("dividendPerShare",12.0).containsEntry("providerSymbol","CAMS.NS")
                .containsEntry("dividendBasis","TRAILING_365_DAY_EVENTS");
        assertThatThrownBy(()->service.mapTrailingDividendQuote(root,"CAMS.BO",now)).isInstanceOf(IllegalStateException.class);
        var chart = (com.fasterxml.jackson.databind.node.ObjectNode) root.path("chart").path("result").path(0);
        chart.remove("events");
        assertThat(service.mapTrailingDividendQuote(root,"CAMS.NS",now)).containsEntry("dividendPerShare",0.0);
        chart.remove("timestamp");
        assertThatThrownBy(()->service.mapTrailingDividendQuote(root,"CAMS.NS",now)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void annualGrowthUsesDatedFiscalStatementsAndRefusesNegativeBases() throws Exception {
        var root = new ObjectMapper().readTree("""
                {"timeseries":{"result":[
                  {"meta":{"type":["annualDilutedEPS"]},"annualDilutedEPS":[
                    {"asOfDate":"2025-03-31","periodType":"12M","currencyCode":"INR","reportedValue":{"raw":20}},
                    {"asOfDate":"2022-03-31","periodType":"12M","currencyCode":"INR","reportedValue":{"raw":10}},
                    {"asOfDate":"2024-03-31","periodType":"12M","currencyCode":"INR","reportedValue":{"raw":16}},
                    {"asOfDate":"2020-03-31","periodType":"12M","currencyCode":"INR","reportedValue":{"raw":5}},
                    {"asOfDate":"2025-06-30","periodType":"3M","currencyCode":"INR","reportedValue":{"raw":100}}
                  ]},
                  {"meta":{"type":["annualNetIncome"]},"annualNetIncome":[
                    {"asOfDate":"2025-03-31","periodType":"12M","currencyCode":"INR","reportedValue":{"raw":10}},
                    {"asOfDate":"2022-03-31","periodType":"12M","currencyCode":"INR","reportedValue":{"raw":-5}}
                  ]},
                  {"meta":{"type":["annualTotalRevenue"]},"annualTotalRevenue":[
                    {"asOfDate":"2025-03-31","periodType":"12M","currencyCode":"INR","reportedValue":{"raw":100}},
                    {"asOfDate":"2022-03-31","periodType":"12M","currencyCode":"USD","reportedValue":{"raw":50}}
                  ]}
                ]}}
                """);
        Map<String, Object> result = new java.util.LinkedHashMap<>();
        YahooChartService.mapAnnualTimeSeries(root, result);
        assertThat(result).containsEntry("growth_eps_1y_pct", 25.0)
                .containsEntry("growth_eps_3y_pct", 25.99)
                .containsEntry("growth_eps_5y_pct", 31.95)
                .doesNotContainKeys("growth_profit_3y_pct", "growth_revenue_3y_pct");
        Map<?, ?> evidence = (Map<?, ?>) result.get("metricEvidence");
        Map<?, ?> eps = (Map<?, ?>) evidence.get("growth_eps_3y_pct");
        assertThat(eps.get("period")).isEqualTo("2025-03-31");
        assertThat(eps.get("comparisonPeriod")).isEqualTo("2022-03-31");
        assertThat(eps.get("publishedAt")).isNull();
    }

    @Test
    void separatesSplitBasisFromDividendAdjustedHistoryAndReconstructsPreSplitQuotes() throws Exception {
        var result = new ObjectMapper().readTree("""
                {"timestamp":[1704067200,1704153600,1704240000],
                 "events":{"splits":{"1704153600":{"date":1704153600,"numerator":2,"denominator":1}}},
                 "indicators":{"quote":[{"open":[48,49,50],"high":[51,52,53],
                   "low":[47,48,49],"close":[50,51,52],"volume":[100,100,100]}],
                   "adjclose":[{"adjclose":[48,49,52]}]}}
                """);
        var bars = service.mapBars(result);
        assertThat(bars.get(0)).containsEntry("rawClose", 100.0).containsEntry("splitAdjustedClose", 50.0)
                .containsEntry("close", 48.0).containsEntry("high", 102.0);
        assertThat(bars.get(1)).containsEntry("rawClose", 51.0).containsEntry("splitAdjustedClose", 51.0)
                .containsEntry("close", 49.0);
    }

    private final MemoryWebResponseStore responses = new MemoryWebResponseStore();
    private final YahooChartService service = new YahooChartService(new ObjectMapper(), responses);

    @Test
    void interpretsRetryAfterSecondsAndDatesAndDefaultsForInvalidHeaders() {
        var now = java.time.Instant.parse("2026-12-26T06:30:00Z");
        assertThat(YahooChartService.retryAfter("120", now)).isEqualTo(now.plusSeconds(120));
        assertThat(YahooChartService.retryAfter("Sat, 26 Dec 2026 06:31:30 GMT", now))
                .isEqualTo(now.plusSeconds(90));
        assertThat(YahooChartService.retryAfter("unknown", now)).isEqualTo(now.plusSeconds(60));
    }

    @Test
    void readsFreshDurableChartAndQuoteBeforeContactingProvider() {
        var full = java.util.stream.IntStream.range(0, 250)
                .mapToObj(i -> Map.<String,Object>of("date",java.time.LocalDate.of(2025,1,1).plusDays(i*2L).toString(),"close",1200))
                .toList();
        responses.remember(WebResponseStore.chart("INFY.NS", 3650), full);
        responses.remember(WebResponseStore.quote("INFY"), Map.of("providerSymbol", "INFY.NS", "dividendPerShare", 12));
        var freshStore = new WebResponseStore() {
            @Override public void remember(String key, Object payload) {
                throw new AssertionError("Fresh data should not require a write");
            }
            @Override public <T> java.util.Optional<T> recall(String key, TypeReference<T> type) {
                return responses.recall(key, type);
            }
            @Override public <T> java.util.Optional<T> recallFresh(
                    String key, TypeReference<T> type, java.time.Duration maxAge) {
                return responses.recall(key, type);
            }
        };
        var reader = new YahooChartService(new ObjectMapper(), freshStore);
        reader.useFetcherForTest(uri -> { throw new AssertionError("Provider called on a cache hit"); });
        assertThat(reader.bars("INFY", 3650).bars()).containsExactlyElementsOf(full);
        assertThat(reader.quote("INFY")).containsEntry("dividendPerShare", 12);
    }

    private static String chartPayload(String symbol, int count, int stepDays) {
        var mapper = new ObjectMapper();
        var root = mapper.createObjectNode();
        var result = root.putObject("chart").putArray("result").addObject();
        result.putObject("meta").put("symbol",symbol);
        var ts = result.putArray("timestamp");
        var indicators = result.putObject("indicators");
        var quote = indicators.putArray("quote").addObject();
        var close=quote.putArray("close");
        var adjusted=indicators.putArray("adjclose").addObject().putArray("adjclose");
        var end=java.time.LocalDate.of(2026,12,30);
        for (int i=0;i<count;i++) {
            ts.add(end.minusDays((count-1L-i)*stepDays).atStartOfDay(java.time.ZoneOffset.UTC).toEpochSecond());
            close.add(100+i*0.01); adjusted.add(100+i*0.01);
        }
        return root.toString();
    }

    @Test void shortLongWindowCacheTriggersExactDateRecoveryAndDoesNotReuseShortCopy() {
        var shortBars = java.util.stream.IntStream.range(0,32)
                .mapToObj(i -> Map.<String,Object>of("date",java.time.LocalDate.of(2026,11,29).plusDays(i).toString(),"close",100))
                .toList();
        responses.remember(WebResponseStore.chart("FIX.BO",3650),shortBars);
        var calls=new java.util.ArrayList<java.net.URI>();
        service.useFetcherForTest(uri -> {
            calls.add(uri);
            return uri.getQuery().contains("period1=") ? chartPayload("FIX.BO",250,2) : chartPayload("FIX.BO",32,1);
        });
        var repaired=service.bars("FIX.BO",3650);
        assertThat(repaired.bars()).hasSize(250);
        assertThat(calls).hasSize(2).allMatch(uri -> uri.getPath().endsWith("FIX.BO"));
        assertThat(service.bars("FIX.BO",3650).bars()).hasSize(250);
        assertThat(calls).hasSize(2);
    }

    @Test void shortProviderRefreshCannotOverwriteLongerRecentExactSeries() {
        var old = java.util.stream.IntStream.range(0,250)
                .mapToObj(i -> Map.<String,Object>of("date",java.time.LocalDate.of(2026,12,24).minusDays((249-i)*2L).toString(),"close",100))
                .toList();
        // Existing durable copy is not fresh, but still economically useful.
        WebResponseStore store=new WebResponseStore() {
            @Override public void remember(String key,Object body) { throw new AssertionError("Long history overwritten"); }
            @Override public <T> java.util.Optional<T> recall(String key,TypeReference<T> type) {
                return java.util.Optional.of(new ObjectMapper().convertValue(old,type));
            }
        };
        var reader=new YahooChartService(new ObjectMapper(),store);
        reader.useFetcherForTest(uri -> chartPayload("FIX.NS",32,1));
        assertThat(reader.bars("FIX.NS",3650).bars()).hasSize(250);
    }

    @Test void refusesMismatchedVenueWhenRepairingHistory() {
        service.useFetcherForTest(uri -> chartPayload("FIX.NS",250,2));
        assertThatThrownBy(() -> service.bars("FIX.BO",3650)).hasMessageContaining("listing mismatch");
    }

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
        assertThat(bars.get(0).get("high")).isEqualTo(102.0);
        assertThat(bars.get(0).get("low")).isEqualTo(99.0);
        assertThat(bars.get(1).get("date")).isEqualTo("2024-01-02");
        assertThat(bars.get(1).get("high")).isEqualTo(103.0);
        assertThat(bars.get(1).get("low")).isEqualTo(100.0);
    }

    @Test
    void keepsTradedHighAndLowWhenAdjustedCloseDiffers() throws Exception {
        var node = new ObjectMapper().readTree("""
                {
                  "timestamp": [1704067200],
                  "indicators": {
                    "quote": [{
                      "open": [1081.90],
                      "high": [1084.00],
                      "low": [1072.00],
                      "close": [1073.20],
                      "volume": [1000]
                    }],
                    "adjclose": [{ "adjclose": [1067.87] }]
                  }
                }
                """);
        List<Map<String, Object>> bars = service.mapBars(node);
        assertThat(bars).hasSize(1);
        assertThat(bars.get(0).get("high")).isEqualTo(1084.00);
        assertThat(bars.get(0).get("low")).isEqualTo(1072.00);
        assertThat(bars.get(0).get("rawClose")).isEqualTo(1073.20);
        assertThat(bars.get(0).get("close")).isEqualTo(1067.87);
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
    void freshExecutionQuoteNeverUsesStoredPricesOrSwitchesVenue() {
        var full = java.util.stream.IntStream.range(0, 250)
                .mapToObj(i -> Map.<String,Object>of("date",java.time.LocalDate.of(2025,1,1).plusDays(i*2L).toString(),"close",1200))
                .toList();
        responses.remember(WebResponseStore.chart("INFY.NS", 3650), full);
        var calls = new java.util.ArrayList<String>();
        service.useFetcherForTest(uri -> {
            calls.add(uri.toString());
            return """
                {"chart":{"result":[{"meta":{"symbol":"INFY.NS","currency":"INR",
                "regularMarketPrice":1234.5,"regularMarketTime":1765454400},
                "indicators":{"quote":[{"close":[999]}]}}]}}
                """;
        });
        assertThat(service.currentQuote("INFY.NS").price()).isEqualTo(1234.5);
        assertThat(service.currentQuote("INFY.NS").price()).isEqualTo(1234.5);
        assertThat(service.currentQuote("INFY.BO")).isNull();
        assertThat(calls).hasSize(3);
        assertThat(calls.get(2)).contains("INFY.BO");
        service.useFetcherForTest(uri -> { throw new IllegalStateException("offline"); });
        assertThat(service.currentQuote("INFY.NS")).isNull();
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
                          "1789084800": { "amount": 4, "date": 1789084800 },
                          "1798761600": { "amount": 9, "date": 1798761600 }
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
    void readsTrailingCashFromHistoryWhenSummaryOnlyProvidesYield() {
        service.useFetcherForTest(uri -> {
            if (uri.toString().contains("quoteSummary")) {
                return "{\"quoteSummary\":{\"result\":[{\"summaryDetail\":{\"trailingAnnualDividendYield\":{\"raw\":0.02}}}]}}";
            }
            long paidOn = java.time.Instant.now().minus(java.time.Duration.ofDays(30)).getEpochSecond();
            return """
                    {"chart":{"result":[{"meta":{"regularMarketPrice":900},
                      "events":{"dividends":{"payment":{"amount":18,"date":%d}}}}]}}
                    """.formatted(paidOn);
        });
        assertThat(service.quote("INFY").get("dividendPerShare")).isEqualTo(18.0);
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

    @Test
    void mapsLiveFundamentalsToLakeKeys() throws Exception {
        var node = new ObjectMapper().readTree("""
                {"quoteSummary":{"result":[{
                  "quoteType":{"longName":"State Bank of India","shortName":"SBI"},
                  "assetProfile":{"sectorDisp":"Financial Services"},
                  "financialData":{
                    "totalRevenue":{"raw":3924424130560},
                    "revenueGrowth":{"raw":0.078},
                    "returnOnEquity":{"raw":0.14672},
                    "operatingMargins":{"raw":0.30254},
                    "totalDebt":{"raw":7412907507712}
                  },
                  "defaultKeyStatistics":{
                    "bookValue":{"raw":727.558},
                    "sharesOutstanding":{"raw":9230617586},
                    "heldPercentInsiders":{"raw":0.57293},
                    "mostRecentQuarter":{"raw":1790726400}
                  },
                  "summaryDetail":{"dividendYield":{"raw":0.0159}}
                }]}}
                """);
        Map<String, Object> f = service.mapFundamentals(node, "SBIN");
        assertThat(f.get("symbol")).isEqualTo("SBIN");
        assertThat(f.get("company_name")).isEqualTo("State Bank of India");
        assertThat((Double) f.get("ttm_revenue_cr")).isCloseTo(392442.41, org.assertj.core.data.Offset.offset(0.01));
        assertThat((Double) f.get("revenue_yoy_pct")).isCloseTo(7.8, org.assertj.core.data.Offset.offset(0.01));
        assertThat((Double) f.get("roe_pct")).isCloseTo(14.67, org.assertj.core.data.Offset.offset(0.01));
        assertThat((Double) f.get("opm_pct")).isCloseTo(30.25, org.assertj.core.data.Offset.offset(0.01));
        assertThat((Double) f.get("debt_to_equity")).isCloseTo(1.10, org.assertj.core.data.Offset.offset(0.01));
        assertThat((Double) f.get("promoter_holding_pct")).isCloseTo(57.29, org.assertj.core.data.Offset.offset(0.01));
        assertThat((Double) f.get("dividend_yield_pct")).isCloseTo(1.59, org.assertj.core.data.Offset.offset(0.01));
        assertThat(String.valueOf(f.get("as_of_date"))).matches("\\d{4}-\\d{2}-\\d{2}");
    }

    @Test
    void mapsZeroTotalDebtToZeroDebtToEquity() throws Exception {
        var node = new ObjectMapper().readTree("""
                {"quoteSummary":{"result":[{
                  "quoteType":{"longName":"Life Insurance Corporation of India"},
                  "assetProfile":{"sectorDisp":"Financial Services","industry":"Insurance - Life"},
                  "financialData":{
                    "financialCurrency":"INR",
                    "totalRevenue":{"raw":10202011140096},
                    "returnOnEquity":{"raw":0.40567},
                    "operatingMargins":{"raw":0.06723},
                    "totalDebt":{"raw":0},
                    "currentRatio":{"raw":6.601},
                    "quickRatio":{"raw":1.853}
                  },
                  "defaultKeyStatistics":{
                    "bookValue":{"raw":133.386},
                    "sharesOutstanding":{"raw":6324997701},
                    "heldPercentInsiders":{"raw":0.89999}
                  },
                  "summaryDetail":{"dividendYield":{"raw":0.0249}}
                }]}}
                """);
        Map<String, Object> f = service.mapFundamentals(node, "LICI");
        assertThat((Double) f.get("debt_to_equity")).isEqualTo(0.0);
        assertThat(f.get("industry")).isEqualTo("Insurance - Life");
        assertThat((Double) f.get("current_ratio")).isCloseTo(6.601, org.assertj.core.data.Offset.offset(0.001));
        assertThat(f.get("fundamentals_map_version")).isEqualTo(5);
        assertThat(f.get("inorganic_ma_flag")).isNull();
    }

    @Test
    void mapsValuationAndStatementDerivedBuyFields() throws Exception {
        var node = new ObjectMapper().readTree("""
                {"quoteSummary":{"result":[{
                  "quoteType":{"longName":"Infosys"},
                  "assetProfile":{"sectorDisp":"Information Technology"},
                  "financialData":{
                    "totalRevenue":{"raw":1500000000000},
                    "revenueGrowth":{"raw":0.12},
                    "returnOnEquity":{"raw":0.24},
                    "operatingMargins":{"raw":0.22},
                    "currentRatio":{"raw":2.1},
                    "quickRatio":{"raw":1.6},
                    "operatingCashflow":{"raw":220000000000},
                    "freeCashflow":{"raw":180000000000},
                    "earningsGrowth":{"raw":0.08},
                    "profitMargins":{"raw":0.18},
                    "returnOnAssets":{"raw":0.11}
                  },
                  "defaultKeyStatistics":{
                    "bookValue":{"raw":250},
                    "sharesOutstanding":{"raw":4000000000},
                    "priceToBook":{"raw":6.2},
                    "trailingEps":{"raw":62.5},
                    "pegRatio":{"raw":1.2},
                    "enterpriseToEbitda":{"raw":16.4}
                  },
                  "summaryDetail":{
                    "dividendYield":{"raw":0.014},
                    "trailingPE":{"raw":22.4}
                  },
                  "incomeStatementHistory":{"incomeStatementHistory":[
                    {"totalRevenue":{"raw":1500000000000},"ebit":{"raw":330000000000},"interestExpense":{"raw":15000000000},"netIncome":{"raw":210000000000},"incomeBeforeTax":{"raw":280000000000},"totalOtherIncomeExpenseNet":{"raw":20000000000}},
                    {"totalRevenue":{"raw":1300000000000},"netIncome":{"raw":190000000000}}
                  ]},
                  "balanceSheetHistory":{"balanceSheetStatements":[
                    {"netReceivables":{"raw":200000000000},"inventory":{"raw":10000000000},"accountsPayable":{"raw":80000000000},"totalStockholderEquity":{"raw":900000000000}},
                    {"netReceivables":{"raw":150000000000},"inventory":{"raw":8000000000},"accountsPayable":{"raw":70000000000},"totalStockholderEquity":{"raw":820000000000}}
                  ]},
                  "cashflowStatementHistory":{"cashflowStatements":[
                    {"totalCashFromOperatingActivities":{"raw":220000000000}}
                  ]}
                }]}}
                """);
        Map<String, Object> f = service.mapFundamentals(node, "INFY");
        assertThat((Double) f.get("pe")).isCloseTo(22.4, org.assertj.core.data.Offset.offset(0.01));
        assertThat((Double) f.get("pb")).isCloseTo(6.2, org.assertj.core.data.Offset.offset(0.01));
        assertThat((Double) f.get("interest_coverage")).isCloseTo(22.0, org.assertj.core.data.Offset.offset(0.05));
        assertThat((Double) f.get("working_capital_days")).isNotNull();
        assertThat((Double) f.get("working_capital_days_prior")).isNotNull();
        assertThat((Double) f.get("cfo_to_pat")).isCloseTo(220.0 / 210.0, org.assertj.core.data.Offset.offset(0.02));
        assertThat((Double) f.get("net_income")).isCloseTo(21000.0, org.assertj.core.data.Offset.offset(0.01));
        assertThat((Double) f.get("profit_before_tax")).isCloseTo(28000.0, org.assertj.core.data.Offset.offset(0.01));
        assertThat((Double) f.get("other_income")).isCloseTo(2000.0, org.assertj.core.data.Offset.offset(0.01));
        assertThat((Double) f.get("net_worth")).isCloseTo(90000.0, org.assertj.core.data.Offset.offset(0.01));
        assertThat(f.get("isFinancial")).isEqualTo(false);
        assertThat(f.get("financial_currency")).isEqualTo("INR");
        assertThat(f.get("fundamentals_map_version")).isEqualTo(5);
        assertThat(f.containsKey("inorganic_ma_flag")).isFalse();
    }

    @Test
    void ignoresUsdFinancialDataAmountsWhenMappingIndianStatements() throws Exception {
        var node = new ObjectMapper().readTree("""
                {"quoteSummary":{"result":[{
                  "quoteType":{"longName":"Infosys"},
                  "assetProfile":{"sectorDisp":"Technology"},
                  "financialData":{
                    "financialCurrency":"USD",
                    "totalRevenue":{"raw":20366999552},
                    "revenueGrowth":{"raw":0.014},
                    "returnOnEquity":{"raw":0.2995},
                    "operatingMargins":{"raw":0.2228},
                    "operatingCashflow":{"raw":3948999936},
                    "freeCashflow":{"raw":3300624896},
                    "currentRatio":{"raw":1.974},
                    "quickRatio":{"raw":1.724},
                    "totalDebt":{"raw":890000000},
                    "debtToEquity":{"raw":8.567}
                  },
                  "defaultKeyStatistics":{
                    "priceToBook":{"raw":4.5},
                    "enterpriseToEbitda":{"raw":895.37},
                    "trailingEps":{"raw":75.1},
                    "bookValue":{"raw":240.59},
                    "sharesOutstanding":{"raw":4050660035},
                    "debtToEquity":{"raw":8.567}
                  },
                  "summaryDetail":{"trailingPE":{"raw":14.43}},
                  "incomeStatementHistory":{"incomeStatementHistory":[
                    {"totalRevenue":{"raw":1786500000000},"netIncome":{"raw":294400000000},"ebit":{"raw":0}}
                  ]},
                  "balanceSheetHistory":{"balanceSheetStatements":[{"endDate":{"raw":1774915200}}]},
                  "cashflowStatementHistory":{"cashflowStatements":[{"netIncome":{"raw":294400000000}}]}
                }]}}
                """);
        Map<String, Object> f = service.mapFundamentals(node, "INFY");
        assertThat(f.get("financial_currency")).isEqualTo("USD");
        assertThat((Double) f.get("ttm_revenue_cr")).isCloseTo(178650.0, org.assertj.core.data.Offset.offset(0.1));
        assertThat(f.get("operating_cashflow")).isNull();
        assertThat(f.get("cfo_to_pat")).isNull();
        assertThat(f.get("ev_ebitda")).isNull();
        assertThat((Double) f.get("pe")).isCloseTo(14.43, org.assertj.core.data.Offset.offset(0.01));
        assertThat((Double) f.get("current_ratio")).isCloseTo(1.974, org.assertj.core.data.Offset.offset(0.001));
        assertThat((Double) f.get("debt_to_equity")).isCloseTo(0.09, org.assertj.core.data.Offset.offset(0.01));
        assertThat((Double) f.get("net_income")).isCloseTo(29440.0, org.assertj.core.data.Offset.offset(0.01));
    }

    @Test
    void skipsTtmCashConversionWhenAnnualCashflowStatementHasNoOperatingCash() throws Exception {
        var node = new ObjectMapper().readTree("""
                {"quoteSummary":{"result":[{
                  "quoteType":{"longName":"ICICI Bank"},
                  "assetProfile":{"sectorDisp":"Financial Services"},
                  "financialData":{
                    "financialCurrency":"INR",
                    "totalRevenue":{"raw":2121214853120},
                    "revenueGrowth":{"raw":0.158},
                    "returnOnEquity":{"raw":0.1649},
                    "operatingMargins":{"raw":0.2995},
                    "operatingCashflow":{"raw":-3655060160512}
                  },
                  "defaultKeyStatistics":{"priceToBook":{"raw":3.0}},
                  "summaryDetail":{"trailingPE":{"raw":20.0}},
                  "incomeStatementHistory":{"incomeStatementHistory":[
                    {"totalRevenue":{"raw":1188328200000},"netIncome":{"raw":501466400000},"ebit":{"raw":0}}
                  ]},
                  "balanceSheetHistory":{"balanceSheetStatements":[{"endDate":{"raw":1774915200}}]},
                  "cashflowStatementHistory":{"cashflowStatements":[{"netIncome":{"raw":501466400000}}]}
                }]}}
                """);
        Map<String, Object> f = service.mapFundamentals(node, "ICICIBANK");
        assertThat((Double) f.get("net_income")).isCloseTo(50146.64, org.assertj.core.data.Offset.offset(0.01));
        assertThat(f.get("cfo_to_pat")).isNull();
        assertThat(f.get("other_income")).isNull();
        assertThat(f.get("profit_before_tax")).isNull();
        assertThat(f.get("net_worth")).isNull();
    }

    @Test
    void treatsFreshCachedFundamentalsWithoutCurrentMappingAsIncomplete() {
        responses.remember("/api/analytics/fundamentals?symbol=INFY", Map.of(
                "symbol", "INFY",
                "ttm_revenue_cr", 2036.7,
                "revenue_yoy_pct", 1.4,
                "pe", 14.4,
                "pb", 4.5,
                "cfo_to_pat", 0.01,
                "financial_currency", "USD",
                "fetchedAt", java.time.Instant.now().toString()));
        String summary = """
                {"quoteSummary":{"result":[{
                  "quoteType":{"longName":"Infosys"},
                  "financialData":{
                    "financialCurrency":"USD",
                    "totalRevenue":{"raw":20366999552},
                    "revenueGrowth":{"raw":0.014},
                    "returnOnEquity":{"raw":0.30}
                  },
                  "defaultKeyStatistics":{"priceToBook":{"raw":4.5}},
                  "summaryDetail":{"trailingPE":{"raw":14.4}},
                  "incomeStatementHistory":{"incomeStatementHistory":[
                    {"totalRevenue":{"raw":1786500000000},"netIncome":{"raw":294400000000}}
                  ]}
                }]}}
                """;
        service.useFetcherForTest(new YahooChartService.RemoteGet() {
            @Override
            public String body(java.net.URI uri) {
                return fetch(uri, null).body();
            }

            @Override
            public YahooChartService.Fetched fetch(java.net.URI uri, String cookie) {
                String url = uri.toString();
                if (url.contains("fc.yahoo.com")) return new YahooChartService.Fetched("", "A3=testcookie");
                if (url.contains("getcrumb")) return new YahooChartService.Fetched("crumb123", null);
                if (url.contains("quoteSummary")) return new YahooChartService.Fetched(summary, null);
                throw new IllegalStateException("unexpected url " + url);
            }
        });
        Map<String, Object> live = service.fundamentals("INFY");
        assertThat((Double) live.get("ttm_revenue_cr")).isCloseTo(178650.0, org.assertj.core.data.Offset.offset(0.1));
        assertThat(live.get("cfo_to_pat")).isNull();
    }

    @Test
    void fetchesFundamentalsWithCookieCrumbAndCachesForADay() {
        String summary = """
                {"quoteSummary":{"result":[{
                  "quoteType":{"longName":"State Bank of India"},
                  "financialData":{
                    "totalRevenue":{"raw":3924424130560},
                    "revenueGrowth":{"raw":0.078},
                    "returnOnEquity":{"raw":0.14672},
                    "operatingMargins":{"raw":0.30254}
                  },
                  "defaultKeyStatistics":{},
                  "summaryDetail":{}
                }]}}
                """;
        java.util.concurrent.atomic.AtomicInteger summaryCalls = new java.util.concurrent.atomic.AtomicInteger();
        service.useFetcherForTest(new YahooChartService.RemoteGet() {
            @Override
            public String body(java.net.URI uri) {
                throw new IllegalStateException("body() must not be used for the crumb flow");
            }

            @Override
            public YahooChartService.Fetched fetch(java.net.URI uri, String cookie) {
                String url = uri.toString();
                if (url.contains("fc.yahoo.com")) {
                    return new YahooChartService.Fetched("", "A3=testcookie");
                }
                if (url.contains("getcrumb")) {
                    assertThat(cookie).isEqualTo("A3=testcookie");
                    return new YahooChartService.Fetched("crumb123", null);
                }
                if (url.contains("quoteSummary")) {
                    assertThat(cookie).isEqualTo("A3=testcookie");
                    assertThat(url).contains("crumb=crumb123");
                    summaryCalls.incrementAndGet();
                    return new YahooChartService.Fetched(summary, null);
                }
                throw new IllegalStateException("unexpected url " + url);
            }
        });

        Map<String, Object> first = service.fundamentals("SBIN");
        assertThat(first.get("symbol")).isEqualTo("SBIN");
        assertThat((Double) first.get("revenue_yoy_pct")).isCloseTo(7.8, org.assertj.core.data.Offset.offset(0.01));

        Map<String, Object> second = service.fundamentals("sbin");
        assertThat(second).isSameAs(first);
        assertThat(summaryCalls.get()).isEqualTo(1);
    }

    @Test
    void readsFreshFundamentalsFromDbWithoutCallingYahooAfterRestart() {
        String summary = """
                {"quoteSummary":{"result":[{
                  "quoteType":{"longName":"State Bank of India"},
                  "financialData":{"totalRevenue":{"raw":3924424130560},"revenueGrowth":{"raw":0.078}},
                  "defaultKeyStatistics":{"priceToBook":{"raw":1.8}},
                  "summaryDetail":{"trailingPE":{"raw":12.4}}
                }]}}
                """;
        service.useFetcherForTest(new YahooChartService.RemoteGet() {
            @Override
            public String body(java.net.URI uri) {
                return fetch(uri, null).body();
            }

            @Override
            public YahooChartService.Fetched fetch(java.net.URI uri, String cookie) {
                String url = uri.toString();
                if (url.contains("fc.yahoo.com")) return new YahooChartService.Fetched("", "A3=testcookie");
                if (url.contains("getcrumb")) return new YahooChartService.Fetched("crumb123", null);
                if (url.contains("quoteSummary")) return new YahooChartService.Fetched(summary, null);
                throw new IllegalStateException("unexpected url " + url);
            }
        });
        Map<String, Object> live = service.fundamentals("SBIN");
        assertThat(live.get("fetchedAt")).isNotNull();

        // Simulate server restart: clear in-memory cache and fail any outbound Yahoo call
        service.clearMemoryForTest();
        service.useFetcherForTest(uri -> {
            throw new AssertionError("Should not call Yahoo when fresh DB copy exists");
        });

        Map<String, Object> fromDb = service.fundamentals("SBIN");
        assertThat((Double) fromDb.get("revenue_yoy_pct")).isCloseTo(7.8, org.assertj.core.data.Offset.offset(0.01));
    }

    @Test
    @SuppressWarnings("unchecked")
    void standingPeerMissesWriteThroughAndAreReusedByNewProviderInstance() {
        var catalog = org.mockito.Mockito.mock(com.gyanwire.analytics.duckdb.LakeCatalogRepository.class);
        org.mockito.Mockito.when(catalog.findActiveDataset(org.mockito.ArgumentMatchers.anyString()))
                .thenReturn(java.util.Optional.empty());
        org.mockito.Mockito.when(catalog.findVerifiedDataset(org.mockito.ArgumentMatchers.anyString()))
                .thenReturn(java.util.Optional.empty());
        var provider = (org.springframework.beans.factory.ObjectProvider<YahooChartService>)
                org.mockito.Mockito.mock(org.springframework.beans.factory.ObjectProvider.class);
        org.mockito.Mockito.when(provider.getIfAvailable()).thenReturn(service);
        var market = new com.gyanwire.analytics.market.MarketAnalyticsService(null, null, catalog, null, null, provider, null) {
            @Override public List<String> listVerifiedSymbols() { return List.of(); }
        };
        String summary = """
                {"quoteSummary":{"result":[{
                  "assetProfile":{"sector":"Chemicals","industry":"Specialty Chemicals"},
                  "financialData":{"totalRevenue":{"raw":10000000000},"revenueGrowth":{"raw":0.12}},
                  "defaultKeyStatistics":{"priceToBook":{"raw":1.8}},
                  "summaryDetail":{"trailingPE":{"raw":12.4}}
                }]}}
                """;
        var quoteSummaryCalls = new java.util.concurrent.atomic.AtomicInteger();
        service.useFetcherForTest(new YahooChartService.RemoteGet() {
            @Override public String body(java.net.URI uri) { return fetch(uri, null).body(); }
            @Override public YahooChartService.Fetched fetch(java.net.URI uri, String cookie) {
                String url = uri.toString();
                if (url.contains("fc.yahoo.com")) return new YahooChartService.Fetched("", "A3=testcookie");
                if (url.contains("getcrumb")) return new YahooChartService.Fetched("crumb123", null);
                if (url.contains("quoteSummary")) {
                    quoteSummaryCalls.incrementAndGet();
                    return new YahooChartService.Fetched(summary, null);
                }
                if (url.contains("fundamentals-timeseries")) return new YahooChartService.Fetched("{\"timeseries\":{\"result\":[]}}", null);
                throw new AssertionError("Unexpected provider request " + url);
            }
        });
        var references = List.of("PEERA", "PEERB", "PEERC", "PEERD");
        var initial = market.discoverStandingPeers("SELF", "Chemicals", references);
        assertThat(initial).extracting(row -> row.get("symbol")).containsExactly("PEERA", "PEERB", "PEERC");
        assertThat(quoteSummaryCalls.get()).isEqualTo(3);
        for (String symbol : references.subList(0, 3)) {
            assertThat(responses.recall("/api/analytics/fundamentals?symbol=" + symbol,
                    new TypeReference<Map<String, Object>>() {})).isPresent();
        }
        var restarted = new YahooChartService(new ObjectMapper(), responses);
        restarted.useFetcherForTest(uri -> { throw new AssertionError("Provider called on saved peer hit"); });
        org.mockito.Mockito.when(provider.getIfAvailable()).thenReturn(restarted);
        assertThat(market.discoverStandingPeers("SELF", "Chemicals", references))
                .extracting(row -> row.get("symbol")).containsExactly("PEERA", "PEERB", "PEERC");
    }

    @Test
    void reusesSavedGrowthSnapshotEvenWhenValuationDoesNotExist() {
        responses.remember("/api/analytics/fundamentals?symbol=CAMS", Map.of(
                "revenue_yoy_pct", 12.3, "roe_pct", 20.0, "financial_currency", "INR",
                "fundamentals_map_version", 5, "fetchedAt", java.time.Instant.now().toString()));
        var reader = new YahooChartService(new ObjectMapper(), responses);
        reader.useFetcherForTest(uri -> { throw new AssertionError("Fresh growth data is already stored"); });
        assertThat(reader.fundamentals("CAMS")).containsEntry("revenue_yoy_pct", 12.3);
    }

    @Test
    void servesSavedFundamentalsWhenLiveFetchFails() {
        // Seed a stale DB row (> 24h old)
        responses.remember("/api/analytics/fundamentals?symbol=SBIN", Map.of(
                "symbol", "SBIN",
                "ttm_revenue_cr", 392442.41,
                "revenue_yoy_pct", 7.8,
                "pe", 12.4,
                "pb", 1.8,
                "financial_currency", "INR",
                "fundamentals_map_version", 5,
                "fetchedAt", java.time.Instant.now().minus(java.time.Duration.ofDays(3)).toString()));

        service.clearMemoryForTest();
        service.useFetcherForTest(uri -> {
            throw new IllegalStateException("Yahoo HTTP 429");
        });

        Map<String, Object> saved = service.fundamentals("SBIN");
        assertThat(saved.get("fromCache")).isEqualTo(true);
        assertThat((Double) saved.get("revenue_yoy_pct")).isCloseTo(7.8, org.assertj.core.data.Offset.offset(0.01));
    }

    @Test
    void doesNotKeepServingAnOldFundamentalsMappingFromMemoryAfterYahooRecovers() {
        responses.remember("/api/analytics/fundamentals?symbol=HDFCBANK", Map.of(
                "symbol", "HDFCBANK",
                "ttm_revenue_cr", 295000.0,
                "revenue_yoy_pct", 22.8,
                "pe", 18.8,
                "pb", 2.18,
                "financial_currency", "INR",
                "fundamentals_map_version", 3,
                "inorganic_ma_flag", false,
                "fetchedAt", java.time.Instant.now().minus(java.time.Duration.ofDays(3)).toString()));
        service.clearMemoryForTest();
        service.useFetcherForTest(uri -> {
            throw new IllegalStateException("Yahoo HTTP 429");
        });
        try {
            service.fundamentals("HDFCBANK");
        } catch (RuntimeException ignored) {
            // Old mapping must not be treated as a usable Yahoo overlay.
        }

        String summary = """
                {"quoteSummary":{"result":[{
                  "quoteType":{"longName":"HDFC Bank"},
                  "assetProfile":{"sectorDisp":"Financial Services"},
                  "financialData":{
                    "financialCurrency":"INR",
                    "totalRevenue":{"raw":3019087300000},
                    "revenueGrowth":{"raw":0.808},
                    "returnOnEquity":{"raw":0.1101}
                  },
                  "defaultKeyStatistics":{"priceToBook":{"raw":2.18}},
                  "summaryDetail":{"trailingPE":{"raw":18.8}}
                }]}}
                """;
        service.useFetcherForTest(new YahooChartService.RemoteGet() {
            @Override
            public String body(java.net.URI uri) {
                return fetch(uri, null).body();
            }

            @Override
            public YahooChartService.Fetched fetch(java.net.URI uri, String cookie) {
                String url = uri.toString();
                if (url.contains("fc.yahoo.com")) return new YahooChartService.Fetched("", "A3=testcookie");
                if (url.contains("getcrumb")) return new YahooChartService.Fetched("crumb123", null);
                if (url.contains("quoteSummary")) return new YahooChartService.Fetched(summary, null);
                throw new IllegalStateException("unexpected url " + url);
            }
        });
        Map<String, Object> live = service.fundamentals("HDFCBANK");
        assertThat(live.get("fromCache")).isNull();
        assertThat(live.get("fundamentals_map_version")).isEqualTo(5);
        assertThat(live.get("inorganic_ma_flag")).isNull();
        assertThat((Double) live.get("revenue_yoy_pct")).isCloseTo(80.8, org.assertj.core.data.Offset.offset(0.01));
    }
    @Test
    void enrichesOldCoreSnapshotOnceWithoutAdvancingItsObservationDate() {
        var saved = Map.<String,Object>of("financial_currency","INR","fundamentals_map_version",5,
                "revenue_yoy_pct",12.3,"fetchedAt",java.time.Instant.now().minusSeconds(60).toString());
        responses.remember("/api/analytics/fundamentals?symbol=TEST", saved);
        var calls = new java.util.concurrent.atomic.AtomicInteger();
        service.useFetcherForTest(uri -> {
            calls.incrementAndGet();
            if (!uri.toString().contains("timeseries")) return "fixture";
            return """
              {"timeseries":{"result":[{"meta":{"type":["annualDilutedEPS"]},"annualDilutedEPS":[
                {"asOfDate":"2025-03-31","periodType":"12M","currencyCode":"INR","reportedValue":{"raw":20}},
                {"asOfDate":"2022-03-31","periodType":"12M","currencyCode":"INR","reportedValue":{"raw":10}}
              ]}]}}
              """;
        });
        assertThat(service.supplementAnnual("TEST",saved)).containsEntry("growth_eps_3y_pct",25.99)
                .containsEntry("fetchedAt",saved.get("fetchedAt")).containsEntry("revenue_yoy_pct",12.3);
        int first = calls.get();
        assertThat(service.supplementAnnual("TEST",saved)).containsEntry("growth_eps_3y_pct",25.99);
        assertThat(calls.get()).isEqualTo(first);
        assertThat(service.supplementAnnual("TEST.BO",saved)).doesNotContainKey("growth_eps_3y_pct");
    }

    @Test
    void failedAnnualSupplementKeepsCoreFacts() {
        var saved = Map.<String,Object>of("financial_currency","INR","fundamentals_map_version",5,
                "revenue_yoy_pct",0,"fetchedAt",java.time.Instant.now().toString());
        responses.remember("/api/analytics/fundamentals?symbol=TEST", saved);
        service.useFetcherForTest(uri -> { throw new IllegalStateException("offline"); });
        assertThat(service.supplementAnnual("TEST",saved)).containsAllEntriesOf(saved).containsKey("annualAttemptAt");
    }

    @Test void bseOnlyFactsUseQualifiedIdentityAndIndependentDurableCache() {
        var count = new java.util.concurrent.atomic.AtomicInteger();
        service.useFetcherForTest(uri -> {
            count.incrementAndGet();
            assertThat(uri.toString()).doesNotContain(".NS");
            if (!uri.getPath().contains("quoteSummary")) return "test";
            return """
                {"quoteSummary":{"result":[{"quoteType":{"symbol":"TEST.BO","exchange":"BSE","quoteType":"EQUITY"},
                "financialData":{"financialCurrency":"INR","returnOnEquity":{"raw":0.22},"revenueGrowth":{"raw":0.12}}}]}}
                """;
        });
        var facts = service.bseFundamentals("TEST","500001","INE123A01012");
        assertThat(facts).containsEntry("roe_pct",22d).containsEntry("revenue_yoy_pct",12d);
        int calls = count.get();
        var restarted = new YahooChartService(new ObjectMapper(),responses);
        restarted.useFetcherForTest(uri -> { throw new AssertionError("unexpected provider call"); });
        assertThat(restarted.bseFundamentals("TEST","500001","INE123A01012")).containsEntry("symbol","TEST.BO");
        assertThat(restarted.savedBseFundamentals("TEST","500001","INE123A01012")).containsEntry("symbol","TEST.BO");
        assertThat(restarted.savedBseFundamentals("TEST","500002","INE123A01012")).isEmpty();
        assertThat(restarted.savedBseFundamentals("TEST","500001","INE123A01013")).isEmpty();
        assertThat(restarted.savedFundamentals("TEST")).isNull();
        assertThat(service.bseFundamentals("TEST","500001","")).isEmpty();
        assertThat(count.get()).isEqualTo(calls);
        assertThat(service.bseFundamentals("OTHER","500002","INE123A01013")).isEmpty();
        int afterMismatch = count.get();
        assertThat(afterMismatch).isGreaterThan(calls);
        assertThat(service.bseFundamentals("OTHER","500002","INE123A01013")).isEmpty();
        assertThat(count.get()).isEqualTo(afterMismatch);
    }

    @Test void annualBseDataMustBelongToSameTickerAndExchange() throws Exception {
        var out = new java.util.LinkedHashMap<String,Object>();
        out.put("symbol","TEST.BO");
        var series = """
            {"timeseries":{"result":[{"meta":{"symbol":["TEST.NS"],"type":["annualDilutedEPS"]},"annualDilutedEPS":[
             {"asOfDate":"2025-03-31","periodType":"12M","currencyCode":"INR","reportedValue":{"raw":20}},
             {"asOfDate":"2024-03-31","periodType":"12M","currencyCode":"INR","reportedValue":{"raw":10}}]}]}}
            """;
        YahooChartService.mapAnnualTimeSeries(new ObjectMapper().readTree(series),out);
        assertThat(out).doesNotContainKey("growth_eps_1y_pct");
        YahooChartService.mapAnnualTimeSeries(new ObjectMapper().readTree(series.replace("TEST.NS","TEST.BO")),out);
        assertThat(out).containsEntry("growth_eps_1y_pct",100d);
    }

    @Test void mapsFinancialHealthFromMatchedAnnualStatementsAndSeparatesValuationBasis() throws Exception {
        var root = new ObjectMapper().readTree("""
            {"timeseries":{"result":[
             {"meta":{"type":["annualTotalRevenue"]},"annualTotalRevenue":[{"asOfDate":"2025-03-31","periodType":"12M","currencyCode":"INR","reportedValue":{"raw":100}}]},
             {"meta":{"type":["annualNetIncome"]},"annualNetIncome":[{"asOfDate":"2025-03-31","periodType":"12M","currencyCode":"INR","reportedValue":{"raw":10}}]},
             {"meta":{"type":["annualOperatingIncome"]},"annualOperatingIncome":[{"asOfDate":"2025-03-31","periodType":"12M","currencyCode":"USD","reportedValue":{"raw":30}}]},
             {"meta":{"type":["annualStockholdersEquity"]},"annualStockholdersEquity":[
              {"asOfDate":"2025-03-31","periodType":"12M","currencyCode":"INR","reportedValue":{"raw":60}},
              {"asOfDate":"2024-03-31","periodType":"12M","currencyCode":"INR","reportedValue":{"raw":40}}]}
            ]}}
            """);
        var out=new java.util.LinkedHashMap<String,Object>();
        YahooChartService.mapAnnualTimeSeries(root,out);
        assertThat(out).containsEntry("annual_profit_margin_pct",10d).containsEntry("annual_roe_pct",20d)
                .doesNotContainKey("annual_operating_margin_pct");
        var evidence=(Map<?,?>)((Map<?,?>)out.get("metricEvidence")).get("annual_roe_pct");
        assertThat(evidence.get("period")).isEqualTo("2025-03-31");
        assertThat(evidence.get("basis")).isEqualTo("annual_statement");
        assertThat(evidence.get("publishedAt")).isNull();
        var snapshot = service.mapFundamentals(new ObjectMapper().readTree("""
            {"quoteSummary":{"result":[{"financialData":{"financialCurrency":"INR","returnOnEquity":{"raw":0.1},"ebitdaMargins":{"raw":0.14}},
            "summaryDetail":{"forwardPE":{"raw":12}}}]}}
            """),"TEST");
        assertThat(snapshot.get("pe")).isNull();
        assertThat(snapshot).containsEntry("forward_pe",12d).containsEntry("ebitda_margin_pct",14d);
    }
    @Test void annualRiskRatiosRequireSameFiscalYearCurrencyAndValidDenominators() throws Exception {
        var mapper = new ObjectMapper();
        String json = """
            {"timeseries":{"result":[
             {"meta":{"type":["annualTotalDebt"]},"annualTotalDebt":[{"asOfDate":"2025-03-31","periodType":"12M","currencyCode":"INR","reportedValue":{"raw":30}}]},
             {"meta":{"type":["annualStockholdersEquity"]},"annualStockholdersEquity":[{"asOfDate":"2025-03-31","periodType":"12M","currencyCode":"INR","reportedValue":{"raw":60}}]},
             {"meta":{"type":["annualOperatingIncome"]},"annualOperatingIncome":[{"asOfDate":"2025-03-31","periodType":"12M","currencyCode":"INR","reportedValue":{"raw":20}}]},
             {"meta":{"type":["annualInterestExpense"]},"annualInterestExpense":[{"asOfDate":"2025-03-31","periodType":"12M","currencyCode":"INR","reportedValue":{"raw":5}}]}
            ]}}
            """;
        var out = new java.util.LinkedHashMap<String,Object>();
        YahooChartService.mapAnnualTimeSeries(mapper.readTree(json),out);
        assertThat(out).containsEntry("annual_debt_to_equity",.5d).containsEntry("annual_interest_coverage",4d);
        var evidence=(Map<?,?>)((Map<?,?>)out.get("metricEvidence")).get("annual_debt_to_equity");
        assertThat(evidence.get("period")).isEqualTo("2025-03-31");
        assertThat(evidence.get("basis")).isEqualTo("annual_statement");
        assertThat(evidence.get("publishedAt")).isNull();
        out.clear();
        YahooChartService.mapAnnualTimeSeries(mapper.readTree(json.replace("\"raw\":30","\"raw\":0")),out);
        assertThat(out).containsEntry("annual_debt_to_equity",0d);
        for (String invalid : java.util.List.of(
                json.replace("\"raw\":60","\"raw\":-60").replace("\"raw\":5","\"raw\":0"),
                json.replace("\"currencyCode\":\"INR\",\"reportedValue\":{\"raw\":60","\"currencyCode\":\"USD\",\"reportedValue\":{\"raw\":60")
                    .replace("\"currencyCode\":\"INR\",\"reportedValue\":{\"raw\":5","\"currencyCode\":\"USD\",\"reportedValue\":{\"raw\":5"),
                json.replace("annualStockholdersEquity\":[{\"asOfDate\":\"2025-03-31","annualStockholdersEquity\":[{\"asOfDate\":\"2024-03-31")
                    .replace("annualInterestExpense\":[{\"asOfDate\":\"2025-03-31","annualInterestExpense\":[{\"asOfDate\":\"2024-03-31"))) {
            out.clear();
            YahooChartService.mapAnnualTimeSeries(mapper.readTree(invalid),out);
            assertThat(out).doesNotContainKeys("annual_debt_to_equity","annual_interest_coverage");
        }
    }

}

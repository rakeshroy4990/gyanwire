package com.gyanwire.stocks;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.tickertape.BriefJsonClient;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class StockInsightServiceTest {

    private final BriefJsonClient pages = mock(BriefJsonClient.class);
    private final YahooChartService charts = mock(YahooChartService.class);
    private StockInsightService insights;

    @BeforeEach
    void setUp() {
        insights = new StockInsightService(pages, new ObjectMapper(), charts);
        when(pages.get(contains("/stocks/info/INFY"))).thenReturn("""
                {"success":true,"data":{"info":{"sector":"Information Technology","name":"Infosys Limited","ticker":"INFY","lastPrice":"1500.5"}}}
                """);
        when(pages.get(contains("/stock/search?query=INFY"))).thenReturn("""
                {"success":1,"data":[{"id":"IT","shortName":"Infosys"}]}
                """);
        when(pages.get(contains("price-forecast"))).thenReturn("""
                {"success":1,"data":{"high":"1627","mean":"1193","low":"950"}}
                """);
        when(pages.get(contains("analyst-rating"))).thenReturn("""
                {"success":1,"data":{"ratings":[{"name":"Buy","value":"20"},{"name":"Hold","value":"15"},{"name":"Sell","value":"6"}],"finalRating":"Buy","analystCount":"41"}}
                """);
    }

    @Test
    void validSymbolReturnsInsightShape() {
        Map<String, Object> body = insights.insight("infy");
        assertThat(body.get("symbol")).isEqualTo("INFY");
        assertThat(body.get("name")).isEqualTo("Infosys Limited");
        assertThat(body.get("sector")).isEqualTo("Information Technology");
        @SuppressWarnings("unchecked")
        Map<String, Object> price = (Map<String, Object>) body.get("price");
        assertThat(price.get("value")).isEqualTo(1500.5);
        @SuppressWarnings("unchecked")
        Map<String, Object> analyst = (Map<String, Object>) body.get("analyst");
        assertThat(analyst.get("buy")).isEqualTo(20.0);
        assertThat(analyst.get("hold")).isEqualTo(15.0);
        assertThat(analyst.get("sell")).isEqualTo(6.0);
        assertThat(analyst.get("targetMeanInr")).isEqualTo(1193.0);
        assertThat(analyst.get("source")).isEqualTo("Moneycontrol / Tickertape");
        @SuppressWarnings("unchecked")
        Map<String, Object> growth = (Map<String, Object>) body.get("sectorGrowth");
        assertThat(growth.get("valuePct")).isNull();
    }

    @Test
    void usesTheChartPriceWhenTickertapeHasNone() {
        when(pages.get(contains("/stocks/info/WIPRO"))).thenReturn("{\"success\":false}");
        when(pages.get(contains("query=WIPRO"))).thenReturn("{\"success\":0}");
        when(charts.listedQuote("WIPRO")).thenReturn(
                new YahooChartService.ListedQuote(250.5, "2026-12-11", "Wipro Limited"));

        Map<String, Object> body = insights.insight("WIPRO");
        @SuppressWarnings("unchecked")
        Map<String, Object> price = (Map<String, Object>) body.get("price");
        assertThat(price.get("value")).isEqualTo(250.5);
        assertThat(price.get("asOf")).isEqualTo("2026-12-11");
        assertThat(body.get("name")).isEqualTo("Wipro Limited");
    }

    @Test
    void invalidSymbolReturnsValidationError() {
        assertThatThrownBy(() -> insights.insight("bad symbol!!"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> insights.insight("THIS_IS_WAY_TOO_LONG_FOR_A_TICKER"))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void providerFailureReturns200ShapeWithDegradedTrue() {
        AtomicInteger calls = new AtomicInteger();
        when(pages.get(anyString())).thenAnswer(invocation -> {
            calls.incrementAndGet();
            throw new RuntimeException("timeout");
        });
        Map<String, Object> body = insights.insight("TCS");
        assertThat(body.get("symbol")).isEqualTo("TCS");
        assertThat(body.get("degraded")).isEqualTo(true);
        @SuppressWarnings("unchecked")
        Map<String, Object> analyst = (Map<String, Object>) body.get("analyst");
        assertThat(analyst.get("buy")).isNull();
        assertThat(analyst.get("targetMeanInr")).isNull();
        assertThat(calls.get()).isGreaterThan(0);
    }

    @Test
    void mapperAgreesOnBriefStylePayload() {
        Map<String, Object> raw = Map.of(
                "symbol", "INFY",
                "name", "Infosys Limited",
                "sector", "IT",
                "target", "1193",
                "high", "1627",
                "low", "950",
                "analysts", "41",
                "ratings", List.of(
                        Map.of("name", "Buy", "value", "20"),
                        Map.of("name", "Hold", "value", "15"),
                        Map.of("name", "Sell", "value", "6")
                )
        );
        Map<String, Object> mapped = StockInsightMapper.normalize(raw, "INFY");
        @SuppressWarnings("unchecked")
        Map<String, Object> analyst = (Map<String, Object>) mapped.get("analyst");
        assertThat(analyst.get("buy")).isEqualTo(20.0);
        assertThat(analyst.get("targetMeanInr")).isEqualTo(1193.0);
        assertThat(mapped.get("degraded")).isEqualTo(false);
    }
}

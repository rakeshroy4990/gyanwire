package com.gyanwire.analytics.market;

import com.gyanwire.analytics.quant.MultiFactorScoringService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class GyanwireRecommendationsServiceTest {

    private MarketAnalyticsService market;
    private MultiFactorScoringService scoring;
    private GyanwireRecommendationsService service;

    @BeforeEach
    void setUp() {
        market = mock(MarketAnalyticsService.class);
        scoring = mock(MultiFactorScoringService.class);
        service = new GyanwireRecommendationsService(market, scoring);
        when(scoring.computeScoreboard(any(), any())).thenReturn(Map.of("scores", List.of()));
        when(market.listFundamentalSymbols()).thenReturn(List.of());
    }

    @Test
    void keepsRatingsStrictlyAboveSeventyAndDropsWeakerNames() {
        when(market.listLocallyPricedSymbols()).thenReturn(List.of("HIGH", "EDGE"));
        when(market.analyze10YStock("HIGH", 10)).thenReturn(strong("HIGH"));
        when(market.analyze10YStock("EDGE", 10)).thenReturn(weak("EDGE"));

        Map<String, Object> out = service.recommend();

        assertThat(StockPlanRating.score(strong("HIGH"), null)).isGreaterThan(70);
        assertThat(StockPlanRating.score(weak("EDGE"), null)).isLessThanOrEqualTo(70);
        assertThat(out.get("minRatingExclusive")).isEqualTo(70);
        assertThat(out.get("limit")).isEqualTo(10);
        assertThat(out.get("years")).isEqualTo(10);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> results = (List<Map<String, Object>>) out.get("results");
        assertThat(results).extracting(row -> row.get("symbol")).containsExactly("HIGH");
        assertThat(results.get(0).get("overallRating")).isEqualTo(StockPlanRating.score(strong("HIGH"), null));
        assertThat(out.get("count")).isEqualTo(1);
    }

    @Test
    void dropsAnExactSeventyAndKeepsSeventyOne() {
        when(market.listLocallyPricedSymbols()).thenReturn(List.of("EDGE70", "EDGE71"));
        when(market.analyze10YStock("EDGE70", 10)).thenReturn(ratedNearSeventy("EDGE70", -20.0));
        when(market.analyze10YStock("EDGE71", 10)).thenReturn(ratedNearSeventy("EDGE71", -10.5));

        assertThat(StockPlanRating.score(ratedNearSeventy("EDGE70", -20.0), null)).isEqualTo(70);
        assertThat(StockPlanRating.score(ratedNearSeventy("EDGE71", -10.5), null)).isEqualTo(71);

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> results = (List<Map<String, Object>>) service.recommend().get("results");
        assertThat(results).extracting(row -> row.get("symbol")).containsExactly("EDGE71");
        assertThat(results.get(0).get("overallRating")).isEqualTo(71);
    }

    @Test
    void sortsByRatingThenSymbolAndCapsAtTen() {
        List<String> symbols = new ArrayList<>();
        when(market.analyze10YStock("TIEB", 10)).thenReturn(strong("TIEB"));
        when(market.analyze10YStock("TIEA", 10)).thenReturn(strong("TIEA"));
        symbols.add("TIEB");
        symbols.add("TIEA");
        for (int i = 1; i <= 12; i++) {
            String symbol = "S" + String.format("%02d", i);
            symbols.add(symbol);
            when(market.analyze10YStock(symbol, 10)).thenReturn(mid("S" + String.format("%02d", i)));
        }
        when(market.listLocallyPricedSymbols()).thenReturn(symbols);

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> results = (List<Map<String, Object>>) service.recommend().get("results");

        assertThat(results).hasSize(10);
        assertThat(results.get(0).get("symbol")).isEqualTo("TIEA");
        assertThat(results.get(1).get("symbol")).isEqualTo("TIEB");
        assertThat((Integer) results.get(0).get("overallRating"))
                .isGreaterThan((Integer) results.get(2).get("overallRating"));
    }

    @Test
    void skipsASymbolWhoseHistoryLookupFailsAndDoesNotFetchUnpricedNames() {
        when(market.listLocallyPricedSymbols()).thenReturn(List.of("GOOD", "BAD"));
        when(market.listFundamentalSymbols()).thenReturn(List.of("NOPRICE"));
        when(market.analyze10YStock("GOOD", 10)).thenReturn(strong("GOOD"));
        when(market.analyze10YStock("BAD", 10)).thenThrow(new IllegalStateException("history missing"));

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> results = (List<Map<String, Object>>) service.recommend().get("results");

        assertThat(results).extracting(row -> row.get("symbol")).containsExactly("GOOD");
        verify(market, never()).analyze10YStock(eq("NOPRICE"), anyInt());
    }

    @Test
    void returnsEmptyResultsWhenNobodyClearsSeventy() {
        when(market.listLocallyPricedSymbols()).thenReturn(List.of("WEAK"));
        when(market.analyze10YStock(eq("WEAK"), anyInt())).thenReturn(weak("WEAK"));

        Map<String, Object> out = service.recommend();
        assertThat(out.get("count")).isEqualTo(0);
        assertThat(out.get("results")).isEqualTo(List.of());
    }

    @Test
    void verifiedShortlistExcludesOwnedNamesBeforeLimitingAndNeverFillsWithWeakNames() {
        List<String> symbols = new ArrayList<>(List.of("OWNED", "WEAK", "NOTSAVED"));
        when(market.analyzeSavedStock("OWNED", 10)).thenReturn(strong("OWNED"));
        when(market.analyzeSavedStock("WEAK", 10)).thenReturn(weak("WEAK"));
        when(market.analyzeSavedStock("NOTSAVED", 10)).thenThrow(new IllegalStateException());
        for (int i = 0; i < 12; i++) {
            String symbol = "S" + i;
            symbols.add(symbol);
            when(market.analyzeSavedStock(symbol, 10)).thenReturn(strong(symbol));
        }
        when(market.listVerifiedSymbols()).thenReturn(symbols);
        Map<String, Object> result = service.recommendVerified("balanced", 13, List.of("owned"));
        assertThat(result.get("count")).isEqualTo(12);
        assertThat(result.get("eligibleCount")).isEqualTo(12);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rows = (List<Map<String, Object>>) result.get("results");
        assertThat(rows).hasSize(12).allSatisfy(row -> {
            assertThat(row.get("symbol")).isNotIn("OWNED", "WEAK", "NOTSAVED");
            assertThat((Integer) row.get("overallRating")).isGreaterThan(70);
        });
        verify(market, never()).analyzeSavedStock("OWNED", 10);
        verify(market, never()).analyze10YStock(any(), anyInt());
        assertThat(service.recommendVerified("balanced", 11, List.of("owned")).get("count")).isEqualTo(11);
    }

    private static Map<String, Object> strong(String symbol) {
        Map<String, Object> row = base(symbol);
        row.put("cagrPct", 16.5);
        row.put("annualizedVolPct", 21.0);
        row.put("maxDrawdownPct", -24.5);
        row.put("rsi14", 54);
        row.put("sma50", 98);
        row.put("sma200", 90);
        row.put("sma252", 90);
        row.put("sharpeVsRf65", 0.78);
        Map<String, Object> fundamentals = new LinkedHashMap<>();
        fundamentals.put("company_name", symbol + " Ltd");
        fundamentals.put("sector", "IT");
        fundamentals.put("revenue_yoy_pct", 24.5);
        fundamentals.put("ttm_revenue_cr", 18500);
        fundamentals.put("roe_pct", 24.0);
        fundamentals.put("opm_pct", 22.0);
        fundamentals.put("debt_to_equity", 0.12);
        fundamentals.put("promoter_holding_pct", 58.0);
        fundamentals.put("inorganic_ma_flag", false);
        fundamentals.put("pe", 22.0);
        fundamentals.put("pb", 4.1);
        row.put("fundamentals", fundamentals);
        return row;
    }

    private static Map<String, Object> mid(String symbol) {
        Map<String, Object> row = strong(symbol);
        row.put("cagrPct", 8.0);
        return row;
    }

    private static Map<String, Object> weak(String symbol) {
        Map<String, Object> row = base(symbol);
        row.put("cagrPct", -2.4);
        row.put("annualizedVolPct", 44.0);
        row.put("maxDrawdownPct", -62.0);
        row.put("rsi14", 28);
        row.put("sma50", 110);
        row.put("sma200", 120);
        row.put("sma252", 120);
        row.put("sharpeVsRf65", -0.25);
        return row;
    }

    private static Map<String, Object> ratedNearSeventy(String symbol, double cagrPct) {
        Map<String, Object> row = strong(symbol);
        row.put("cagrPct", cagrPct);
        return row;
    }

    private static Map<String, Object> base(String symbol) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("symbol", symbol);
        row.put("found", true);
        row.put("source", "DUCKDB_YAHOO_CACHE");
        row.put("yearsRequested", 10);
        row.put("last_raw_close", 100);
        return row;
    }
}

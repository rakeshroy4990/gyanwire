package com.gyanwire.analytics.market;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.io.InputStream;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class StockPlanRatingTest {

    @Test
    void javaScoresMatchJavascriptStockPlanRatings() throws Exception {
        ObjectMapper mapper = new ObjectMapper();
        try (InputStream in = getClass().getResourceAsStream("/stock-plan-rating-fixtures.json")) {
            assertThat(in).isNotNull();
            List<Map<String, Object>> fixtures = mapper.readValue(in, new TypeReference<>() {});
            assertThat(fixtures).hasSize(8);
            assertThat(fixtures.stream().filter(f -> "icici-like".equals(f.get("id"))).findFirst().orElseThrow()
                    .get("expectedScore")).isEqualTo(60);
            assertThat(((Number) fixtures.stream().filter(f -> "missing-valuation".equals(f.get("id"))).findFirst().orElseThrow()
                    .get("expectedScore")).intValue()).isLessThanOrEqualTo(70);
            assertThat(((Number) fixtures.stream().filter(f -> "expensive-valuation".equals(f.get("id"))).findFirst().orElseThrow()
                    .get("expectedScore")).intValue()).isLessThanOrEqualTo(70);
            assertThat(((Number) fixtures.stream().filter(f -> "price-only".equals(f.get("id"))).findFirst().orElseThrow()
                    .get("expectedScore")).intValue()).isLessThanOrEqualTo(70);
            assertThat(((Number) fixtures.stream().filter(f -> "strong-with-filings".equals(f.get("id"))).findFirst().orElseThrow()
                    .get("expectedScore")).intValue()).isGreaterThan(70);
            for (Map<String, Object> fixture : fixtures) {
                @SuppressWarnings("unchecked")
                Map<String, Object> stock = (Map<String, Object>) fixture.get("stock");
                @SuppressWarnings("unchecked")
                Map<String, Object> scoreRow = (Map<String, Object>) fixture.get("scoreRow");
                Integer actual = StockPlanRating.score(stock, scoreRow);
                boolean eligible = Boolean.TRUE.equals(fixture.get("expectedEligible"));
                if (!eligible) {
                    assertThat(actual)
                            .as(String.valueOf(fixture.get("id")))
                            .isNull();
                } else {
                    assertThat(actual)
                            .as(String.valueOf(fixture.get("id")))
                            .isEqualTo(((Number) fixture.get("expectedScore")).intValue());
                }
            }
        }
    }

    @Test
    void carefulTasteScoresABumpyStockBelowGrowthFocused() {
        Map<String, Object> stock = new LinkedHashMap<>();
        stock.put("found", true);
        stock.put("source", "DUCKDB_YAHOO_CACHE");
        stock.put("last_raw_close", 1600);
        stock.put("cagrPct", 16.5);
        stock.put("annualizedVolPct", 30.0);
        stock.put("maxDrawdownPct", -35.0);
        stock.put("rsi14", 54);
        stock.put("sma50", 1540);
        stock.put("sma200", 1460);
        stock.put("sma252", 1460);
        stock.put("sharpeVsRf65", 0.78);
        Map<String, Object> fundamentals = new LinkedHashMap<>();
        fundamentals.put("sector", "IT");
        fundamentals.put("pe", 22.0);
        fundamentals.put("pb", 4.1);
        fundamentals.put("revenue_yoy_pct", 24.5);
        fundamentals.put("ttm_revenue_cr", 18500);
        fundamentals.put("roe_pct", 24.0);
        fundamentals.put("opm_pct", 22.0);
        fundamentals.put("debt_to_equity", 0.12);
        fundamentals.put("promoter_holding_pct", 58.0);
        stock.put("fundamentals", fundamentals);

        Integer careful = StockPlanRating.score(stock, null, "careful");
        Integer growth = StockPlanRating.score(stock, null, "growth");
        assertThat(careful).isNotNull();
        assertThat(growth).isNotNull();
        assertThat(careful).isLessThan(growth);
        assertThat(careful).isEqualTo(76);
        assertThat(StockPlanRating.score(stock, null, "balanced")).isEqualTo(78);
        assertThat(growth).isEqualTo(79);
        assertThat(StockPlanRating.score(stock, null, "unknown")).isEqualTo(StockPlanRating.score(stock, null));
    }

    @Test
    void cashConversionAndCapitalizedInterestMatchJavascriptStockPlan() {
        Map<String, Object> missingPat = new LinkedHashMap<>();
        missingPat.put("sector", "IT");
        missingPat.put("cfo_to_pat", 1.05);
        assertThat(check(missingPat, "earningsQuality").hasData()).isFalse();

        Map<String, Object> withPat = new LinkedHashMap<>();
        withPat.put("sector", "IT");
        withPat.put("cfo_to_pat", 1.05);
        withPat.put("net_income", 2100);
        assertThat(check(withPat, "earningsQuality").score()).isEqualTo(84d);

        Map<String, Object> flagged = new LinkedHashMap<>();
        flagged.put("sector", "Industrials");
        flagged.put("capitalized_interest_flag", true);
        assertThat(check(flagged, "balanceSheet").score()).isEqualTo(36d);

        Map<String, Object> upper = new LinkedHashMap<>();
        upper.put("sector", "Industrials");
        upper.put("capitalized_interest_flag", "TRUE");
        assertThat(check(upper, "balanceSheet").score()).isEqualTo(80d);

        Map<String, Object> icici = new LinkedHashMap<>();
        icici.put("sector", "Financial Services");
        icici.put("pe", 20.017193);
        icici.put("pb", 2.996318);
        icici.put("roe_pct", 16.49);
        icici.put("roa_pct", 2.101);
        icici.put("cfo_to_pat", 1.24);
        icici.put("net_income", 50146.64);
        icici.put("other_income", 22849.62);
        icici.put("profit_before_tax", 77057.32);
        icici.put("revenue_yoy_pct", 15.8);
        icici.put("earnings_yoy_pct", 22.1);
        icici.put("loss_years_5y", 0);
        assertThat(check(icici, "valuation").score()).isEqualTo(56d);
        assertThat(check(icici, "earningsQuality").score()).isEqualTo(77d);
        assertThat(check(icici, "balanceSheet").hasData()).isFalse();
        assertThat(check(icici, "ownership").hasData()).isFalse();

        Map<String, Object> insurer = new LinkedHashMap<>();
        insurer.put("sector", "Financial Services");
        insurer.put("industry", "Insurance - Life");
        insurer.put("current_ratio", 6.601);
        insurer.put("quick_ratio", 1.853);
        assertThat(check(insurer, "balanceSheet").hasData()).isFalse();

        Map<String, Object> bank = new LinkedHashMap<>();
        bank.put("sector", "Financial Services");
        bank.put("industry", "Banks - Regional");
        bank.put("current_ratio", 1.2);
        bank.put("quick_ratio", 1.1);
        assertThat(check(bank, "balanceSheet").hasData()).isFalse();
    }

    @Test
    void mergerFlagUsesTheSameTruthinessAsJavascriptStockPlan() {
        assertThat(StockPlanRating.score(stockWithMergerFlag(1), null)).isEqualTo(79);
        assertThat(StockPlanRating.score(stockWithMergerFlag("false"), null)).isEqualTo(79);
        assertThat(StockPlanRating.score(stockWithMergerFlag("0"), null)).isEqualTo(79);
        assertThat(StockPlanRating.score(stockWithMergerFlag(true), null)).isEqualTo(79);
        assertThat(StockPlanRating.score(stockWithMergerFlag(false), null)).isEqualTo(80);
        assertThat(StockPlanRating.score(stockWithMergerFlag(0), null)).isEqualTo(80);
    }

    private static Map<String, Object> stockWithMergerFlag(Object flag) {
        Map<String, Object> fundamentals = new LinkedHashMap<>();
        fundamentals.put("ttm_revenue_cr", 18500);
        fundamentals.put("revenue_yoy_pct", 24.5);
        fundamentals.put("roe_pct", 24.0);
        fundamentals.put("opm_pct", 22.0);
        fundamentals.put("debt_to_equity", 0.12);
        fundamentals.put("promoter_holding_pct", 58.0);
        fundamentals.put("inorganic_ma_flag", flag);
        fundamentals.put("pe", 22.0);
        fundamentals.put("pb", 4.1);
        fundamentals.put("sector", "IT");
        Map<String, Object> stock = new LinkedHashMap<>();
        stock.put("symbol", "INFY");
        stock.put("found", true);
        stock.put("source", "DUCKDB_YAHOO_CACHE");
        stock.put("yearsRequested", 10);
        stock.put("last_raw_close", 1600);
        stock.put("cagrPct", 16.5);
        stock.put("annualizedVolPct", 21.0);
        stock.put("maxDrawdownPct", -24.5);
        stock.put("rsi14", 54);
        stock.put("sma50", 1540);
        stock.put("sma252", 1460);
        stock.put("sharpeVsRf65", 0.78);
        stock.put("fundamentals", fundamentals);
        return stock;
    }

    private static StockPlanBuyChecks.Check check(Map<String, Object> fundamentals, String id) {
        Map<String, Object> stock = new LinkedHashMap<>();
        stock.put("fundamentals", fundamentals);
        stock.put("sector", fundamentals.get("sector"));
        return StockPlanBuyChecks.build(stock, 100, null).stream()
                .filter(c -> id.equals(c.id()))
                .findFirst()
                .orElseThrow();
    }
}

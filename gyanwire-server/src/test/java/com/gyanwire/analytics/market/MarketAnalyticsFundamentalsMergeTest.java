package com.gyanwire.analytics.market;

import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class MarketAnalyticsFundamentalsMergeTest {

    @Test
    void lakeRowWithoutPriceToBookReceivesYahooPriceToBook() {
        Map<String, Object> lake = new LinkedHashMap<>();
        lake.put("symbol", "INFY");
        lake.put("roe_pct", 24.0);
        lake.put("revenue_yoy_pct", 12.0);
        Map<String, Object> yahoo = new LinkedHashMap<>();
        yahoo.put("pb", 6.2);
        yahoo.put("pe", 22.4);
        yahoo.put("roe_pct", 25.0);

        Map<String, Object> merged = FundamentalsMerge.merge(lake, yahoo, null);

        assertThat(merged.get("pb")).isEqualTo(6.2);
        assertThat(merged.get("pe")).isEqualTo(22.4);
        assertThat(merged.get("roe_pct")).isEqualTo(25.0);
        assertThat(merged.get("revenue_yoy_pct")).isEqualTo(12.0);
    }

    @Test
    void tickertapeFillsPeAndPbWhenYahooOmitsThem() {
        Map<String, Object> lake = Map.of("symbol", "INFY", "roe_pct", 24.0);
        Map<String, Object> tickertape = Map.of("pe", 21.0, "pb", 5.5, "bookValue", 250.0, "sector_pe_median", 24.0);

        Map<String, Object> merged = FundamentalsMerge.merge(lake, Map.of("roe_pct", 24.0), tickertape);

        assertThat(merged.get("pe")).isEqualTo(21.0);
        assertThat(merged.get("pb")).isEqualTo(5.5);
        assertThat(merged.get("bookValue")).isEqualTo(250.0);
        assertThat(merged.get("sector_pe_median")).isEqualTo(24.0);
    }

    @Test
    void tickertapeFillsOnlyTheMissingMultiple() {
        Map<String, Object> yahoo = new LinkedHashMap<>();
        yahoo.put("pe", 20.0);
        Map<String, Object> tickertape = Map.of("pe", 21.0, "pb", 3.02, "bookValue", 530.0);

        Map<String, Object> merged = FundamentalsMerge.merge(Map.of("symbol", "ICICIBANK"), yahoo, tickertape);

        assertThat(merged.get("pe")).isEqualTo(20.0);
        assertThat(merged.get("pb")).isEqualTo(3.02);
        assertThat(merged.get("bookValue")).isEqualTo(530.0);
    }

    @Test
    void tickertapeStatementsFillMissingBuyFieldsWithoutOverwritingYahoo() {
        Map<String, Object> yahoo = new LinkedHashMap<>();
        yahoo.put("pe", 20.0);
        yahoo.put("pb", 3.0);
        yahoo.put("net_income", 501466400000d);
        Map<String, Object> statements = new LinkedHashMap<>();
        statements.put("other_income", 22849.62);
        statements.put("profit_before_tax", 77057.32);
        statements.put("cfo_to_pat", 1.24);
        statements.put("net_worth", 379571.37);
        statements.put("working_capital_days", 40.0);

        Map<String, Object> merged = FundamentalsMerge.merge(
                Map.of("symbol", "ICICIBANK"), yahoo, null, statements);

        assertThat(merged.get("other_income")).isEqualTo(22849.62);
        assertThat(merged.get("profit_before_tax")).isEqualTo(77057.32);
        assertThat(merged.get("cfo_to_pat")).isEqualTo(1.24);
        assertThat(merged.get("net_worth")).isEqualTo(379571.37);
        assertThat(merged.get("working_capital_days")).isEqualTo(40.0);
        assertThat((Double) merged.get("net_income")).isCloseTo(50146.64, org.assertj.core.data.Offset.offset(0.01));
    }

    @Test
    void mixedRupeeAndCroreIncomeFieldsAreNormalizedBeforeRatios() {
        Map<String, Object> yahoo = new LinkedHashMap<>();
        yahoo.put("other_income", 228496200000d);
        yahoo.put("net_income", 501466400000d);
        Map<String, Object> statements = new LinkedHashMap<>();
        statements.put("profit_before_tax", 77057.32);
        statements.put("other_income", 22849.62);

        Map<String, Object> merged = FundamentalsMerge.merge(
                Map.of("symbol", "ICICIBANK"), yahoo, null, statements);

        assertThat((Double) merged.get("other_income")).isCloseTo(22849.62, org.assertj.core.data.Offset.offset(0.01));
        assertThat(merged.get("profit_before_tax")).isEqualTo(77057.32);
        assertThat((Double) merged.get("net_income")).isCloseTo(50146.64, org.assertj.core.data.Offset.offset(0.01));
    }

    @Test
    void lakeMergerFlagSurvivesYahooOverlayWhenYahooDoesNotKnowTheFlag() {
        Map<String, Object> lake = new LinkedHashMap<>();
        lake.put("symbol", "HDFCBANK");
        lake.put("inorganic_ma_flag", true);
        lake.put("revenue_yoy_pct", 22.8);
        Map<String, Object> yahoo = new LinkedHashMap<>();
        yahoo.put("revenue_yoy_pct", 80.8);
        yahoo.put("pe", 18.8);
        yahoo.put("pb", 2.18);

        Map<String, Object> merged = FundamentalsMerge.merge(lake, yahoo, null);

        assertThat(merged.get("inorganic_ma_flag")).isEqualTo(true);
        assertThat(merged.get("revenue_yoy_pct")).isEqualTo(80.8);
    }

    @Test
    void tickertapeBuyFieldsFillInterestCoverageAndPledgeWhenYahooOmitsThem() {
        Map<String, Object> yahoo = new LinkedHashMap<>();
        yahoo.put("pe", 14.4);
        yahoo.put("pb", 4.5);
        Map<String, Object> statements = new LinkedHashMap<>();
        statements.put("interest_coverage", 203.2);
        statements.put("promoter_pledge_pct", 0.0);
        statements.put("promoter_holding_change_1y", -0.4);

        Map<String, Object> merged = FundamentalsMerge.merge(
                Map.of("symbol", "INFY"), yahoo, null, statements);

        assertThat(merged.get("interest_coverage")).isEqualTo(203.2);
        assertThat(merged.get("promoter_pledge_pct")).isEqualTo(0.0);
        assertThat(merged.get("promoter_holding_change_1y")).isEqualTo(-0.4);
    }
}

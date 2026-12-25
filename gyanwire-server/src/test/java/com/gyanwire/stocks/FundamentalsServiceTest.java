package com.gyanwire.stocks;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.cache.MemoryWebResponseStore;
import com.gyanwire.cache.WebResponseStore;
import com.gyanwire.tickertape.BriefJsonClient;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class FundamentalsServiceTest {

    private final BriefJsonClient pages = mock(BriefJsonClient.class);
    private final MemoryWebResponseStore responses = new MemoryWebResponseStore();
    private FundamentalsService fundamentals;

    @BeforeEach
    void setUp() {
        fundamentals = new FundamentalsService(pages, new ObjectMapper(), responses);
    }

    @Test
    void savesALiveCopyAndServesItWhenTickertapeFails() {
        when(pages.get(anyString())).thenAnswer(invocation -> {
            String url = invocation.getArgument(0);
            if (url.contains("search?text=CAMS")) {
                return """
                        {"success":true,"data":{"searchResults":[{"sid":"CAMSsid","stock":{"info":{"ticker":"CAMS"}}}]}}
                        """;
            }
            if (url.contains("/stocks/info/")) {
                return """
                        {"success":true,"data":{"info":{"sector":"Finance","lastPrice":3200},"ratios":{"lastPrice":3200,"eps":50,"roe":18}}}
                        """;
            }
            return null;
        });

        Map<String, Object> live = fundamentals.fundamentals("cams");
        assertThat(live.get("fromCache")).isNull();
        assertThat(live.get("sector")).isEqualTo("Finance");
        assertThat(live.get("price")).isEqualTo(3200.0);

        Optional<Map<String, Object>> stored = responses.recall(
                WebResponseStore.fundamentals("CAMS"),
                new TypeReference<>() {});
        assertThat(stored).isPresent();
        assertThat(stored.get()).doesNotContainKey("fromCache");

        fundamentals.clearMemoryForTest();
        when(pages.get(anyString())).thenReturn(null);

        Map<String, Object> saved = fundamentals.fundamentals("CAMS");
        assertThat(saved.get("fromCache")).isEqualTo(true);
        assertThat(saved.get("sector")).isEqualTo("Finance");
        assertThat(saved.get("price")).isEqualTo(3200.0);
    }

    @Test
    void stillFailsWhenNothingHasBeenSaved() {
        when(pages.get(anyString())).thenReturn(null);
        assertThatThrownBy(() -> fundamentals.fundamentals("CAMS"))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    void mapsTickertapeAnnualStatementsOntoBuyFields() {
        when(pages.get(anyString())).thenAnswer(invocation -> {
            String url = invocation.getArgument(0);
            if (url.contains("search?text=ICICIBANK")) {
                return """
                        {"success":true,"data":{"searchResults":[{"sid":"ICBK","stock":{"info":{"ticker":"ICICIBANK"}}}]}}
                        """;
            }
            if (url.contains("/financials/income/ICBK/")) {
                return """
                        {"success":true,"data":[
                          {"displayPeriod":"FY 2025","incTrev":280000,"incEbi":70000,"incPbt":69000,"incToi":20000,"incNinc":48000},
                          {"displayPeriod":"FY 2026","incTrev":312118.36,"incEbi":80118.32,"incPbt":77057.32,"incToi":22849.62,"incNinc":54207.70},
                          {"displayPeriod":"TTM","incTrev":329246.14,"incPbt":82920.16,"incToi":24135.92,"incNinc":58784.24}
                        ]}
                        """;
            }
            if (url.contains("/financials/balancesheet/ICBK/")) {
                return """
                        {"success":true,"data":[
                          {"displayPeriod":"FY 2025","balTrec":null,"balTinv":null,"balAccp":null,"balTeq":340000},
                          {"displayPeriod":"FY 2026","balTrec":null,"balTinv":null,"balAccp":null,"balTeq":379571.37}
                        ]}
                        """;
            }
            if (url.contains("/financials/cashflow/ICBK/")) {
                return """
                        {"success":true,"data":[
                          {"displayPeriod":"FY 2025","cafCfoa":60000},
                          {"displayPeriod":"FY 2026","cafCfoa":67325.42}
                        ]}
                        """;
            }
            return null;
        });

        Map<String, Object> row = fundamentals.statementFields("ICICIBANK");
        assertThat((Double) row.get("other_income")).isEqualTo(22849.62);
        assertThat((Double) row.get("profit_before_tax")).isEqualTo(77057.32);
        assertThat((Double) row.get("net_income")).isEqualTo(54207.70);
        assertThat((Double) row.get("net_worth")).isEqualTo(379571.37);
        assertThat((Double) row.get("cfo_to_pat")).isCloseTo(67325.42 / 54207.70, org.assertj.core.data.Offset.offset(0.01));
        assertThat(row.get("loss_years_5y")).isEqualTo(0);
        assertThat(row.get("working_capital_days")).isNull();
    }

    @Test
    void mapsTickertapeInterestCoveragePledgeAndYearlyStakeChange() {
        when(pages.get(anyString())).thenAnswer(invocation -> {
            String url = invocation.getArgument(0);
            if (url.contains("search?text=INFY")) {
                return """
                        {"success":true,"data":{"searchResults":[{"sid":"INFY","stock":{"info":{"ticker":"INFY"}}}]}}
                        """;
            }
            if (url.contains("/financials/income/INFY/")) {
                return """
                        {"success":true,"data":[
                          {"displayPeriod":"FY 2025","incTrev":162990,"incEbi":44000,"incPfc":210,"incPbt":39000,"incToi":9800,"incNinc":26713},
                          {"displayPeriod":"FY 2026","incTrev":182972,"incEbi":45313,"incPfc":223,"incPbt":39995,"incToi":10555,"incNinc":29440}
                        ]}
                        """;
            }
            if (url.contains("/financials/balancesheet/INFY/")) {
                return """
                        {"success":true,"data":[
                          {"displayPeriod":"FY 2026","balTrec":28000,"balTinv":0,"balAccp":4000,"balTeq":93297}
                        ]}
                        """;
            }
            if (url.contains("/financials/cashflow/INFY/")) {
                return """
                        {"success":true,"data":[
                          {"displayPeriod":"FY 2026","cafCfoa":33986}
                        ]}
                        """;
            }
            if (url.contains("/stocks/holdings/INFY")) {
                return """
                        {"success":true,"data":[
                          {"date":"2025-09-30T00:00:00.000Z","data":{"pmPctT":14.3358,"pmPctP":0}},
                          {"date":"2026-09-30T00:00:00.000Z","data":{"pmPctT":13.9337,"pmPctP":0}}
                        ]}
                        """;
            }
            return null;
        });

        Map<String, Object> row = fundamentals.statementFields("INFY");
        assertThat((Double) row.get("interest_coverage")).isCloseTo(45313d / 223d, org.assertj.core.data.Offset.offset(0.05));
        assertThat((Double) row.get("promoter_pledge_pct")).isEqualTo(0.0);
        assertThat((Double) row.get("promoter_holding_change_1y")).isCloseTo(-0.4021, org.assertj.core.data.Offset.offset(0.01));
    }

    @Test
    void mapsAHighPromoterPledgeFromTickertapeHoldings() {
        when(pages.get(anyString())).thenAnswer(invocation -> {
            String url = invocation.getArgument(0);
            if (url.contains("search?text=PLEDGED")) {
                return """
                        {"success":true,"data":{"searchResults":[{"sid":"PLDG","stock":{"info":{"ticker":"PLEDGED"}}}]}}
                        """;
            }
            if (url.contains("/stocks/holdings/PLDG")) {
                return """
                        {"success":true,"data":[
                          {"date":"2025-09-30T00:00:00.000Z","data":{"pmPctT":48.2,"pmPctP":31.5}},
                          {"date":"2026-09-30T00:00:00.000Z","data":{"pmPctT":41.0,"pmPctP":28.4}}
                        ]}
                        """;
            }
            return null;
        });

        Map<String, Object> row = fundamentals.statementFields("PLEDGED");
        assertThat((Double) row.get("promoter_pledge_pct")).isEqualTo(28.4);
        assertThat((Double) row.get("promoter_holding_change_1y")).isCloseTo(-7.2, org.assertj.core.data.Offset.offset(0.01));
    }
}
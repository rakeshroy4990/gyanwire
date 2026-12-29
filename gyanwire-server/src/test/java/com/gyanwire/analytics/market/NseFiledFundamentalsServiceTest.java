package com.gyanwire.analytics.market;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.cache.WebResponseStore;
import org.junit.jupiter.api.Test;
import java.time.LocalDate;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Function;
import java.net.URI;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class NseFiledFundamentalsServiceTest {
    private static final LocalDate TODAY = LocalDate.parse("2026-12-27");
    private static final String BASE = "https://nsearchives.nseindia.com/corporate/ixbrl/";
    private static final String CURRENT = BASE + "current.html", PRIOR = BASE + "prior.html", OPEN = BASE + "open.html";
    private static final String LIST = """
        {"data":[
        {"symbol":"SAMPLE","qe_Date":"30-SEP-2026","broadcast_Date":"29-Oct-2026 20:30:00","consolidated":"Consolidated","ixbrl":"%s"},
        {"symbol":"SAMPLE","qe_Date":"30-SEP-2025","broadcast_Date":"29-Oct-2025 20:30:00","consolidated":"Consolidated","ixbrl":"%s"},
        {"symbol":"SAMPLE","qe_Date":"31-MAR-2026","broadcast_Date":"29-Apr-2026 20:30:00","consolidated":"Consolidated","ixbrl":"%s"},
        {"symbol":"SAMPLE","qe_Date":"31-DEC-2026","broadcast_Date":"29-Jan-2027 20:30:00","consolidated":"Consolidated","ixbrl":"https://evil.example/future.html"}]}
        """.formatted(CURRENT, PRIOR, OPEN);

    private static String filing(String period, String revenue, String expense, String finance, String profit, String equity) {
        return """
            <table>
            <tr><td>NSE Symbol</td><td>SAMPLE</td></tr>
            <tr><td>Nature of report standalone or consolidated</td><td>Consolidated</td></tr>
            <tr><td>Date of end of reporting period</td><td>%s</td></tr>
            <tr><td>Description of presentation currency</td><td>INR</td></tr>
            <tr><td>Level of rounding used in financial results</td><td>Lakhs</td></tr>
            <tr><td>Date of start of financial year</td><td>01-04-2026</td></tr>
            <tr><td>Revenue from operations</td><td>%s</td><td>999</td></tr>
            <tr><td>Total expenses</td><td>%s</td></tr>
            <tr><td>Finance costs</td><td>%s</td></tr>
            <tr><td>Total profit (loss) for period</td><td>40</td><td>%s</td></tr>
            <tr><td>Total equity</td><td>%s</td></tr>
            </table>
            """.formatted(period,revenue,expense,finance,profit,equity);
    }

    @Test
    @SuppressWarnings("unchecked")
    void fetchesOnlyMatchingPublishedFilingsPersistsAndReusesDb() {
        WebResponseStore store = mock(WebResponseStore.class);
        AtomicReference<Map<String, Object>> db = new AtomicReference<>();
        when(store.recall(anyString(), any())).thenAnswer(inv -> Optional.ofNullable(db.get()));
        when(store.recallFresh(anyString(), any(), any())).thenAnswer(inv -> Optional.ofNullable(db.get()));
        doAnswer(inv -> { db.set(inv.getArgument(1)); return null; }).when(store).remember(anyString(), any());
        Function<URI, String> transport = mock(Function.class);
        when(transport.apply(any())).thenAnswer(inv -> {
            URI uri = inv.getArgument(0);
            if (uri.getHost().equals("www.nseindia.in")) return LIST;
            return switch(uri.toString()) {
                case CURRENT -> filing("30-09-2026","120","78","6","50","220");
                case PRIOR -> filing("30-09-2025","100","70","4","40","200");
                case OPEN -> filing("31-03-2026","100","70","4","40","180");
                default -> throw new AssertionError("Unexpected request");
            };
        });
        var service = new NseFiledFundamentalsService(store, new ObjectMapper(), transport);
        var row = service.fundamentals("SAMPLE", TODAY);
        assertThat(row).containsEntry("revenue_yoy_pct",20.0).containsEntry("opm_pct",40.0).containsEntry("roe_pct",50.0);
        var evidence = (Map<String, Map<String,Object>>)row.get("metricEvidence");
        assertThat(evidence.get("revenue_yoy_pct")).containsEntry("period","2026-09-30")
                .containsEntry("publishedAt","2026-10-29").containsEntry("sourceUrl",CURRENT)
                .containsEntry("comparisonSourceUrl",PRIOR);
        var merged = FundamentalsMerge.overlayEvidence(Map.of(), row, TODAY);
        assertThat((Map<?,?>)((Map<?,?>)merged.get("metricEvidence")).get("roe_pct")).isEqualTo(evidence.get("roe_pct"));
        verify(store).remember(anyString(), eq(row));
        assertThat(service.fundamentals("SAMPLE",TODAY)).isEqualTo(row);
        verify(transport,times(4)).apply(any());
    }


    @Test
    void reproducesActualCamsAndThreeComparableExchangeFilingMetrics() {
        // Public NSE consolidated filings, quarter ended 2026-09-30.
        // The values were checked against the archived iXBRL statements, in INR lakh.
        double[][] companies = {
                {41446.57, 37673.79, 25363.88, 139.09, 25775.79, 144156.09, 132086.89},
                {40179.60, 30923.40, 27075.60, 158.40, 17555.60, 162426.10, 167306.60},
                {39448.00, 31888.84, 18652.00, 3.00, 29097.00, 202557.00, 200224.32},
                {143266.00, 106839.00, 50567.00, 0.00, 168018.00, 806964.00, 679550.00}
        };
        String[] sources = {
                "INTEGRATED_FILING_INDAS_206807_29102026204153_iXBRL_WEB.html",
                "INTEGRATED_FILING_INDAS_204497_26102026204416_iXBRL_WEB.html",
                "INTEGRATED_FILING_INDAS_207828_31102026154333_iXBRL_WEB.html",
                "INTEGRATED_FILING_INDAS_209748_04112026191644_iXBRL_WEB.html"
        };
        String[] dates = {"2026-10-29","2026-10-26","2026-10-31","2026-11-04"};
        String[] priorSources = {
                "INTEGRATED_FILING_INDAS_122458_28102025205851_iXBRL_WEB.html",
                "INTEGRATED_FILING_INDAS_122006_27102025231742_iXBRL_WEB.html",
                "INTEGRATED_FILING_INDAS_124049_01112025150113_iXBRL_WEB.html",
                "INTEGRATED_FILING_INDAS_126130_11112025183926_iXBRL_WEB.html"
        };
        String[] openingSources = {
                "INTEGRATED_FILING_INDAS_155516_04052026213047_iXBRL_WEB.html",
                "INTEGRATED_FILING_INDAS_154453_29042026223550_iXBRL_WEB.html",
                "INTEGRATED_FILING_INDAS_155253_02052026155329_iXBRL_WEB.html",
                "INTEGRATED_FILING_INDAS_156058_07052026182427_iXBRL_WEB.html"
        };
        String[] priorDates = {"2025-10-28","2025-10-27","2025-11-01","2025-11-11"};
        String[] openingDates = {"2026-05-04","2026-04-29","2026-05-02","2026-05-07"};
        double[][] expected = {{10.01,39.14,37.32},{29.93,33.01,21.30},{23.70,52.72,28.90},{34.10,64.70,45.21}};
        for(int i=0;i<companies.length;i++) {
            var v = companies[i];
            var current = new NseFiledFundamentalsService.Filing(LocalDate.parse("2026-09-30"), LocalDate.parse(dates[i]), "Consolidated", BASE+sources[i]);
            var prior = new NseFiledFundamentalsService.Filing(LocalDate.parse("2025-09-30"), LocalDate.parse(priorDates[i]), "Consolidated", BASE+priorSources[i]);
            var opening = new NseFiledFundamentalsService.Filing(LocalDate.parse("2026-03-31"), LocalDate.parse(openingDates[i]), "Consolidated", BASE+openingSources[i]);
            var now = new NseFiledFundamentalsService.Statement(v[0],v[2],v[3],v[4],v[5],LocalDate.parse("2026-04-01"),100000);
            var previous = new NseFiledFundamentalsService.Statement(v[1],null,null,null,null,null,100000);
            var beginning = new NseFiledFundamentalsService.Statement(null,null,null,null,v[6],null,100000);
            var result = NseFiledFundamentalsService.derive(current,now,prior,previous,opening,beginning);
            assertThat((Double)result.get("revenue_yoy_pct")).isCloseTo(expected[i][0],org.assertj.core.data.Offset.offset(0.03));
            assertThat((Double)result.get("opm_pct")).isCloseTo(expected[i][1],org.assertj.core.data.Offset.offset(0.03));
            assertThat((Double)result.get("roe_pct")).isCloseTo(expected[i][2],org.assertj.core.data.Offset.offset(0.03));
        }
    }

    @Test
    void derivesOnlyComparableQuarterlyProfitAndDilutedEps() {
        var current=new NseFiledFundamentalsService.Filing(LocalDate.parse("2026-09-30"),LocalDate.parse("2026-10-29"),"Consolidated",CURRENT);
        var prior=new NseFiledFundamentalsService.Filing(LocalDate.parse("2025-09-30"),LocalDate.parse("2025-10-29"),"Consolidated",PRIOR);
        var now=new NseFiledFundamentalsService.Statement(null,null,null,500d,null,null,100000,120d,4d);
        var before=new NseFiledFundamentalsService.Statement(null,null,null,100d,null,null,100000,100d,2d);
        var result=NseFiledFundamentalsService.derive(current,now,prior,before,null,null);
        assertThat(result).containsEntry("reported_profit_yoy_pct",20d).containsEntry("diluted_eps_yoy_pct",100d);
        var loss=new NseFiledFundamentalsService.Statement(null,null,null,100d,null,null,100000,-100d,-2d);
        assertThat(NseFiledFundamentalsService.derive(current,now,prior,loss,null,null))
                .doesNotContainKeys("reported_profit_yoy_pct","diluted_eps_yoy_pct");
    }

    @Test
    void rejectsWrongSymbolAndFutureFiling() {
        var record = new NseFiledFundamentalsService.Filing(LocalDate.parse("2026-09-30"), LocalDate.parse("2026-10-29"), "Consolidated", CURRENT);
        assertThat(NseFiledFundamentalsService.parseStatement(filing("30-09-2026","120","78","6","50","220"), record, "OTHER")).isNull();
        assertThat(NseFiledFundamentalsService.parseStatement(filing("30-06-2026","120","78","6","50","220"), record, "SAMPLE")).isNull();
    }
}

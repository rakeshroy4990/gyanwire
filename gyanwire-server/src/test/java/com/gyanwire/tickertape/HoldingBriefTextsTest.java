package com.gyanwire.tickertape;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class HoldingBriefTextsTest {

    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    void readsTheSearchIdTargetAndConsensus() throws Exception {
        assertThat(HoldingBriefTexts.scId(mapper.readTree("""
                {"success":1,"data":[{"id":"IT","shortName":"Infosys"},{"id":"INFY","shortName":"Other"}]}
                """), "INFY")).isEqualTo("INFY");
        assertThat(HoldingBriefTexts.scId(mapper.readTree("""
                {"success":1,"data":[{"id":"IT","shortName":"Infosys"}]}
                """), "INFY")).isEqualTo("IT");

        HoldingBriefTexts.Target target = HoldingBriefTexts.target(mapper.readTree("""
                {"success":1,"data":{"high":"1627","mean":"1193","low":"950","displayLock":"Y"}}
                """));
        assertThat(target.mean()).isEqualTo("1193");
        assertThat(target.high()).isEqualTo("1627");
        assertThat(target.low()).isEqualTo("950");
        assertThat(HoldingBriefTexts.median(mapper.readTree("""
                {"nodes":[{"data":[
                  {"avg":1,"median":2,"low":3,"high":4,"numPriceTargets":5},
                  966.08,950,830,1270,40
                ]}]}
                """))).isEqualTo("950");
        assertThat(HoldingBriefTexts.median(mapper.readTree("{\"nodes\":[]}"))).isEmpty();

        HoldingBriefTexts.Consensus consensus = HoldingBriefTexts.consensus(mapper.readTree("""
                {"success":1,"data":{"ratings":[{"name":"Buy","value":"22"},{"name":"Hold","value":"41"}],"finalRating":"Outperform","analystCount":"41"}}
                """));
        assertThat(consensus.label()).isEqualTo("Outperform");
        assertThat(consensus.analysts()).isEqualTo("41");
        assertThat(consensus.ratings()).hasSize(2);
    }

    @Test
    void keepsTheLatestCallPerHouseIncludingASell() throws Exception {
        List<Map<String, String>> calls = HoldingBriefTexts.calls(mapper.readTree("""
                {"success":1,"data":[
                  {"organization":"ICICI Securities","recommend_flag":"SELL","target_price":"940","target_price_date":"2026-07-24"},
                  {"organization":"ICICI Securities","recommend_flag":"BUY","target_price":"1200","target_price_date":"2026-01-01"},
                  {"organization":"Motilal Oswal","recommend_flag":"BUY","target_price":"1300","target_price_date":"24/10/2026"},
                  {"organization":"","recommend_flag":"SELL","target_price":"800","target_price_date":"2026-10-01"}
                ]}
                """));
        assertThat(calls).extracting(row -> row.get("name") + " " + row.get("stance") + " " + row.get("target"))
                .containsExactly("Motilal Oswal Buy 1300", "ICICI Securities Sell 940");
        assertThat(calls.get(0).get("date")).isEqualTo("2026-10-24");
        assertThat(calls.get(1).get("date")).isEqualTo("2026-07-24");
        assertThat(HoldingBriefTexts.calls(mapper.readTree("{\"success\":0}"))).isEmpty();
    }

    @Test
    void keepsTheLatestTargetWhenTheFlagIsBlankOrTheHouseNameLosesASpace() throws Exception {
        List<Map<String, String>> calls = HoldingBriefTexts.calls(mapper.readTree("""
                {"success":1,"data":[
                  {"organization":"Motilal Oswal","recommend_flag":"-","target_price":"1200","target_price_date":"2026-11-04","heading":"Buy Home First Finance; target of Rs 1200: Motilal Oswal","stock_data":{"current":{"recommend_flag":""}}},
                  {"organization":"Motilal Oswal","recommend_flag":"BUY","target_price":"1425","target_price_date":"2026-07-28"},
                  {"organization":"Prabhudas Lilladher","recommend_flag":"-","target_price":"1783","target_price_date":"2026-11-06","heading":"Accumulate Blue Star; target of Rs 1783: Prabhudas Lilladher"},
                  {"organization":"Prabhudas Lilladher","recommend_flag":"BUY","target_price":"1900","target_price_date":"2026-07-01"},
                  {"organization":"Anand Rathi","recommend_flag":"BUY","target_price":"2430","target_price_date":"2026-10-09"},
                  {"organization":"AnandRathi","recommend_flag":"HOLD","target_price":"4432","target_price_date":"2024-10-14"},
                  {"organization":"ICICI Securities","recommend_flag":"SELL","target_price":"900","target_price_date":"2026-10-01","heading":"Buy ignored when the flag is a sell"},
                  {"organization":"Motilal Oswal Private Wealth","recommend_flag":"BUY","target_price":"2150","target_price_date":"2026-01-09"}
                ]}
                """));
        assertThat(calls).extracting(row -> row.get("name") + " " + row.get("stance") + " " + row.get("target"))
                .containsExactly(
                        "Prabhudas Lilladher Buy 1783",
                        "Motilal Oswal Buy 1200",
                        "Anand Rathi Buy 2430",
                        "ICICI Securities Sell 900",
                        "Motilal Oswal Private Wealth Buy 2150");
        assertThat(calls).filteredOn(row -> "Motilal Oswal".equals(row.get("name")))
                .extracting(row -> row.get("date"))
                .containsExactly("2026-11-04");
    }

    @Test
    void keepsALaterSellWhenAnOlderHigherTargetIsListedFirst() throws Exception {
        List<Map<String, String>> calls = HoldingBriefTexts.calls(mapper.readTree("""
                {"success":1,"data":[
                  {"organization":"ICICI Securities","recommend_flag":"BUY","target_price":"1400","target_price_date":"2026-01-01"},
                  {"organization":"ICICI Securities","recommend_flag":"SELL","target_price":"940","target_price_date":"2026-07-24"},
                  {"organization":"Anand Rathi","recommend_flag":"BUY","target_price":"2430","target_price_date":"2024-10-14"},
                  {"organization":"AnandRathi","recommend_flag":"SELL","target_price":"1800","target_price_date":"2026-11-02"},
                  {"organization":"Jefferies","recommend_flag":"-","target_price":"900","target_price_date":"2026-08-01","heading":"Jefferies moves the stock to Sell","stock_data":{"current":{"recommend_flag":""}}},
                  {"organization":"Nomura","recommend_flag":"","target_price":"870","target_price_date":"2026-09-01","heading":"Underperform rating, target Rs 870"}
                ]}
                """));
        assertThat(calls).extracting(row -> row.get("name") + " " + row.get("stance") + " " + row.get("target"))
                .containsExactly(
                        "AnandRathi Sell 1800",
                        "Nomura Sell 870",
                        "Jefferies Sell 900",
                        "ICICI Securities Sell 940");
    }

    @Test
    void keepsANamedTargetWhenTheStanceIsUnknownAndADatedNoteReplacesAnUndatedOne() throws Exception {
        List<Map<String, String>> calls = HoldingBriefTexts.calls(mapper.readTree("""
                {"success":1,"data":[
                  {"organization":"Choice","recommend_flag":"-","target_price":"700","heading":"Target only","stock_data":{"current":{"recommend_flag":""}}},
                  {"organization":"Choice","recommend_flag":"BUY","target_price":"650","target_price_date":"2026-08-01"},
                  {"organization":"Emkay","recommend_flag":"","target_price":"500","target_price_date":"2026-06-01","heading":"Positive view, target Rs 500"}
                ]}
                """));
        assertThat(calls).extracting(row -> row.get("name") + " " + row.get("target"))
                .containsExactly("Choice 650", "Emkay 500");
        assertThat(calls.get(0).get("stance")).isEqualTo("Buy");
        assertThat(calls.get(1).get("stance")).isNull();
    }

    @Test
    void keepsEveryHouseNoteWithItsHeadingAndResearchPdf() throws Exception {
        List<Map<String, String>> notes = HoldingBriefTexts.notes(mapper.readTree("""
                {"success":1,"data":[
                  {"organization":"ICICI Securities","recommend_flag":"BUY","target_price":"920","target_price_date":"2026-10-18","heading":"Buy HDFC Bank; target of Rs 920: ICICI Securities","attachment":"https://images.moneycontrol.com/static-mcnews/2026/10/hdfc-icici.pdf"},
                  {"organization":"ICICI Securities","recommend_flag":"BUY","target_price":"900","target_price_date":"2026-10-04","heading":"Buy HDFC Bank; target of Rs 900: ICICI Securities","attachment":"https://images.moneycontrol.com/static-mcnews/2026/10/hdfc-icici-old.pdf"},
                  {"organization":"Emkay Global Financial Services","recommend_flag":"BUY","target_price":"1050","target_price_date":"2026-10-18","heading":"Buy HDFC Bank; target of Rs 1050: Emkay Global Financial","attachment":"javascript:alert(1)"},
                  {"organization":"Axis Securities","recommend_flag":"","target_price":"","heading":"","attachment":"https://images.moneycontrol.com/static-mcnews/2026/10/hdfc-axis.pdf"},
                  {"organization":"","recommend_flag":"SELL","target_price":"800","heading":"No house"}
                ]}
                """));
        assertThat(notes).extracting(row -> row.get("name") + " " + row.get("target") + " " + row.get("heading"))
                .containsExactly(
                        "ICICI Securities 920 Buy HDFC Bank; target of Rs 920: ICICI Securities",
                        "Emkay Global Financial Services 1050 Buy HDFC Bank; target of Rs 1050: Emkay Global Financial",
                        "ICICI Securities 900 Buy HDFC Bank; target of Rs 900: ICICI Securities",
                        "Axis Securities null null");
        assertThat(notes.get(0).get("url")).isEqualTo("https://images.moneycontrol.com/static-mcnews/2026/10/hdfc-icici.pdf");
        assertThat(notes.get(1).get("url")).isNull();
        assertThat(notes.get(3).get("url")).isEqualTo("https://images.moneycontrol.com/static-mcnews/2026/10/hdfc-axis.pdf");
        assertThat(notes.get(0).get("stance")).isEqualTo("Buy");
        assertThat(notes.get(0).get("date")).isEqualTo("2026-10-18");
        assertThat(HoldingBriefTexts.notes(mapper.readTree("{\"success\":0}"))).isEmpty();
    }

    @Test
    void keepsSectorOnlyForTheSameTicker() throws Exception {
        var info = mapper.readTree("""
                {"success":true,"data":{"info":{"sector":"IT Services & Consulting","name":"Infosys Limited","ticker":"INFY"}}}
                """);
        assertThat(HoldingBriefTexts.sector(info, "INFY")).isEqualTo("IT Services & Consulting");
        assertThat(HoldingBriefTexts.companyName(info, "TCS")).isEmpty();
    }

    @Test
    void readsTheTickertapeSidForTheSameTicker() throws Exception {
        var search = mapper.readTree("""
                {"success":true,"data":{"searchResults":[
                  {"sid":"HDBK","stock":{"info":{"ticker":"HDFCBANK"}}},
                  {"sid":"HDFC","stock":{"info":{"ticker":"HDFC"}}}
                ]}}
                """);
        assertThat(HoldingBriefTexts.tickertapeSid(search, "HDFCBANK")).isEqualTo("HDBK");
        assertThat(HoldingBriefTexts.tickertapeSid(search, "TCS")).isEmpty();
    }

    @Test
    void dropsHeadlinesThatNameAnotherTickerOrALookalikeWord() {
        String company = "Computer Age Management Services Ltd";
        assertThat(HoldingBriefTexts.mentionsHolding(
                "Cascadia Minerals Ltd. (CAM) Gentile Raises Stake to 10.34% After Share Acquisition - TradingView",
                "CAMS", company)).isFalse();
        assertThat(HoldingBriefTexts.mentionsHolding(
                "Quechua community in Peru builds up Andean bear camera trap project on their own reserve - news - Mongabay",
                "CAMS", company)).isFalse();
        assertThat(HoldingBriefTexts.mentionsHolding(
                "PROJECT: DASH CAMS - ROAD SAFETY, CRIME PREVENTION AND EVIDENCE COLLECTION - Mike Bolhuis Specialised Security Services",
                "CAMS", company)).isFalse();
        assertThat(HoldingBriefTexts.mentionsHolding(
                "CAMS promoter raises stake after block deal - Economic Times",
                "CAMS", company)).isTrue();
        assertThat(HoldingBriefTexts.mentionsHolding(
                "Computer Age Management Services wins a record-keeping order - Mint",
                "CAMS", company)).isTrue();
        assertThat(HoldingBriefTexts.mentionsHolding(
                "Bank of Baroda promoter raises stake - Mint",
                "BANKBARODA", "Bank of Baroda Ltd")).isTrue();
        assertThat(HoldingBriefTexts.headline(
                "Cascadia Minerals Ltd. (CAM) Gentile Raises Stake to 10.34% After Share Acquisition - TradingView")).isNotNull();
        assertThat(HoldingBriefTexts.headline(
                "Quechua community in Peru builds up Andean bear camera trap project on their own reserve - news - Mongabay")).isNotNull();
    }

    @Test
    void keepsABrokerCallWithTheHouseTheRatingAndTheTarget() {
        HoldingBriefTexts.Headline call = HoldingBriefTexts.headline(
                "Thermax jumps 10% after Morgan Stanley hikes target price to Rs 4,500, maintains Overweight - Economic Times");
        assertThat(call.kind()).isEqualTo("broker");
        assertThat(call.broker()).isEqualTo("Morgan Stanley");
        assertThat(call.stance()).isEqualTo("Buy");
        assertThat(call.target()).isEqualTo("4500");
        assertThat(call.source()).isEqualTo("Economic Times");

        HoldingBriefTexts.Headline fromSnippet = HoldingBriefTexts.headline(
                "Thermax shares surge after Morgan Stanley upgrade - Mint",
                "Morgan Stanley upgraded the stock to Overweight and set a target of Rs 3,850.");
        assertThat(fromSnippet.kind()).isEqualTo("broker");
        assertThat(fromSnippet.stance()).isEqualTo("Buy");
        assertThat(fromSnippet.target()).isEqualTo("3850");

        HoldingBriefTexts.Headline sell = HoldingBriefTexts.headline(
                "Morgan Stanley downgrades Thermax to Underweight, cuts target to Rs 2,800 - Reuters");
        assertThat(sell.stance()).isEqualTo("Sell");
        assertThat(sell.target()).isEqualTo("2800");

        HoldingBriefTexts.Headline stake = HoldingBriefTexts.headline(
                "Morgan Stanley raises stake in Infosys - Mint");
        assertThat(stake.kind()).isEqualTo("investor");
        assertThat(stake.broker()).isEmpty();
    }

    @Test
    void keepsHeadlinesAboutInvestorsProjectsAndMajorEvents() {
        HoldingBriefTexts.Headline investor = HoldingBriefTexts.headline(
                "Promoter cuts stake in Infosys ahead of results - Mint");
        assertThat(investor.kind()).isEqualTo("investor");
        assertThat(investor.source()).isEqualTo("Mint");
        assertThat(investor.title()).isEqualTo("Promoter cuts stake in Infosys ahead of results");

        assertThat(HoldingBriefTexts.headline("Infosys wins order for a new campus plant - ET").kind())
                .isEqualTo("project");
        assertThat(HoldingBriefTexts.headline("Infosys profit rises on higher guidance - BS").kind())
                .isEqualTo("major");
        assertThat(HoldingBriefTexts.headline("Infosys Limited (INFY) stock price, news, quote and history - Yahoo"))
                .isNull();
        assertThat(HoldingBriefTexts.headline("Infosys opens a new office in Pune - Mint")).isNull();
    }

    @Test
    void treatsRewordedCopiesAsOneStoryAndKeepsADifferentStake() {
        assertThat(HoldingBriefTexts.sameStory(
                "Motilal Oswal MF buys over Rs 30 crore shares in Spectrum Electrical; Fidelity sells 2.69% stake in CAMS",
                "Motilal Oswal MF buys stake in Spectrum Electrical; Fidelity offloads 2.69% stake in CAMS")).isTrue();
        assertThat(HoldingBriefTexts.sameStory(
                "Fidelity sells 2.69% stake in CAMS",
                "Fidelity buys 2.69% stake in CAMS")).isFalse();
        assertThat(HoldingBriefTexts.sameStory(
                "Morgan Stanley hikes target price to Rs 4,500 on Infosys",
                "Goldman Sachs hikes target price to Rs 4,200 on Infosys")).isFalse();
        assertThat(HoldingBriefTexts.sameStory(
                "Promoter cuts stake in Infosys",
                "Fidelity sells 2.69% stake in Infosys")).isFalse();
    }

    @Test
    void dropsUndatedAndPreSplitNotesAndKeepsADatetimeStamp() {
        List<Map<String, String>> notes = HoldingBriefTexts.recentNotes(List.of(
                Map.of("name", "ICICI Securities", "target", "920", "date", "2026-10-18"),
                Map.of("name", "Geojit Financial Services", "target", "2192", "date", "2025-05-06"),
                Map.of("name", "Sharekhan", "target", "2100", "date", "2025-05-06T00:00:00"),
                Map.of("name", "LKP Securities", "target", "2173")
        ), java.time.LocalDate.of(2026, 12, 24));
        assertThat(notes).extracting(row -> row.get("name") + " " + row.get("target"))
                .containsExactly("ICICI Securities 920");
    }

    @Test
    void dropsUndatedAndOldHeadlinesIncludingRfcDatesFromASavedBrief() {
        List<Map<String, String>> stories = HoldingBriefTexts.recentStories(List.of(
                Map.of("title", "HDFC Bank raises deposit rates", "publishedAt", "2026-12-15T10:00:00Z"),
                Map.of("title", "HDFC Bank merger update", "publishedAt", "Tue, 02 Dec 2025 10:00:00 GMT"),
                Map.of("title", "HDFC Bank old broker note", "publishedAt", "2026-10-04T07:00:00Z"),
                Map.of("title", "HDFC Bank undated headline")
        ), java.time.Instant.parse("2026-12-24T00:00:00Z"));
        assertThat(stories).extracting(row -> row.get("title"))
                .containsExactly("HDFC Bank raises deposit rates");
    }
}

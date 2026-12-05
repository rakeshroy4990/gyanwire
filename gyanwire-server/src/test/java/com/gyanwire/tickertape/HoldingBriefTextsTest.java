package com.gyanwire.tickertape;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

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
    void keepsSectorOnlyForTheSameTicker() throws Exception {
        var info = mapper.readTree("""
                {"success":true,"data":{"info":{"sector":"IT Services & Consulting","name":"Infosys Limited","ticker":"INFY"}}}
                """);
        assertThat(HoldingBriefTexts.sector(info, "INFY")).isEqualTo("IT Services & Consulting");
        assertThat(HoldingBriefTexts.companyName(info, "TCS")).isEmpty();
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
}

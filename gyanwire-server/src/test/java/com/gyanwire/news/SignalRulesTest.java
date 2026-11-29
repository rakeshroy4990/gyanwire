package com.gyanwire.news;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class SignalRulesTest {

    @Test
    void marketFlowCommentaryIsFyi() {
        assertThat(SignalRules.detect(
                "FIIs dump Indian stocks for eight straight weeks: Is a reversal on the cards or more pain ahead?"))
                .isEqualTo("fyi");
        assertThat(SignalRules.detect("FPIs selling Indian equities for a sixth week"))
                .isEqualTo("fyi");
    }

    @Test
    void bureaucraticProcessWithoutNewRuleIsFyi() {
        assertThat(SignalRules.detect(
                "National Formulary of India lists drugs not approved by CDSCO, DCGI seeks explanation from IPC"))
                .isEqualTo("fyi");
        assertThat(SignalRules.detect("Regulator seeks clarification from the company on its filing"))
                .isEqualTo("fyi");
    }

    @Test
    void notApprovedDoesNotBecomeApproval() {
        assertThat(SignalRules.detect("Panel lists drugs not approved by CDSCO for hospital use"))
                .isEqualTo("fyi");
        assertThat(SignalRules.detect("CDSCO approves a paediatric heart valve"))
                .isEqualTo("approval");
    }

    @Test
    void marketPlumbingAndCheckDetailsAreFyiNotLaunch() {
        assertThat(SignalRules.detect(
                "Sebi notifies new settlement rule; unveils formula, fast-track route. Check details"))
                .isEqualTo("fyi");
        assertThat(SignalRules.detect("NSE announces trading holiday for Diwali Muhurat session"))
                .isEqualTo("fyi");
        assertThat(SignalRules.detect("Sebi’s CAS guidelines likely within a week, says chief Tuhin Kanta Pandey"))
                .isEqualTo("fyi");
        assertThat(SignalRules.detect("Zerodha launches a new mutual fund screener for retail investors"))
                .isEqualTo("launch");
    }

    @Test
    void commodityCommentaryIsFyi() {
        assertThat(SignalRules.detect(
                "Brent commands a war premium as Middle East supply risks keep oil"))
                .isEqualTo("fyi");
        assertThat(SignalRules.detect("WTI holds a risk premium as traders watch crude"))
                .isEqualTo("fyi");
        assertThat(SignalRules.detect("HPCL launches a prepaid fuel card for truck fleets"))
                .isEqualTo("launch");
    }

    @Test
    void dailyGoldCityRateRoundupsAreFyi() {
        assertThat(SignalRules.detect(
                "Today’s Gold Rate in India October 16: Gold prices steady in Coimbatore, Nagpur, Visakhapatnam, Surat, Jaipur"))
                .isEqualTo("fyi");
        assertThat(SignalRules.detect(
                "Today's Gold Rate in India October 16: Gold prices steady in Delhi, Mumbai, Kolkata, Chennai, Bengaluru"))
                .isEqualTo("fyi");
        assertThat(SignalRules.detect("Silver rate in India holds steady as jewellery demand softens"))
                .isEqualTo("fyi");
        assertThat(SignalRules.detect("Broker cuts equity trading fees after SEBI circular"))
                .isEqualTo("regulation");
    }

    @Test
    void plantInspectionObservationsAreFyi() {
        assertThat(SignalRules.detect(
                "Dr Reddy’s Laboratories receives two observations for Andhra Pradesh facility"))
                .isEqualTo("fyi");
        assertThat(SignalRules.detect("Sun Pharma gets Form 483 for its Halol plant"))
                .isEqualTo("fyi");
        assertThat(SignalRules.detect("USFDA completes inspection of the Goa facility"))
                .isEqualTo("fyi");
        assertThat(SignalRules.detect("Dr Reddy’s recalls a batch after the plant observations"))
                .isEqualTo("shortage");
        assertThat(SignalRules.detect("CDSCO approves a paediatric heart valve"))
                .isEqualTo("approval");
    }

    @Test
    void fyiHasNoActionability() {
        assertThat(SignalRules.isFyi("fyi")).isTrue();
        assertThat(SignalRules.actionability("fyi")).isZero();
        assertThat(SignalRules.isTemplateWhy(SignalRules.whyIdea("fyi", "Share Market"))).isTrue();
        assertThat(SignalRules.isTemplateWhy("Lab owners in Delhi must file logs before 1 November.")).isFalse();
        assertThat(SignalRules.whyIdea("fyi", "Share Market")).contains("News only");
        assertThat(SignalRules.whyIdea("funding", "AI", "Karta AI Raises $3 Mn"))
                .contains("Karta AI could pay")
                .doesNotContain("Raises")
                .doesNotContain("the funded company");
        assertThat(SignalRules.worthIdea("funding")).isTrue();
        assertThat(SignalRules.worthIdea("fyi")).isFalse();
        assertThat(SignalRules.worthIdea("research")).isFalse();
    }

    @Test
    void whyLinesNeverEmbedHalfAHeadline() {
        assertThat(SignalRules.whyIdea("regulation", "AI", "Want to buy your kid an AI toy this Christmas? Not in New York"))
                .isEqualTo("Compliance leads could pay for a one-page brief on what this rule changes.");
        assertThat(SignalRules.whyIdea("funding", "AI", "Maple raises $5.3M to build AI products"))
                .startsWith("Suppliers and rivals of Maple could pay");
        assertThat(SignalRules.whyIdea("launch", "AI", "UK financial watchdog delivers AI warning"))
                .startsWith("Early users of this launch could pay");
        assertThat(SignalRules.whyIdea("funding", "AI", "Sarvam's Token Factory Raises India's AI Inference Stakes"))
                .contains("rivals of Sarvam could pay");
        assertThat(SignalRules.whyIdea("pricing", "Medical", "Exclusive: Bewakoof Cofounder Launches AI Assistant"))
                .isEqualTo("Buyers comparing these prices could pay for a simple price tracker. Education, admin, or logistics only.");
    }

    @Test
    void entityTipReadsNamesOnly() {
        assertThat(SignalRules.entityTip("David Fincher is being dragged for AI use")).isEqualTo("David Fincher");
        assertThat(SignalRules.entityTip("Exclusive: Bewakoof Cofounder Prabhkiran Singh Launches")).isEqualTo("Bewakoof");
        assertThat(SignalRules.entityTip("Scaler Cofounder Anshuman Singh Unveils Arcfront")).isEqualTo("Scaler");
        assertThat(SignalRules.entityTip("How to file taxes")).isEmpty();
        assertThat(SignalRules.entityTip("India approves new rules")).isEmpty();
        assertThat(SignalRules.entityTip(null)).isEmpty();
    }
}

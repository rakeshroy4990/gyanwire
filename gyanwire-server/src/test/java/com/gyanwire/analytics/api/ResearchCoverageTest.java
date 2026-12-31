package com.gyanwire.analytics.api;
import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class ResearchCoverageTest {
    private Map<?,?> domain(Map<String,Object> input,String key) {
        return (Map<?,?>)ResearchCoverage.describe(input,"2026-12-28").get(key);
    }
    @Test void insurerFieldsAreReportedAsAvailableEvidence() {
        Map<String,Object> stock=Map.of("found",true,"fundamentals",Map.of("solvency_ratio",1.8,"vnb_margin_pct",15,"persistency_pct",88,"p_ev",0.9));
        assertEquals("OK",domain(stock,"financials").get("reasonCode"));
        assertTrue(((List<?>)domain(stock,"financials").get("availableFields")).containsAll(List.of("solvency_ratio","vnb_margin_pct","persistency_pct")));
        assertEquals(List.of("p_ev"),domain(stock,"valuation").get("availableFields"));
    }

    @Test void rawAndRestoredAreDistinct() {
        Map<String,Object> archive=Map.of("found",true,"coverage",Map.of("basis","RAW_UNVERIFIED_ACTIONS"));
        assertEquals("UNVERIFIED_ACTIONS",domain(archive,"history").get("reasonCode"));
        assertEquals("OK",domain(Map.of("found",true,"exchangeSnapshot",archive),"history").get("reasonCode"));
        assertEquals("ARCHIVE_GAP",domain(Map.of("found",true,"coverage",Map.of("missingArchives",1)),"history").get("reasonCode"));
    }
    @Test void noTradesDoesNotEraseFinancials() {
        Map<String,Object> stock=Map.of("found",false,"listingId",1,"issuerSymbol","S","fundamentals",Map.of("revenue_yoy_pct",0));
        assertEquals("NO_TRADES",domain(stock,"history").get("reasonCode"));
        assertEquals(List.of("revenue_yoy_pct"),domain(stock,"growth").get("availableFields"));
        assertFalse(stock.containsKey("research"));
    }
    @Test void identities() {
        assertEquals(false,ResearchCoverage.describe(Map.of("found",false),"today").get("listingResolved"));
        assertEquals(true,ResearchCoverage.describe(Map.of("found",true),"today").get("issuerResolved"));
        assertEquals("NO_ISSUER_MATCH",domain(Map.of("listingId",1,"found",true,"exchange","BSE"),"growth").get("reasonCode"));
        assertEquals("AMBIGUOUS_LISTING",domain(Map.of("found",false,"message","Select a specific exchange"),"history").get("reasonCode"));
    }

    @Test void unavailableDirectoryNeverSubstitutesAnExplicitListing() {
        assertEquals(false,QuantAnalyticsController.withoutDirectory("ABC",null,"BSE").get("found"));
        assertEquals(false,QuantAnalyticsController.withoutDirectory("ABC",42L,"NSE").get("found"));
        assertNull(QuantAnalyticsController.withoutDirectory("ABC",null,"NSE"));
    }
}

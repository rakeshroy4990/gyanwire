package com.gyanwire.stocks;

import com.gyanwire.cache.WebResponseStore;
import org.junit.jupiter.api.Test;
import java.time.Instant;
import java.util.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class ValuationObservationHistoryTest {
    private static final Instant CUTOFF=Instant.parse("2026-12-29T12:00:00Z");
    private static final String ID="INE123A01012:FIX";
    private static final String PREFIX="/api/analytics/valuation-history?issuer="+ID+"&month=";
    private static Map<String,Object> evidence(String observed) {
        return Map.of("source","YAHOO_LIVE_FUNDAMENTALS","period","2026-09-30","retrievedAt",observed);
    }
    private static Map<String,Object> sample(Map<String,Object> facts) {
        return Map.of("symbol","FIX","issuerSymbol","FIX","isin","INE123A01012","fundamentals",facts);
    }
    @Test void recordsOnlyExplicitDatedMultiplesUsingObservationMonthAndIdentity() {
        var store=mock(WebResponseStore.class);
        var e=evidence("2026-12-28T10:00:00Z");
        var facts=Map.<String,Object>of("trailing_pe",20d,"pe",22d,"pb",2d,"forward_pe",18d,
                "metricEvidence",Map.of("trailing_pe",e,"pe",e,"pb",e,"forward_pe",e));
        var pb=Map.<String,Object>of("identity",ID,"metric","pb","value",2d,"source","YAHOO_LIVE_FUNDAMENTALS",
                "period","2026-09-30","observedAt","2026-12-28T10:00:00Z","month","2026-12");
        when(store.valuationMonths(PREFIX+"2021-12",PREFIX+"2027-01")).thenReturn(List.of(pb,Map.of("identity","OTHER")));
        assertThat(ValuationObservationHistory.observe(store,sample(facts),CUTOFF)).containsEntry("observations",List.of(pb));
        verify(store).rememberValuationMonth(eq(PREFIX+"2026-12:trailing_pe"),argThat(m->m.get("value").equals(20d)));
        verify(store).rememberValuationMonth(PREFIX+"2026-12:pb",pb);
        verify(store,times(2)).rememberValuationMonth(anyString(),anyMap());
    }
    @Test void rejectsStaleFutureMissingEvidenceAndKnownNegativeDenominator() {
        var store=mock(WebResponseStore.class);
        var facts=Map.<String,Object>of("trailing_pe",20d,"eps_ttm",-1d,"pb",2d,"metricEvidence",Map.of(
            "trailing_pe",evidence("2026-12-28T10:00:00Z"),"pb",evidence("2026-12-30T10:00:00Z")));
        ValuationObservationHistory.observe(store,sample(facts),CUTOFF);
        var stale=Map.<String,Object>of("pb",2d,"metricEvidence",Map.of("pb",evidence("2026-12-01T10:00:00Z")));
        ValuationObservationHistory.observe(store,sample(stale),CUTOFF);
        verify(store,never()).rememberValuationMonth(anyString(),anyMap());
    }
    @Test void refusesUnresolvedIssuerAndSeparatesBseIdentity() {
        var store=mock(WebResponseStore.class);
        var facts=Map.<String,Object>of("pb",2d,"metricEvidence",Map.of("pb",evidence("2026-12-28T10:00:00Z")));
        var unresolved=new LinkedHashMap<>(sample(facts));unresolved.put("research",Map.of("issuerResolved",false));
        assertThat(ValuationObservationHistory.observe(store,unresolved,CUTOFF)).isEmpty();
        var bse=new LinkedHashMap<>(sample(facts));bse.put("issuerSymbol","FIX.BO");
        ValuationObservationHistory.observe(store,bse,CUTOFF);
        verify(store).rememberValuationMonth(eq("/api/analytics/valuation-history?issuer="+ID+".BO&month=2026-12:pb"),anyMap());
    }
}

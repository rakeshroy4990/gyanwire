package com.gyanwire.stocks;

import com.gyanwire.cache.WebResponseStore;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;

/** Forward-collected, issuer-specific market valuation snapshots. Never backdate
 * today's earnings or apply dividend-adjusted historical prices to current EPS. */
public final class ValuationObservationHistory {
    private static final ZoneId IST=ZoneId.of("Asia/Kolkata");
    private static final String SOURCE="YAHOO_LIVE_FUNDAMENTALS";
    private ValuationObservationHistory() {}

    public static Map<String,Object> observe(WebResponseStore store,Map<String,Object> stock,Instant cutoff) {
        if (stock==null || cutoff==null || Set.of("SUSPENDED","DELISTED").contains(Objects.toString(stock.get("status"),""))) return Map.of();
        String isin=Objects.toString(stock.get("isin"),"");
        String issuer=Objects.toString(stock.get("issuerSymbol"),"");
        if (!isin.matches("INE[A-Z0-9]{4}01[A-Z0-9]{2}[0-9]") || !issuer.matches("[A-Z0-9&_.-]{1,35}")) return Map.of();
        if (stock.get("research") instanceof Map<?,?> research && Boolean.FALSE.equals(research.get("issuerResolved"))) return Map.of();
        if (!(stock.get("fundamentals") instanceof Map<?,?> f)
                || !(f.get("metricEvidence") instanceof Map<?,?> evidence)) return Map.of();
        String identity=isin+":"+issuer;
        String prefix="/api/analytics/valuation-history?issuer="+identity+"&month=";
        YearMonth current=YearMonth.from(cutoff.atZone(IST));
        for(String key:List.of("trailing_pe","pb")) {
            Map<String,Object> observation=observation(f,evidence,key,identity,cutoff);
            if(observation.isEmpty()) continue;
            String observed=(String)observation.get("observedAt");
            YearMonth month=YearMonth.from(Instant.parse(observed).atZone(IST));
            store.rememberValuationMonth(prefix+month+":"+key,observation);
        }
        // The primary key bounds the query; no new table, migration or provider calls.
        List<Map<String,Object>> rows=store.valuationMonths(prefix+current.minusYears(5),prefix+current.plusMonths(1));
        return Map.of("identity",identity,"source",SOURCE,"basis","observed_monthly_provider_multiples",
                "observations",rows.stream().filter(r->identity.equals(r.get("identity"))).toList());
    }

    static Map<String,Object> observation(Map<?,?> f,Map<?,?> evidence,String key,String identity,Instant cutoff) {
        if (!(f.get(key) instanceof Number n) || !Double.isFinite(n.doubleValue()) || n.doubleValue()<=0
                || !(evidence.get(key) instanceof Map<?,?> field) || !SOURCE.equals(field.get("source"))
                || field.get("publishedAt")!=null) return Map.of();
        // A known nonpositive denominator vetoes the observation. A peer or
        // annual earnings field is never substituted for trailing EPS.
        String denominator=key.equals("trailing_pe")?"eps_ttm":"bookValue";
        if (f.get(denominator) instanceof Number d && d.doubleValue()<=0) return Map.of();
        if (key.equals("pb") && f.get("book_value_per_share") instanceof Number d && d.doubleValue()<=0) return Map.of();
        try {
            Instant retrieved=Instant.parse(String.valueOf(field.get("retrievedAt")));
            LocalDate period=LocalDate.parse(String.valueOf(field.get("period")).substring(0,10));
            LocalDate observed=retrieved.atZone(IST).toLocalDate();
            if (retrieved.isAfter(cutoff) || retrieved.isBefore(cutoff.minus(7,ChronoUnit.DAYS))
                    || period.isAfter(observed) || period.isBefore(observed.minusDays(200))) return Map.of();
            return Map.of("identity",identity,"metric",key,"value",n.doubleValue(),"source",SOURCE,
                    "period",period.toString(),"observedAt",retrieved.truncatedTo(ChronoUnit.SECONDS).toString(),"month",YearMonth.from(observed).toString());
        } catch (RuntimeException malformed) { return Map.of(); }
    }
}

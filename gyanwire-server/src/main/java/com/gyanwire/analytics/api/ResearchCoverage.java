package com.gyanwire.analytics.api;

import java.util.*;

/** Describes what arrived. Scoring still checks publication dates and suitability per metric. */
final class ResearchCoverage {
    private ResearchCoverage() {}

    static Map<String,Object> describe(Map<String,Object> stock, String asOf) {
        boolean found = Boolean.TRUE.equals(stock.get("found"));
        boolean listing = stock.get("listingId") != null || found;
        boolean issuer = listing && (stock.get("issuerSymbol") != null
                || ("NSE".equals(stock.get("exchange")) && "EQ".equals(stock.get("series")))
                || (found && stock.get("listingId") == null));
        Map<?,?> coverage = stock.get("coverage") instanceof Map<?,?> c ? c : Map.of();
        Map<?,?> facts = stock.get("fundamentals") instanceof Map<?,?> f ? f : Map.of();
        Map<?,?> quote = stock.get("currentQuote") instanceof Map<?,?> q ? q : Map.of();
        String reason = !listing ? (stock.get("message") instanceof String msg && msg.contains("specific exchange")
                ? "AMBIGUOUS_LISTING" : "UNRESOLVED_LISTING")
                : !found ? "NO_TRADES"
                : coverage.get("missingArchives") instanceof Number n && n.intValue()>0 ? "ARCHIVE_GAP"
                : !coverage.isEmpty() && !"TOTAL_RETURN".equals(coverage.get("basis")) ? "UNVERIFIED_ACTIONS" : "OK";
        var result = new LinkedHashMap<String,Object>();
        result.put("listingResolved", listing);
        result.put("issuerResolved", issuer);
        result.put("history", domain(stock, asOf, reason, List.of("start_date","end_date","trading_days")));
        result.put("quote", domain(quote, asOf, switch (Objects.toString(quote.get("status"), "")) {
            case "ok" -> "OK";
            case "stale" -> "STALE";
            case "rate_limited" -> "RATE_LIMITED";
            case "timeout" -> "PROVIDER_TIMEOUT";
            default -> "NO_QUOTE";
        }, List.of("price","session")));
        // These are diagnostic fields, never the sector-specific scoring denominator.
        var financial = List.of("roe_pct","opm_pct","debt_to_equity","roa_pct","nim","gnpa_pct","profit_margin_pct","ebitda_margin_pct","current_ratio","interest_coverage","annual_roe_pct","annual_profit_margin_pct","annual_operating_margin_pct","annual_debt_to_equity","annual_interest_coverage","vnb_margin","vnb_margin_pct","persistency","persistency_pct","solvency","solvency_ratio","aum_growth_pct","nnpa_pct","cet1_pct","capital_ratio","order_book","order_book_cr");
        var growth = new ArrayList<>(List.of("revenue_yoy_pct","earnings_yoy_pct","nii_yoy_pct","aum_growth_pct","premium_growth_pct"));
        for (String metric : List.of("revenue","profit","eps","operating_income","cfo","fcf","equity"))
            for (int years : List.of(1,3,5)) growth.add("growth_"+metric+"_"+years+"y_pct");
        var valuation=List.of("pe","trailing_pe","forward_pe","pb","ev_ebitda","eps_ttm","pev","p_ev","price_to_ev");
        for (String name : List.of("financials","growth","valuation")) {
            List<String> fields = name.equals("growth") ? growth : name.equals("valuation") ? valuation : financial;
            String status = !issuer ? "NO_ISSUER_MATCH" : facts.isEmpty() ? "NO_FILING"
                    : fields.stream().noneMatch(k -> facts.get(k)!=null) ? "MISSING_PERIOD" : "OK";
            result.put(name, domain(facts, asOf, status, fields));
        }
        return result;
    }

    private static Map<String,Object> domain(Map<?,?> data, String asOf, String reason, List<String> fields) {
        var available = fields.stream().filter(k -> data.get(k) != null).toList();
        var missing = fields.stream().filter(k -> data.get(k) == null).toList();
        return Map.of("reasonCode", reason, "asOf", asOf, "source", Objects.toString(data.get("source"),""),
                "status", "OK".equals(reason) ? (missing.isEmpty() ? "present" : "partial") : "limited",
                "availableFields", available, "missingFields", missing);
    }
}

package com.gyanwire.cache;

import com.fasterxml.jackson.core.type.TypeReference;

import java.util.Optional;
import java.util.List;
import java.util.Map;
import java.time.Duration;

/**
 * Durable copy of a successful web response, keyed like the API the page called.
 */
public interface WebResponseStore {

    static String fundamentals(String symbol) {
        return "/api/stocks/fundamentals?symbol=" + symbol;
    }

    static String chart(String symbol, int days) {
        return "/api/stocks/chart?symbol=" + symbol + "&days=" + days;
    }

    static String quote(String symbol) {
        return "/api/stocks/quote?symbol=" + symbol;
    }

    static String brief(String symbol) {
        return "/api/integrations/tickertape/brief?symbol=" + symbol;
    }

    void remember(String key, Object payload);

    <T> Optional<T> recall(String key, TypeReference<T> type);

    default <T> Optional<T> recallFresh(String key, TypeReference<T> type, Duration maxAge) {
        return Optional.empty();
    }

    /** Current/saved company snapshots, independent of availability of price history. */
    default List<String> comparableFundamentalSymbols(String sector, String industry, int limit) {
        return List.of();
    }

    /** Exact directory-matched BSE-only cached snapshots for display-only relative valuation. */
    default List<Map<String,Object>> comparableBseValuations(String sector,String industry,int limit) { return List.of(); }

    default List<Map<String,Object>> bseValuationCandidates(String sector,String industry,int limit) { return List.of(); }

    // One real provider observation per issuer/metric/month, using a separate
    // cache namespace. The write must not replace a more recent observation.
    default void rememberValuationMonth(String key, Map<String,Object> observation) {}
    default List<Map<String,Object>> valuationMonths(String fromKey,String untilKey) { return List.of(); }
}

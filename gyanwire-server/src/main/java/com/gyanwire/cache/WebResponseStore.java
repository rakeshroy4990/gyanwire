package com.gyanwire.cache;

import com.fasterxml.jackson.core.type.TypeReference;

import java.util.Optional;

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

    static String brief(String symbol) {
        return "/api/integrations/tickertape/brief?symbol=" + symbol;
    }

    void remember(String key, Object payload);

    <T> Optional<T> recall(String key, TypeReference<T> type);
}

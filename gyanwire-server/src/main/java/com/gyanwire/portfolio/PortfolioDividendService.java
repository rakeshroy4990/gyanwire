package com.gyanwire.portfolio;

import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Service
public class PortfolioDividendService {

    private final PortfolioDividendStore store;

    public PortfolioDividendService(PortfolioDividendStore store) {
        this.store = store;
    }

    public Map<String, Object> load(UUID userId, String rawBroker) {
        String broker = normalizeBroker(rawBroker);
        if (userId == null) {
            throw new IllegalArgumentException("Sign in to load saved dividends.");
        }
        return store.load(userId, broker).orElseGet(PortfolioDividendStore::emptyPayload);
    }

    public Map<String, Object> save(UUID userId, String rawBroker, Map<String, Object> body) {
        String broker = normalizeBroker(rawBroker);
        if (userId == null) {
            throw new IllegalArgumentException("Sign in to save dividends.");
        }
        Map<String, Object> payload = sanitize(body);
        store.save(userId, broker, payload);
        return payload;
    }

    static String normalizeBroker(String raw) {
        String broker = raw == null ? "" : raw.trim().toLowerCase(Locale.ROOT);
        if (!broker.equals("kite") && !broker.equals("tickertape")) {
            throw new IllegalArgumentException("Broker must be kite or tickertape.");
        }
        return broker;
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> sanitize(Map<String, Object> body) {
        Map<String, Object> source = body == null ? Map.of() : body;
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("dividends", mapOf(source.get("dividends")));
        out.put("dividendPerShare", mapOf(source.get("dividendPerShare")));
        out.put("dividendYields", mapOf(source.get("dividendYields")));
        out.put("quoted", mapOf(source.get("quoted")));
        out.put("names", mapOf(source.get("names")));
        out.put("lastDividends", mapOf(source.get("lastDividends")));
        Object events = source.get("events");
        out.put("events", events instanceof java.util.List<?> list ? list : java.util.List.of());
        Object total = source.get("totalYearly");
        if (total instanceof Number number && Double.isFinite(number.doubleValue())) {
            out.put("totalYearly", number.doubleValue());
        } else {
            out.put("totalYearly", totalYearlyFrom(out.get("dividends")));
        }
        return out;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> mapOf(Object raw) {
        if (raw instanceof Map<?, ?> map) {
            Map<String, Object> copy = new LinkedHashMap<>();
            for (Map.Entry<?, ?> entry : map.entrySet()) {
                if (entry.getKey() == null) continue;
                copy.put(String.valueOf(entry.getKey()), entry.getValue());
            }
            return copy;
        }
        return new LinkedHashMap<>();
    }

    @SuppressWarnings("unchecked")
    private static double totalYearlyFrom(Object dividends) {
        if (!(dividends instanceof Map<?, ?> map) || map.isEmpty()) return 0;
        double total = 0;
        for (Object value : map.values()) {
            if (!(value instanceof Map<?, ?> row)) continue;
            Object yearly = row.get("yearly");
            if (yearly instanceof Number number && Double.isFinite(number.doubleValue())) {
                total += number.doubleValue();
            }
        }
        return total;
    }
}

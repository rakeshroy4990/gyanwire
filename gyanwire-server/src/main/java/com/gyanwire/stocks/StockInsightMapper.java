package com.gyanwire.stocks;

import com.fasterxml.jackson.databind.JsonNode;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Maps provider payloads into the stock insight contract.
 * Missing values stay null — never invent numbers.
 */
public final class StockInsightMapper {

    private StockInsightMapper() {}

    public static Map<String, Object> normalize(Map<String, Object> raw, String symbol) {
        String ticker = cleanSymbol(symbol);
        if (ticker.isEmpty() && raw != null) {
            ticker = cleanSymbol(String.valueOf(raw.getOrDefault("symbol", "")));
        }
        Map<String, Object> out = blank(ticker);
        if (raw == null) {
            out.put("degraded", true);
            return out;
        }
        try {
            out.put("name", textOrNull(raw.get("name"), ticker));
            out.put("sector", textOrNull(raw.get("sector"), null));

            Map<String, Object> price = mapOf(
                    "value", numberOrNull(first(raw, "priceValue", "lastPrice", "ltp", "price")),
                    "asOf", textOrNull(raw.get("priceAsOf"), null)
            );
            if (raw.get("price") instanceof Map<?, ?> nested) {
                price.put("value", numberOrNull(nested.get("value")));
                price.put("asOf", textOrNull(nested.get("asOf"), null));
            }
            out.put("price", price);

            @SuppressWarnings("unchecked")
            List<Map<String, String>> ratings = raw.get("ratings") instanceof List<?> list
                    ? (List<Map<String, String>>) list
                    : List.of();
            Double buy = numberOrNull(raw.get("buy"));
            Double hold = numberOrNull(raw.get("hold"));
            Double sell = numberOrNull(raw.get("sell"));
            if (buy == null) buy = ratingSum(ratings, "buy", "outperform", "overweight");
            if (hold == null) hold = ratingSum(ratings, "hold", "neutral", "equal");
            if (sell == null) sell = ratingSum(ratings, "sell", "underperform", "underweight");

            Double total = numberOrNull(raw.get("totalAnalysts"));
            if (total == null) total = numberOrNull(raw.get("analysts"));
            if (total == null && (buy != null || hold != null || sell != null)) {
                double sum = (buy == null ? 0 : buy) + (hold == null ? 0 : hold) + (sell == null ? 0 : sell);
                total = sum > 0 ? sum : null;
            }

            boolean hasAnalyst = buy != null || hold != null || sell != null
                    || numberOrNull(raw.get("target")) != null
                    || numberOrNull(raw.get("high")) != null
                    || numberOrNull(raw.get("low")) != null;

            Map<String, Object> analyst = mapOf(
                    "buy", buy,
                    "hold", hold,
                    "sell", sell,
                    "totalAnalysts", total,
                    "targetMeanInr", numberOrNull(first(raw, "targetMeanInr", "target")),
                    "targetLowInr", numberOrNull(first(raw, "targetLowInr", "low")),
                    "targetHighInr", numberOrNull(first(raw, "targetHighInr", "high")),
                    "source", hasAnalyst ? "Moneycontrol / Tickertape" : null,
                    "asOf", textOrNull(raw.get("analystAsOf"), null)
            );
            out.put("analyst", analyst);

            // No licensed sector-index return source in-repo yet.
            // TODO(detail-step-3): sector index return source not wired
            out.put("sectorGrowth", mapOf(
                    "metricLabel", null,
                    "periodLabel", null,
                    "valuePct", null,
                    "benchmarkPct", null,
                    "benchmarkLabel", null,
                    "source", null,
                    "asOf", null
            ));
            out.put("degraded", Boolean.TRUE.equals(raw.get("degraded")) || !hasAnalyst);
            return out;
        } catch (RuntimeException ex) {
            Map<String, Object> failed = blank(ticker);
            failed.put("degraded", true);
            return failed;
        }
    }

    public static Map<String, Object> fromBriefRow(Map<String, Object> row, String symbol) {
        Map<String, Object> copy = new LinkedHashMap<>();
        if (row != null) copy.putAll(row);
        return normalize(copy, symbol);
    }

    public static Double priceFromInfo(JsonNode infoRoot, String symbol) {
        if (infoRoot == null || symbol == null || !infoRoot.path("success").asBoolean(false)) return null;
        JsonNode info = infoRoot.path("data").path("info");
        if (!info.path("ticker").asText("").equalsIgnoreCase(symbol.trim())) return null;
        for (String key : List.of("lastPrice", "price", "ltp", "close")) {
            if (!info.has(key)) continue;
            Double value = numberOrNull(info.path(key).asText(""));
            if (value != null) return value;
        }
        JsonNode quotes = infoRoot.path("data").path("quotes");
        if (quotes.isObject()) {
            for (String key : List.of("price", "lastPrice", "ltp", "close")) {
                Double value = numberOrNull(quotes.path(key).asText(""));
                if (value != null) return value;
            }
        }
        return null;
    }

    public static Map<String, Object> blank(String symbol) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("symbol", symbol == null ? "" : symbol);
        out.put("name", symbol == null ? "" : symbol);
        out.put("sector", null);
        out.put("price", mapOf("value", null, "asOf", null));
        out.put("analyst", mapOf(
                "buy", null, "hold", null, "sell", null, "totalAnalysts", null,
                "targetMeanInr", null, "targetLowInr", null, "targetHighInr", null,
                "source", null, "asOf", null
        ));
        out.put("sectorGrowth", mapOf(
                "metricLabel", null, "periodLabel", null, "valuePct", null,
                "benchmarkPct", null, "benchmarkLabel", null, "source", null, "asOf", null
        ));
        out.put("degraded", true);
        return out;
    }

    private static Double ratingSum(List<Map<String, String>> ratings, String... names) {
        if (ratings == null || ratings.isEmpty()) return null;
        double total = 0;
        boolean found = false;
        for (Map<String, String> row : ratings) {
            if (row == null) continue;
            String name = String.valueOf(row.getOrDefault("name", "")).trim().toLowerCase(Locale.ROOT);
            boolean match = false;
            for (String wanted : names) {
                if (name.equals(wanted) || name.contains(wanted)) {
                    match = true;
                    break;
                }
            }
            if (!match) continue;
            Double value = numberOrNull(row.get("value"));
            if (value == null) continue;
            found = true;
            total += value;
        }
        return found ? total : null;
    }

    private static Object first(Map<String, Object> raw, String... keys) {
        for (String key : keys) {
            if (raw.containsKey(key) && raw.get(key) != null && !String.valueOf(raw.get(key)).isBlank()) {
                return raw.get(key);
            }
        }
        return null;
    }

    private static Map<String, Object> mapOf(Object... pairs) {
        Map<String, Object> map = new LinkedHashMap<>();
        for (int i = 0; i + 1 < pairs.length; i += 2) {
            map.put(String.valueOf(pairs[i]), pairs[i + 1]);
        }
        return map;
    }

    private static String cleanSymbol(String symbol) {
        return symbol == null ? "" : symbol.trim().toUpperCase(Locale.ROOT);
    }

    private static String textOrNull(Object value, String fallback) {
        if (value == null) return fallback;
        String text = String.valueOf(value).trim();
        if (text.isEmpty() || "null".equalsIgnoreCase(text)) return fallback;
        return text;
    }

    private static Double numberOrNull(Object value) {
        if (value == null) return null;
        String text = String.valueOf(value).trim().replace(",", "");
        if (text.isEmpty() || "null".equalsIgnoreCase(text)) return null;
        try {
            return Double.parseDouble(text);
        } catch (NumberFormatException ex) {
            return null;
        }
    }
}

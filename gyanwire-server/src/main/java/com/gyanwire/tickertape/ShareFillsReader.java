package com.gyanwire.tickertape;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Reads today's Kite fills out of a saved snapshot. */
@Component
public class ShareFillsReader {

    private final ObjectMapper mapper;

    public ShareFillsReader(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    public record Fill(String sourceId, String symbol, String side, double quantity, Double price) {}

    public List<Fill> read(String payloadJson) {
        if (payloadJson == null || payloadJson.isBlank()) return List.of();
        try {
            JsonNode results = mapper.readTree(payloadJson).path("results");
            if (!results.isArray()) return List.of();
            List<Fill> fills = new ArrayList<>();
            for (JsonNode result : results) {
                if (!"get_trades".equals(result.path("name").asText(""))) continue;
                if (result.path("ok").isBoolean() && !result.path("ok").asBoolean()) continue;
                JsonNode payload = payloadOf(result);
                if (isEmpty(payload)) payload = parseJson(result.path("text").asText(""));
                collect(payload, fills);
            }
            return fills;
        } catch (Exception ex) {
            return List.of();
        }
    }

    private JsonNode payloadOf(JsonNode result) {
        JsonNode data = result.get("data");
        if (data != null && data.isObject() && data.has("data")) return data.path("data");
        if (data != null && !data.isNull() && !data.isMissingNode()) return data;
        return mapper.missingNode();
    }

    private JsonNode parseJson(String text) {
        if (text == null) return mapper.missingNode();
        String trimmed = text.trim();
        if (!(trimmed.startsWith("{") || trimmed.startsWith("["))) return mapper.missingNode();
        try {
            JsonNode parsed = mapper.readTree(trimmed);
            if (parsed.isObject() && parsed.has("data")) return parsed.path("data");
            return parsed;
        } catch (Exception ex) {
            return mapper.missingNode();
        }
    }

    private static boolean isEmpty(JsonNode data) {
        if (data == null || data.isMissingNode() || data.isNull()) return true;
        if (data.isArray()) return data.isEmpty();
        return data.isObject() && data.isEmpty();
    }

    private void collect(JsonNode data, List<Fill> fills) {
        if (data == null || data.isMissingNode() || data.isNull()) return;
        if (data.isArray()) {
            for (JsonNode item : data) add(item, fills);
            return;
        }
        if (data.isObject()) add(data, fills);
    }

    private void add(JsonNode node, List<Fill> fills) {
        if (node == null || !node.isObject()) return;
        String symbol = node.path("tradingsymbol").asText("").trim().toUpperCase(Locale.ROOT);
        String type = node.path("transaction_type").asText("").trim().toUpperCase(Locale.ROOT);
        String side = "SELL".equals(type) ? "sell" : "BUY".equals(type) ? "buy" : "";
        Double quantity = number(node, "quantity", "filled_quantity", "filled");
        Double price = number(node, "average_price", "price");
        if (symbol.isBlank() || side.isBlank() || quantity == null || quantity <= 0) return;
        fills.add(new Fill(sourceId(node, symbol, side, quantity, price), symbol, side, quantity, price));
    }

    private static String sourceId(JsonNode node, String symbol, String side, double quantity, Double price) {
        String tradeId = node.path("trade_id").asText("").trim();
        String orderId = node.path("order_id").asText("").trim();
        String stamp = node.path("fill_timestamp").asText("").trim();
        if (!tradeId.isBlank() || !orderId.isBlank()) {
            return tradeId + "|" + orderId + "|" + stamp + "|" + quantity + "|" + price;
        }
        return symbol + "|" + side + "|" + quantity + "|" + price + "|" + stamp;
    }

    private static Double number(JsonNode node, String... keys) {
        for (String key : keys) {
            JsonNode value = node.get(key);
            if (value == null || value.isNull()) continue;
            if (value.isNumber()) return value.asDouble();
            if (value.isTextual()) {
                try {
                    return Double.parseDouble(value.asText().trim());
                } catch (NumberFormatException ignored) {
                    // Try the next key.
                }
            }
        }
        return null;
    }
}

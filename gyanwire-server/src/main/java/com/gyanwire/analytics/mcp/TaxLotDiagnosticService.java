package com.gyanwire.analytics.mcp;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import com.gyanwire.tickertape.TickertapeConnectionStore;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Descriptive FIFO tax-lot diagnostics from the saved Zerodha tradebook.
 * Missing or incomplete fills stay unknown. Not tax advice.
 */
@Service
public class TaxLotDiagnosticService {

    private static final int HOLDING_MONTHS_LONG = 12;

    private final McpLakeIngestionService mcpLake;
    private final AnalyticsProperties props;
    private final ObjectMapper mapper;
    private final ObjectProvider<TickertapeConnectionStore> connections;

    public TaxLotDiagnosticService(
            McpLakeIngestionService mcpLake,
            AnalyticsProperties props,
            ObjectMapper mapper,
            ObjectProvider<TickertapeConnectionStore> connections) {
        this.mcpLake = mcpLake;
        this.props = props;
        this.mapper = mapper;
        this.connections = connections;
    }

    public Map<String, Object> inspectUserLots(UUID userId) {
        List<Map<String, Object>> lots = new ArrayList<>();
        String payload = savedKitePayload(userId);
        if (payload != null) {
            lots.addAll(lotsFromPayload(payload, LocalDate.now(ZoneOffset.UTC).toString()));
        }

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("disclosure", "FIFO lots from the saved Zerodha tradebook, with split and bonus records when those records are present. Holding period is unknown when the tradebook cannot rebuild the holding. Not tax or investment advice.");
        body.put("personalizedDiffsEnabled", props.isPersonalizedDiffsEnabled());
        body.put("lots", lots);
        body.put("source", "zerodha_tradebook");
        return body;
    }

    private String savedKitePayload(UUID userId) {
        if (userId == null) return null;
        TickertapeConnectionStore store = connections.getIfAvailable();
        if (store == null) return null;
        Optional<TickertapeConnectionStore.Snapshot> saved = store.snapshot(userId, "kite", "");
        return saved.map(TickertapeConnectionStore.Snapshot::payload).orElse(null);
    }

    List<Map<String, Object>> lotsFromPayload(String payloadJson, String asOf) {
        try {
            JsonNode root = mapper.readTree(payloadJson);
            JsonNode results = root.path("results");
            if (!results.isArray() && root.path("payload").path("results").isArray()) {
                results = root.path("payload").path("results");
            }
            if (!results.isArray()) return List.of();

            List<Map<String, Object>> trades = new ArrayList<>();
            List<Map<String, Object>> actions = new ArrayList<>();
            Map<String, Double> holdings = new LinkedHashMap<>();
            for (JsonNode result : results) {
                String name = result.path("name").asText("");
                if (result.path("ok").isBoolean() && !result.path("ok").asBoolean()) continue;
                JsonNode data = payloadOf(result);
                if ("get_trades".equals(name)) collectTrades(data, trades);
                else if ("get_holdings".equals(name)) collectHoldings(data, holdings);
                else if (name.toLowerCase(Locale.ROOT).contains("corporate")) collectActions(data, actions);
            }

            List<Map<String, Object>> lots = new ArrayList<>();
            for (Map.Entry<String, Double> holding : holdings.entrySet()) {
                List<Map<String, Object>> built = TradebookLots.build(
                        holding.getKey(), trades, actions, asOf, holding.getValue());
                for (Map<String, Object> lot : built) {
                    lots.add(annotate(lot, asOf));
                }
            }
            return lots;
        } catch (Exception ex) {
            return List.of();
        }
    }

    private Map<String, Object> annotate(Map<String, Object> lot, String asOf) {
        LocalDate acquired = LocalDate.parse(String.valueOf(lot.get("acquiredOn")));
        LocalDate today = LocalDate.parse(asOf);
        long heldDays = Math.max(0, ChronoUnit.DAYS.between(acquired, today));
        LocalDate longTermAfter = acquired.plusMonths(HOLDING_MONTHS_LONG);
        boolean longTerm = today.isAfter(longTermAfter);
        long daysToLtcg = longTerm ? 0 : Math.max(0, ChronoUnit.DAYS.between(today, longTermAfter.plusDays(1)));
        Map<String, Object> row = new LinkedHashMap<>(lot);
        row.put("holdingDays", heldDays);
        row.put("taxBucket", longTerm ? "LTCG" : "STCG");
        row.put("daysToLtcg", daysToLtcg);
        row.put("source", "zerodha_tradebook");
        return row;
    }

    private JsonNode payloadOf(JsonNode result) {
        JsonNode data = result.get("data");
        if (data != null && data.isObject() && data.has("data")) return data.path("data");
        if (data != null && !data.isNull() && !data.isMissingNode()) return data;
        String text = result.path("text").asText("");
        if (text.startsWith("[") || text.startsWith("{")) {
            try {
                JsonNode parsed = mapper.readTree(text);
                if (parsed.isObject() && parsed.has("data")) return parsed.path("data");
                return parsed;
            } catch (Exception ignored) {
                return mapper.missingNode();
            }
        }
        return mapper.missingNode();
    }

    private void collectTrades(JsonNode data, List<Map<String, Object>> trades) {
        if (data == null || !data.isArray()) return;
        for (JsonNode node : data) {
            String symbol = node.path("tradingsymbol").asText("").trim().toUpperCase(Locale.ROOT);
            String type = node.path("transaction_type").asText("").trim().toUpperCase(Locale.ROOT);
            String side = "SELL".equals(type) ? "sell" : "BUY".equals(type) ? "buy" : "";
            Double quantity = number(node, "quantity", "filled_quantity", "filled");
            Double price = number(node, "average_price", "price");
            String date = firstDate(node, "fill_timestamp", "exchange_timestamp", "order_timestamp");
            if (symbol.isBlank() || side.isBlank() || quantity == null || quantity <= 0 || price == null || date == null) {
                continue;
            }
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("symbol", symbol);
            row.put("side", side);
            row.put("quantity", quantity);
            row.put("price", price);
            row.put("date", date);
            trades.add(row);
        }
    }

    private void collectHoldings(JsonNode data, Map<String, Double> holdings) {
        if (data == null || !data.isArray()) return;
        for (JsonNode node : data) {
            String symbol = node.path("tradingsymbol").asText("").trim().toUpperCase(Locale.ROOT);
            Double quantity = number(node, "quantity");
            if (symbol.isBlank() || quantity == null) continue;
            holdings.put(symbol, quantity);
        }
    }

    private void collectActions(JsonNode data, List<Map<String, Object>> actions) {
        if (data == null || !data.isArray()) return;
        for (JsonNode node : data) {
            String symbol = node.path("tradingsymbol").asText(node.path("symbol").asText("")).trim().toUpperCase(Locale.ROOT);
            String type = node.path("type").asText(node.path("action_type").asText("")).trim().toUpperCase(Locale.ROOT);
            Double ratio = number(node, "ratio");
            String date = firstDate(node, "date", "ex_date", "exDate");
            if (symbol.isBlank() || date == null || ratio == null || ratio <= 0) continue;
            if (!"SPLIT".equals(type) && !"BONUS".equals(type)) continue;
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("symbol", symbol);
            row.put("type", type);
            row.put("ratio", ratio);
            row.put("date", date);
            actions.add(row);
        }
    }

    private static String firstDate(JsonNode node, String... keys) {
        for (String key : keys) {
            String text = node.path(key).asText("");
            if (text.length() >= 10) return text.substring(0, 10);
        }
        return null;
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

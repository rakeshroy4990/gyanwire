package com.gyanwire.tickertape;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

/** Reads share holdings out of a saved Kite or Tickertape snapshot. Mutual funds stay out. */
@Component
public class ShareHoldingsReader {

    private static final String[] SYMBOL_KEYS = {
            "tradingsymbol", "tradingSymbol", "symbol", "ticker", "nseSymbol", "nse_symbol", "sid"
    };
    private static final String[] NESTED_SYMBOL_NODES = {
            "instrument", "security", "stock", "scrip"
    };
    private static final String[] QTY_KEYS = {
            "quantity", "qty", "shares", "units", "quantityHeld", "netQty", "totalQty", "qtyHeld"
    };
    private static final String[] AVG_KEYS = {
            "average_price", "avg_price", "averagePrice", "avgPrice", "buy_price", "buyPrice"
    };
    private static final String[] LAST_KEYS = {
            "last_price", "lastPrice", "ltp", "price", "close", "close_price"
    };

    private final ObjectMapper mapper;

    public ShareHoldingsReader(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    public record Book(boolean readable, Map<String, ShareHoldingsDiff.Holding> holdings) {}

    public Book read(String broker, String payloadJson) {
        if (payloadJson == null || payloadJson.isBlank()) {
            return new Book(false, Map.of());
        }
        try {
            JsonNode root = mapper.readTree(payloadJson);
            JsonNode results = root.path("results");
            if (!results.isArray()) return new Book(false, Map.of());
            if ("kite".equalsIgnoreCase(broker)) return readKite(results);
            if ("tickertape".equalsIgnoreCase(broker)) return readTickertape(results);
            return new Book(false, Map.of());
        } catch (Exception ex) {
            return new Book(false, Map.of());
        }
    }

    private Book readKite(JsonNode results) {
        JsonNode holdingsResult = null;
        for (JsonNode result : results) {
            if ("get_holdings".equals(result.path("name").asText(""))) {
                holdingsResult = result;
                break;
            }
        }
        if (holdingsResult == null) return new Book(false, Map.of());
        if (failed(holdingsResult)) return new Book(false, Map.of());
        JsonNode data = payloadOf(holdingsResult);
        JsonNode text = parseJson(holdingsResult.path("text").asText(""));
        Map<String, ShareHoldingsDiff.Holding> holdings = new LinkedHashMap<>();
        Scan scan = new Scan();
        collectShareRows(holdingsData(data), holdings, scan);
        if (holdings.isEmpty()) collectShareRows(holdingsData(text), holdings, scan);
        if (scan.missedShare) return new Book(false, Map.of());
        if (holdings.isEmpty()
                && !looksLikeHoldings(holdingsData(data))
                && !looksLikeHoldings(data)
                && !looksLikeHoldings(holdingsData(text))
                && !looksLikeHoldings(text)) {
            return new Book(false, Map.of());
        }
        return new Book(true, holdings);
    }

    private Book readTickertape(JsonNode results) {
        Map<String, ShareHoldingsDiff.Holding> holdings = new LinkedHashMap<>();
        Scan scan = new Scan();
        boolean bookOk = false;
        boolean bookFailed = false;
        for (JsonNode result : results) {
            String name = result.path("name").asText("").toLowerCase(Locale.ROOT);
            if (name.contains("order") || name.contains("trade") || name.contains("quote")) continue;
            if (name.contains("mutual") || name.contains("mf_") || name.contains("_mf")) continue;
            boolean bookTool = name.contains("holding") || name.contains("portfolio");
            if (!bookTool) continue;
            if (failed(result)) {
                bookFailed = true;
                continue;
            }
            JsonNode payload = payloadOf(result);
            JsonNode text = parseJson(result.path("text").asText(""));
            int before = holdings.size();
            walk(payload, holdings, scan);
            if (holdings.size() == before) walk(text, holdings, scan);
            boolean found = holdings.size() > before;
            if (bookTool && (found || looksLikeHoldings(payload) || looksLikeHoldings(text))) bookOk = true;
            else if (found) bookOk = true;
        }
        if (scan.missedShare) return new Book(false, Map.of());
        if (bookFailed && !bookOk) return new Book(false, Map.of());
        if (!bookOk && holdings.isEmpty()) return new Book(false, Map.of());
        return new Book(true, holdings);
    }

    private JsonNode payloadOf(JsonNode result) {
        JsonNode data = result.get("data");
        if (data != null && !data.isNull() && !data.isMissingNode()) return data;
        return parseJson(result.path("text").asText(""));
    }

    private JsonNode parseJson(String text) {
        if (text == null) return mapper.missingNode();
        String trimmed = text.trim();
        if (!(trimmed.startsWith("{") || trimmed.startsWith("["))) return mapper.missingNode();
        try {
            return mapper.readTree(trimmed);
        } catch (Exception ex) {
            return mapper.missingNode();
        }
    }

    private JsonNode holdingsData(JsonNode data) {
        if (data != null && data.isObject() && data.has("data")) return data.path("data");
        return data;
    }

    private void collectShareRows(JsonNode data, Map<String, ShareHoldingsDiff.Holding> holdings, Scan scan) {
        if (data == null || data.isMissingNode() || data.isNull()) return;
        if (data.isArray()) {
            for (JsonNode item : data) addShare(item, holdings, scan, true);
            return;
        }
        if (data.isObject()) addShare(data, holdings, scan, true);
    }

    private void walk(JsonNode node, Map<String, ShareHoldingsDiff.Holding> holdings, Scan scan) {
        if (node == null || node.isMissingNode() || node.isNull()) return;
        if (node.isArray()) {
            for (JsonNode item : node) walk(item, holdings, scan);
            return;
        }
        if (!node.isObject()) return;
        if (isFund(node)) return;
        if (holdsShareList(node)) {
            node.fields().forEachRemaining(entry -> walk(entry.getValue(), holdings, scan));
            return;
        }
        addShare(node, holdings, scan, false);
        node.fields().forEachRemaining(entry -> walk(entry.getValue(), holdings, scan));
    }

    private static boolean holdsShareList(JsonNode node) {
        return node.has("holdings") || node.has("securities") || node.has("stocks");
    }

    private boolean looksLikeHoldings(JsonNode data) {
        if (data == null || data.isMissingNode() || data.isNull()) return false;
        if (data.isArray()) return true;
        return data.isObject() && (data.has("holdings") || data.has("securities") || data.has("stocks") || data.has("data"));
    }

    private void addShare(JsonNode node, Map<String, ShareHoldingsDiff.Holding> holdings, Scan scan, boolean kite) {
        if (node == null || !node.isObject() || isFund(node)) return;
        String symbol = symbolOf(node);
        Double quantity = kite ? kiteQuantity(node) : numAny(node, QTY_KEYS);
        if (symbol.isBlank()) {
            if (quantity != null && quantity > 0) scan.missedShare = true;
            return;
        }
        if (quantity == null || quantity <= 0) return;
        String key = symbol.toUpperCase(Locale.ROOT);
        ShareHoldingsDiff.Holding incoming = new ShareHoldingsDiff.Holding(
                key,
                quantity,
                numAny(node, AVG_KEYS),
                numAny(node, LAST_KEYS),
                textAny(node, "isin", "ISIN")
        );
        holdings.merge(key, incoming, ShareHoldingsReader::combine);
    }

    private static ShareHoldingsDiff.Holding combine(
            ShareHoldingsDiff.Holding left,
            ShareHoldingsDiff.Holding right
    ) {
        double quantity = left.quantity() + right.quantity();
        String isin = left.isin() != null && !left.isin().isBlank() ? left.isin() : right.isin();
        return new ShareHoldingsDiff.Holding(
                left.symbol(),
                quantity,
                weightedAverage(left, right, quantity),
                right.lastPrice() != null ? right.lastPrice() : left.lastPrice(),
                isin
        );
    }

    private static Double weightedAverage(
            ShareHoldingsDiff.Holding left,
            ShareHoldingsDiff.Holding right,
            double quantity
    ) {
        if (left.averagePrice() != null && right.averagePrice() != null && quantity > 0) {
            return (left.quantity() * left.averagePrice() + right.quantity() * right.averagePrice()) / quantity;
        }
        if (left.averagePrice() != null) return left.averagePrice();
        return right.averagePrice();
    }

    private static boolean isFund(JsonNode node) {
        String mfId = node.path("mfId").asText("").trim().toUpperCase(Locale.ROOT);
        return mfId.startsWith("M_") || node.has("investedValue") && node.has("fund");
    }

    private static String symbolOf(JsonNode node) {
        String direct = textAny(node, SYMBOL_KEYS);
        if (!direct.isBlank()) return direct;
        for (String key : NESTED_SYMBOL_NODES) {
            JsonNode nested = node.get(key);
            if (nested != null && nested.isObject()) {
                String symbol = textAny(nested, SYMBOL_KEYS);
                if (!symbol.isBlank()) return symbol;
                JsonNode info = nested.get("info");
                if (info != null && info.isObject()) {
                    symbol = textAny(info, SYMBOL_KEYS);
                    if (!symbol.isBlank()) return symbol;
                }
            }
        }
        return "";
    }

    private static final class Scan {
        boolean missedShare;
    }

    private static boolean failed(JsonNode result) {
        return result.path("ok").isBoolean() && !result.path("ok").asBoolean();
    }

    private static String textAny(JsonNode node, String... keys) {
        for (String key : keys) {
            String value = node.path(key).asText("").trim();
            if (!value.isBlank()) return value;
        }
        return "";
    }

    /** Kite web quantity: settled + T+1 + pledged + MTF. */
    private static Double kiteQuantity(JsonNode node) {
        Double settled = numAny(node, QTY_KEYS);
        Double t1 = numAny(node, "t1_quantity");
        Double pledged = numAny(node, "collateral_quantity");
        Double mtf = node.path("mtf").isObject() ? numAny(node.path("mtf"), "quantity") : null;
        if (settled == null && t1 == null && pledged == null && mtf == null) return null;
        return zero(settled) + zero(t1) + zero(pledged) + zero(mtf);
    }

    private static double zero(Double value) {
        return value == null ? 0 : value;
    }

    private static Double numAny(JsonNode node, String... keys) {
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

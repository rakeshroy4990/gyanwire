package com.gyanwire.stocks;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.cache.WebResponseStore;
import com.gyanwire.tickertape.BriefJsonClient;
import org.springframework.stereotype.Service;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

/**
 * Fundamentals fetch + map only (Tickertape). No scoring.
 */
@Service
public class FundamentalsService {

    private static final Pattern SYMBOL = Pattern.compile("^[A-Za-z0-9&-]{1,20}$");
    private static final Duration CACHE_TTL = Duration.ofHours(12);
    private static final Duration SAVED_TTL = Duration.ofMinutes(1);
    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() {};

    private final BriefJsonClient pages;
    private final ObjectMapper mapper;
    private final WebResponseStore responses;
    private final ConcurrentHashMap<String, Cached> cache = new ConcurrentHashMap<>();

    public FundamentalsService(BriefJsonClient pages, ObjectMapper mapper, WebResponseStore responses) {
        this.pages = pages;
        this.mapper = mapper;
        this.responses = responses;
    }

    public Map<String, Object> fundamentals(String rawSymbol) {
        String symbol = rawSymbol == null ? "" : rawSymbol.trim().toUpperCase(Locale.ROOT);
        if (symbol.endsWith(".NS") || symbol.endsWith(".BO")) {
            symbol = symbol.substring(0, symbol.length() - 3);
        }
        if (!SYMBOL.matcher(symbol).matches()) {
            throw new IllegalArgumentException("Enter a ticker such as INFY or HDFCBANK.");
        }
        Cached hit = cache.get(symbol);
        if (hit != null && hit.until().isAfter(Instant.now())) {
            return hit.row();
        }
        try {
            Map<String, Object> row = fetch(symbol);
            cache.put(symbol, new Cached(Instant.now().plus(CACHE_TTL), row));
            responses.remember(WebResponseStore.fundamentals(symbol), row);
            return row;
        } catch (RuntimeException ex) {
            Map<String, Object> saved = saved(symbol);
            if (saved != null) return saved;
            throw ex;
        }
    }

    void clearMemoryForTest() {
        cache.clear();
    }

    private Map<String, Object> saved(String symbol) {
        Optional<Map<String, Object>> row = responses.recall(WebResponseStore.fundamentals(symbol), MAP);
        if (row.isEmpty() || row.get().get("price") == null) return null;
        Map<String, Object> copy = new LinkedHashMap<>(row.get());
        copy.put("fromCache", true);
        cache.put(symbol, new Cached(Instant.now().plus(SAVED_TTL), copy));
        return copy;
    }

    private Map<String, Object> fetch(String symbol) {
        String sid = resolveSid(symbol);
        if (sid == null || sid.isBlank()) {
            throw new IllegalStateException("No Tickertape sid for " + symbol);
        }
        JsonNode root = readJson("https://api.tickertape.in/stocks/info/" + encode(sid));
        if (root == null || !root.path("success").asBoolean(false)) {
            throw new IllegalStateException("Tickertape info failed for " + symbol);
        }
        JsonNode data = root.path("data");
        JsonNode info = data.path("info");
        JsonNode ratios = data.path("ratios");
        String sector = text(info.path("sector"));
        boolean financial = sector != null && sector.toLowerCase(Locale.ROOT)
                .matches(".*(bank|nbfc|insurance|finance|amc).*");

        Double price = number(ratios.path("lastPrice"));
        if (price == null) price = number(info.path("lastPrice"));
        if (price == null) {
            throw new IllegalStateException("No price for " + symbol);
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("asOf", LocalDate.now(ZoneOffset.UTC).toString());
        out.put("source", "tickertape");
        out.put("sector", sector == null ? "Unknown" : sector);
        out.put("isFinancial", financial);
        out.put("price", price);
        out.put("eps_ttm", number(ratios.path("eps")));
        out.put("bookValue", number(ratios.path("bps")));
        out.put("pe", firstNumber(ratios, "ttmPe", "pe", "apef"));
        out.put("pb", firstNumber(ratios, "pb", "pbr"));
        out.put("roe", number(ratios.path("roe")));
        out.put("roce", null);
        out.put("roa", null);
        out.put("pe_median_5y", null);
        out.put("pe_median_10y", null);
        out.put("pb_median_5y", null);
        out.put("sector_pe_median", number(ratios.path("indpe")));
        out.put("sales_cagr_5y", null);
        out.put("profit_cagr_5y", null);
        out.put("debt_to_equity", null);
        out.put("interest_coverage", null);
        out.put("cfo_to_pat_3y", null);
        out.put("loss_years_5y", null);
        out.put("promoter_holding", null);
        out.put("promoter_holding_change_1y", null);
        out.put("promoter_pledge", null);
        out.put("gnpa", null);
        out.put("nim", null);
        return out;
    }

    private String resolveSid(String symbol) {
        JsonNode root = readJson("https://api.tickertape.in/stocks/search?text=" + encode(symbol));
        if (root == null || !root.path("success").asBoolean(false)) return null;
        JsonNode results = root.path("data").path("searchResults");
        if (!results.isArray()) return null;
        for (JsonNode row : results) {
            String ticker = text(row.path("stock").path("info").path("ticker"));
            if (ticker != null && ticker.equalsIgnoreCase(symbol)) {
                String sid = text(row.path("sid"));
                if (sid != null) return sid;
            }
        }
        if (!results.isEmpty()) {
            return text(results.get(0).path("sid"));
        }
        return null;
    }

    private JsonNode readJson(String url) {
        try {
            String body = pages.get(url);
            if (body == null || body.isBlank()) return null;
            return mapper.readTree(body);
        } catch (Exception ex) {
            return null;
        }
    }

    private static String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }

    private static String text(JsonNode node) {
        if (node == null || node.isNull() || node.isMissingNode()) return null;
        String value = node.asText("").trim();
        return value.isEmpty() ? null : value;
    }

    private static Double number(JsonNode node) {
        if (node == null || node.isNull() || node.isMissingNode()) return null;
        if (node.isNumber()) {
            double value = node.asDouble();
            return Double.isFinite(value) ? value : null;
        }
        try {
            double value = Double.parseDouble(node.asText("").replace(",", "").trim());
            return Double.isFinite(value) ? value : null;
        } catch (Exception ex) {
            return null;
        }
    }

    private static Double firstNumber(JsonNode ratios, String... keys) {
        for (String key : keys) {
            Double value = number(ratios.path(key));
            if (value != null) return value;
        }
        return null;
    }

    private record Cached(Instant until, Map<String, Object> row) {}
}

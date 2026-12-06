package com.gyanwire.stocks;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

/**
 * Server-side Yahoo chart fetch (avoids browser CORS). Prices only — no scoring.
 */
@Service
public class YahooChartService {

    private static final Pattern SYMBOL = Pattern.compile("^[A-Za-z0-9^.=&-]{1,32}$");
    private static final Duration CACHE_TTL = Duration.ofHours(1);
    private static final int MAX_CHARS = 2_000_000;

    private final ObjectMapper mapper;
    private final HttpClient http;
    private final ConcurrentHashMap<String, Cached> cache = new ConcurrentHashMap<>();

    public YahooChartService(ObjectMapper mapper) {
        this.mapper = mapper;
        this.http = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(8))
                .followRedirects(HttpClient.Redirect.NORMAL)
                .build();
    }

    public List<Map<String, Object>> bars(String rawSymbol, int days) {
        String symbol = normalizeSymbol(rawSymbol);
        int window = Math.max(30, Math.min(days, 1500));
        String cacheKey = symbol + "|" + window;
        Cached hit = cache.get(cacheKey);
        if (hit != null && hit.until().isAfter(Instant.now())) {
            return hit.bars();
        }
        List<Map<String, Object>> bars = fetchBars(symbol, window);
        cache.put(cacheKey, new Cached(Instant.now().plus(CACHE_TTL), bars));
        return bars;
    }

    String normalizeSymbol(String raw) {
        String symbol = raw == null ? "" : raw.trim();
        if (symbol.isEmpty()) {
            throw new IllegalArgumentException("Missing chart symbol.");
        }
        if (!SYMBOL.matcher(symbol).matches()) {
            throw new IllegalArgumentException("Invalid chart symbol.");
        }
        if (symbol.startsWith("^") || symbol.contains(".")) {
            return symbol;
        }
        return symbol.toUpperCase(Locale.ROOT) + ".NS";
    }

    private List<Map<String, Object>> fetchBars(String symbol, int days) {
        String range = days > 400 ? "5y" : days > 180 ? "2y" : "1y";
        String encoded = URLEncoder.encode(symbol, StandardCharsets.UTF_8);
        URI uri = URI.create(
                "https://query1.finance.yahoo.com/v8/finance/chart/"
                        + encoded
                        + "?interval=1d&range="
                        + range);
        try {
            HttpRequest request = HttpRequest.newBuilder(uri)
                    .timeout(Duration.ofSeconds(10))
                    .header("Accept", "application/json")
                    .header("User-Agent", "Mozilla/5.0 (compatible; GyanwireAssess/1.0)")
                    .GET()
                    .build();
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                throw new IllegalStateException("Yahoo chart HTTP " + response.statusCode());
            }
            String body = response.body();
            if (body == null || body.isBlank() || body.length() > MAX_CHARS) {
                throw new IllegalStateException("Yahoo chart empty");
            }
            JsonNode root = mapper.readTree(body);
            JsonNode result = root.path("chart").path("result");
            if (!result.isArray() || result.isEmpty()) {
                throw new IllegalStateException("Yahoo chart empty");
            }
            List<Map<String, Object>> bars = mapBars(result.get(0));
            if (bars.isEmpty()) {
                throw new IllegalStateException("Yahoo chart had no bars");
            }
            if (bars.size() <= days) return bars;
            return bars.subList(bars.size() - days, bars.size());
        } catch (IllegalArgumentException | IllegalStateException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new IllegalStateException("Yahoo chart failed: " + ex.getMessage(), ex);
        }
    }

    List<Map<String, Object>> mapBars(JsonNode result) {
        JsonNode timestamps = result.path("timestamp");
        JsonNode quote = result.path("indicators").path("quote");
        JsonNode adj = result.path("indicators").path("adjclose");
        JsonNode q0 = quote.isArray() && !quote.isEmpty() ? quote.get(0) : mapper.createObjectNode();
        JsonNode adj0 = adj.isArray() && !adj.isEmpty() ? adj.get(0).path("adjclose") : mapper.createArrayNode();
        List<Map<String, Object>> bars = new ArrayList<>();
        if (!timestamps.isArray()) return bars;
        for (int i = 0; i < timestamps.size(); i++) {
            JsonNode closeNode = adj0.isArray() && i < adj0.size() && !adj0.get(i).isNull()
                    ? adj0.get(i)
                    : q0.path("close").path(i);
            if (closeNode.isMissingNode() || closeNode.isNull()) continue;
            double close = closeNode.asDouble();
            if (!Double.isFinite(close)) continue;
            long epoch = timestamps.get(i).asLong();
            String date = Instant.ofEpochSecond(epoch).atZone(ZoneOffset.UTC).toLocalDate().toString();
            Map<String, Object> bar = new LinkedHashMap<>();
            bar.put("date", date);
            bar.put("open", numberOr(q0.path("open").path(i), close));
            bar.put("high", numberOr(q0.path("high").path(i), close));
            bar.put("low", numberOr(q0.path("low").path(i), close));
            bar.put("close", close);
            bar.put("volume", numberOr(q0.path("volume").path(i), 0));
            bars.add(bar);
        }
        return bars;
    }

    private static double numberOr(JsonNode node, double fallback) {
        if (node == null || node.isMissingNode() || node.isNull()) return fallback;
        double value = node.asDouble();
        return Double.isFinite(value) ? value : fallback;
    }

    private record Cached(Instant until, List<Map<String, Object>> bars) {}
}

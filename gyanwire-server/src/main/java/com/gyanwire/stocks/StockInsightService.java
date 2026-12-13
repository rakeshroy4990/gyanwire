package com.gyanwire.stocks;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.tickertape.BriefJsonClient;
import com.gyanwire.tickertape.HoldingBriefTexts;
import org.springframework.stereotype.Service;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

/**
 * Stock insight for spread ideas. Reuses Tickertape info + Moneycontrol estimates
 * (same providers as HoldingBriefService). Sector index returns are not available in-repo.
 */
@Service
public class StockInsightService {

    private static final Pattern SYMBOL = Pattern.compile("^[A-Za-z0-9&-]{1,20}$");
    private static final Duration CACHE_TTL = Duration.ofHours(6);
    private static final Duration PROVIDER_TIMEOUT = Duration.ofSeconds(8);

    private final BriefJsonClient pages;
    private final ObjectMapper mapper;
    private final YahooChartService charts;
    private final ExecutorService io = Executors.newFixedThreadPool(6, runnable -> {
        Thread thread = new Thread(runnable, "stock-insight-io");
        thread.setDaemon(true);
        return thread;
    });
    private final ConcurrentHashMap<String, Cached> cache = new ConcurrentHashMap<>();

    public StockInsightService(BriefJsonClient pages, ObjectMapper mapper, YahooChartService charts) {
        this.pages = pages;
        this.mapper = mapper;
        this.charts = charts;
    }

    public Map<String, Object> insight(String rawSymbol) {
        String symbol = rawSymbol == null ? "" : rawSymbol.trim().toUpperCase(Locale.ROOT);
        if (!SYMBOL.matcher(symbol).matches()) {
            throw new IllegalArgumentException("Enter a ticker such as INFY or M&M.");
        }
        Cached hit = cache.get(symbol);
        if (hit != null && hit.until().isAfter(Instant.now())) {
            return hit.row();
        }
        try {
            Map<String, Object> row = fetch(symbol);
            cache.put(symbol, new Cached(Instant.now().plus(CACHE_TTL), deepCopy(row)));
            return row;
        } catch (RuntimeException ex) {
            Map<String, Object> degraded = StockInsightMapper.blank(symbol);
            degraded.put("degraded", true);
            return degraded;
        }
    }

    private Map<String, Object> fetch(String symbol) {
        CompletableFuture<JsonNode> infoFuture = CompletableFuture.supplyAsync(
                () -> fetchJson("https://api.tickertape.in/stocks/info/" + encode(symbol)), io);
        CompletableFuture<JsonNode> searchFuture = CompletableFuture.supplyAsync(
                () -> fetchJson("https://api.moneycontrol.com/mcapi/v1/stock/search?query=" + encode(symbol)), io);
        CompletableFuture<HoldingBriefTexts.Target> targetFuture = searchFuture.thenApplyAsync(search -> {
            String scId = HoldingBriefTexts.scId(search, symbol);
            if (scId.isEmpty()) return new HoldingBriefTexts.Target("", "", "");
            return HoldingBriefTexts.target(fetchJson(
                    "https://api.moneycontrol.com/mcapi/v1/stock/estimates/price-forecast?scId="
                            + encode(scId) + "&ex=N&deviceType=W"));
        }, io);
        CompletableFuture<HoldingBriefTexts.Consensus> consensusFuture = searchFuture.thenApplyAsync(search -> {
            String scId = HoldingBriefTexts.scId(search, symbol);
            if (scId.isEmpty()) return new HoldingBriefTexts.Consensus("", "", List.of());
            return HoldingBriefTexts.consensus(fetchJson(
                    "https://api.moneycontrol.com/mcapi/v1/stock/estimates/analyst-rating?deviceType=W&scId="
                            + encode(scId) + "&ex=N"));
        }, io);

        boolean complete = false;
        try {
            CompletableFuture.allOf(infoFuture, targetFuture, consensusFuture)
                    .get(PROVIDER_TIMEOUT.toSeconds(), TimeUnit.SECONDS);
            complete = true;
        } catch (Exception ex) {
            infoFuture.cancel(true);
            searchFuture.cancel(true);
            targetFuture.cancel(true);
            consensusFuture.cancel(true);
        }

        JsonNode info = finished(infoFuture, null);
        HoldingBriefTexts.Target target = finished(targetFuture, new HoldingBriefTexts.Target("", "", ""));
        HoldingBriefTexts.Consensus consensus = finished(
                consensusFuture, new HoldingBriefTexts.Consensus("", "", List.of()));

        Map<String, Object> raw = new LinkedHashMap<>();
        raw.put("symbol", symbol);
        raw.put("name", HoldingBriefTexts.companyName(info, symbol));
        raw.put("sector", HoldingBriefTexts.sector(info, symbol));
        raw.put("target", target.mean());
        raw.put("high", target.high());
        raw.put("low", target.low());
        raw.put("analysts", consensus.analysts());
        raw.put("ratings", consensus.ratings());
        Double price = StockInsightMapper.priceFromInfo(info, symbol);
        if (price != null) {
            raw.put("lastPrice", price);
        } else {
            YahooChartService.ListedQuote listed = charts.listedQuote(symbol);
            if (listed != null) {
                raw.put("lastPrice", listed.price());
                raw.put("priceAsOf", listed.asOf());
                String name = String.valueOf(raw.getOrDefault("name", ""));
                if ((name.isBlank() || name.equalsIgnoreCase(symbol)) && listed.name() != null) {
                    raw.put("name", listed.name());
                }
            }
        }
        if (!complete) raw.put("degraded", true);
        // TODO(detail-step-3): sector index return source not wired — sectorGrowth stays null
        return StockInsightMapper.normalize(raw, symbol);
    }

    private JsonNode fetchJson(String url) {
        try {
            return mapper.readTree(pages.get(url));
        } catch (Exception ex) {
            return null;
        }
    }

    private static <T> T finished(CompletableFuture<T> future, T fallback) {
        try {
            if (!future.isDone() || future.isCompletedExceptionally()) return fallback;
            T value = future.getNow(fallback);
            return value == null ? fallback : value;
        } catch (Exception ex) {
            return fallback;
        }
    }

    private static String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }

    /** Test hook: seed cache without calling providers. */
    void putCacheForTest(String symbol, Map<String, Object> row) {
        cache.put(symbol, new Cached(Instant.now().plus(CACHE_TTL), deepCopy(row)));
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> deepCopy(Map<String, Object> row) {
        Map<String, Object> copy = new LinkedHashMap<>();
        if (row == null) return copy;
        for (Map.Entry<String, Object> entry : row.entrySet()) {
            Object value = entry.getValue();
            if (value instanceof Map<?, ?> nested) {
                copy.put(entry.getKey(), deepCopy((Map<String, Object>) nested));
            } else if (value instanceof List<?> list) {
                copy.put(entry.getKey(), List.copyOf(list));
            } else {
                copy.put(entry.getKey(), value);
            }
        }
        return copy;
    }

    private record Cached(Instant until, Map<String, Object> row) {}
}

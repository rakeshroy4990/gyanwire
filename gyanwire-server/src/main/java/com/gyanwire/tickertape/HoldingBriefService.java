package com.gyanwire.tickertape;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.cache.WebResponseStore;
import com.gyanwire.news.FeedFetcher;
import com.gyanwire.news.FeedParser;
import com.gyanwire.research.ResearchException;
import com.gyanwire.research.engine.PublishedDates;
import org.springframework.stereotype.Service;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

/** Published target, consensus, and a few headlines for symbols already on the page. */
@Service
public class HoldingBriefService {

    private static final Pattern SYMBOL = Pattern.compile("^[A-Z0-9][A-Z0-9.\\-]{0,14}$");
    private static final Duration FRESH = Duration.ofHours(6);
    private static final Duration MISS = Duration.ofMinutes(10);
    private static final Duration SAVED = Duration.ofMinutes(1);
    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() {};
    private static final int MAX_STORIES = 3;

    private final BriefJsonClient pages;
    private final FeedFetcher feeds;
    private final ObjectMapper mapper;
    private final WebResponseStore responses;
    private final ExecutorService workers = Executors.newFixedThreadPool(4, runnable -> {
        Thread thread = new Thread(runnable, "holding-brief");
        thread.setDaemon(true);
        return thread;
    });
    private final ExecutorService io = Executors.newFixedThreadPool(8, runnable -> {
        Thread thread = new Thread(runnable, "holding-brief-io");
        thread.setDaemon(true);
        return thread;
    });
    private final ConcurrentHashMap<String, Cached> cache = new ConcurrentHashMap<>();

    public HoldingBriefService(BriefJsonClient pages, FeedFetcher feeds, ObjectMapper mapper, WebResponseStore responses) {
        this.pages = pages;
        this.feeds = feeds;
        this.mapper = mapper;
        this.responses = responses;
    }

    void clearMemoryForTest() {
        cache.clear();
    }

    public Map<String, Object> lookup(UUID userId, List<String> symbols) {
        if (userId == null) {
            throw new ResearchException("Sign in to connect Tickertape.", "AUTH_UNAUTHORIZED", 401);
        }
        List<String> wanted = normalize(symbols, 5);
        List<Future<Map<String, Object>>> futures = new ArrayList<>();
        for (String symbol : wanted) {
            futures.add(workers.submit(() -> one(symbol)));
        }
        List<Map<String, Object>> rows = new ArrayList<>();
        for (int i = 0; i < futures.size(); i++) {
            try {
                rows.add(futures.get(i).get(25, TimeUnit.SECONDS));
            } catch (Exception ex) {
                rows.add(savedOrBlank(wanted.get(i)));
            }
        }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("holdings", rows);
        return body;
    }

    public Map<String, Object> lookupSaved(UUID userId, List<String> symbols) {
        if (userId == null) throw new ResearchException("Sign in to connect Tickertape.", "AUTH_UNAUTHORIZED", 401);
        return Map.of("holdings", normalize(symbols, 100).stream().map(symbol -> {
            Cached recent = cache.get(symbol);
            if (recent != null && recent.until().isAfter(Instant.now())) return current(recent.row());
            Map<String, Object> saved = recallBrief(symbol);
            return saved == null ? blank(symbol) : saved;
        }).toList());
    }

    private Map<String, Object> one(String symbol) {
        // Stripe by symbol so overlapping requests share one provider refresh.
        synchronized (refreshLocks[(symbol.hashCode() & Integer.MAX_VALUE) % refreshLocks.length]) {
            return refreshIfNeeded(symbol);
        }
    }

    private final Object[] refreshLocks = java.util.stream.IntStream.range(0, 32)
            .mapToObj(index -> new Object()).toArray();

    private Map<String, Object> refreshIfNeeded(String symbol) {
        Cached cached = cache.get(symbol);
        if (cached != null && cached.until().isAfter(Instant.now()) && named(cached.row())) {
            return current(cached.row());
        }
        var storedFresh = responses.recallFresh(WebResponseStore.brief(symbol), MAP, FRESH)
                .filter(row -> named(row) && useful(row));
        if (storedFresh.isPresent()) return current(storedFresh.get());
        CompletableFuture<JsonNode> infoFuture = CompletableFuture.supplyAsync(
                () -> fetch(infoUrl(symbol)), io);
        CompletableFuture<String> medianFuture = CompletableFuture.supplyAsync(
                () -> HoldingBriefTexts.median(fetch(
                        "https://stockanalysis.com/quote/nse/" + encode(symbol) + "/forecast/__data.json")),
                io);
        CompletableFuture<JsonNode> searchFuture = CompletableFuture.supplyAsync(
                () -> fetch("https://api.moneycontrol.com/mcapi/v1/stock/search?query=" + encode(symbol)), io);
        CompletableFuture<HoldingBriefTexts.Target> targetFuture = searchFuture.thenApplyAsync(search -> {
            String scId = HoldingBriefTexts.scId(search, symbol);
            if (scId.isEmpty()) return new HoldingBriefTexts.Target("", "", "");
            return HoldingBriefTexts.target(fetch(
                    "https://api.moneycontrol.com/mcapi/v1/stock/estimates/price-forecast?scId="
                            + encode(scId) + "&ex=N&deviceType=W"));
        }, io);
        CompletableFuture<HoldingBriefTexts.Consensus> consensusFuture = searchFuture.thenApplyAsync(search -> {
            String scId = HoldingBriefTexts.scId(search, symbol);
            if (scId.isEmpty()) return new HoldingBriefTexts.Consensus("", "", List.of());
            return HoldingBriefTexts.consensus(fetch(
                    "https://api.moneycontrol.com/mcapi/v1/stock/estimates/analyst-rating?deviceType=W&scId="
                            + encode(scId) + "&ex=N"));
        }, io);
        CompletableFuture<JsonNode> ideasFuture = searchFuture.thenApplyAsync(search -> {
            String scId = HoldingBriefTexts.scId(search, symbol);
            if (scId.isEmpty()) return null;
            return fetch(
                    "https://api.moneycontrol.com/mcapi/v1/broker-research/stock-ideas?scId="
                            + encode(scId) + "&start=0&limit=200");
        }, io);
        CompletableFuture<List<Map<String, String>>> callsFuture = ideasFuture.thenApplyAsync(
                ideas -> HoldingBriefTexts.calls(ideas), io);
        CompletableFuture<List<Map<String, String>>> notesFuture = ideasFuture.thenApplyAsync(
                ideas -> HoldingBriefTexts.notes(ideas), io);
        CompletableFuture<List<Map<String, String>>> storiesFuture = infoFuture.thenApplyAsync(info -> {
            try {
                return stories(symbol, HoldingBriefTexts.companyName(info, symbol));
            } catch (RuntimeException ex) {
                return List.of();
            }
        }, io);

        boolean complete = false;
        try {
            CompletableFuture.allOf(
                    infoFuture, targetFuture, consensusFuture, callsFuture, notesFuture, storiesFuture, medianFuture)
                    .get(20, TimeUnit.SECONDS);
            complete = true;
        } catch (Exception ex) {
            infoFuture.cancel(true);
            searchFuture.cancel(true);
            targetFuture.cancel(true);
            consensusFuture.cancel(true);
            ideasFuture.cancel(true);
            callsFuture.cancel(true);
            notesFuture.cancel(true);
            storiesFuture.cancel(true);
            medianFuture.cancel(true);
        }

        JsonNode info = finished(infoFuture, null);
        String sector = HoldingBriefTexts.sector(info, symbol);
        String name = HoldingBriefTexts.companyName(info, symbol);
        HoldingBriefTexts.Target target = finished(targetFuture, new HoldingBriefTexts.Target("", "", ""));
        String median = finished(medianFuture, "");
        HoldingBriefTexts.Consensus consensus = finished(
                consensusFuture, new HoldingBriefTexts.Consensus("", "", List.of()));
        List<Map<String, String>> stories = finished(storiesFuture, List.of());
        List<Map<String, String>> calls = finished(callsFuture, List.of());
        List<Map<String, String>> notes = finished(notesFuture, List.of());
        Map<String, Object> row = blank(symbol);
        row.put("sector", sector);
        row.put("name", name);
        row.put("target", target.mean());
        row.put("high", target.high());
        row.put("low", target.low());
        row.put("median", median);
        row.put("consensus", consensus.label());
        row.put("analysts", consensus.analysts());
        row.put("ratings", consensus.ratings());
        row.put("calls", HoldingBriefTexts.recentNotes(calls, java.time.LocalDate.now()));
        row.put("notes", HoldingBriefTexts.recentNotes(notes, java.time.LocalDate.now()));
        row.put("stories", HoldingBriefTexts.recentStories(stories, Instant.now()));
        boolean hit = useful(row);
        Map<String, Object> stored = Map.copyOf(shallow(row));
        Map<String, Object> previous = recallBrief(symbol);
        // A sector-only reply must not replace a saved target, consensus, and calls.
        if (complete && hit && (previous == null || richness(stored) >= richness(previous))) {
            cache.put(symbol, new Cached(Instant.now().plus(FRESH), stored));
            responses.remember(WebResponseStore.brief(symbol), stored);
            return stored;
        }
        if (previous != null) return markSaved(symbol, previous);
        if (complete) {
            cache.put(symbol, new Cached(Instant.now().plus(MISS), stored));
        }
        return stored;
    }

    private Map<String, Object> savedOrBlank(String symbol) {
        Map<String, Object> saved = recallBrief(symbol);
        return saved != null ? markSaved(symbol, saved) : blank(symbol);
    }

    private Map<String, Object> recallBrief(String symbol) {
        Optional<Map<String, Object>> row = responses.recall(WebResponseStore.brief(symbol), MAP);
        if (row.isEmpty() || !useful(row.get()) || !named(row.get())) return null;
        return current(row.get());
    }

    private Map<String, Object> markSaved(String symbol, Map<String, Object> row) {
        Map<String, Object> copy = new LinkedHashMap<>(current(row));
        copy.remove("fromCache");
        copy.put("fromCache", true);
        cache.put(symbol, new Cached(Instant.now().plus(SAVED), copy));
        return copy;
    }

    private static boolean named(Map<String, Object> row) {
        Object name = row == null ? null : row.get("name");
        return name instanceof String text && !text.isBlank();
    }

    private static Map<String, Object> current(Map<String, Object> row) {
        Map<String, Object> copy = new LinkedHashMap<>(row);
        copy.put("calls", HoldingBriefTexts.recentNotes(asRows(row.get("calls")), java.time.LocalDate.now()));
        copy.put("notes", HoldingBriefTexts.recentNotes(asRows(row.get("notes")), java.time.LocalDate.now()));
        copy.put("stories", HoldingBriefTexts.recentStories(asRows(row.get("stories")), Instant.now()));
        return copy;
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, String>> asRows(Object value) {
        if (!(value instanceof List<?> list)) return List.of();
        List<Map<String, String>> rows = new ArrayList<>();
        for (Object item : list) {
            if (item instanceof Map<?, ?> map) rows.add((Map<String, String>) map);
        }
        return rows;
    }

    private static int richness(Map<String, Object> row) {
        int score = 0;
        for (String key : List.of("sector", "name", "target", "high", "low", "median", "consensus", "analysts")) {
            Object value = row.get(key);
            if (value instanceof String text && !text.isBlank()) score++;
        }
        for (String key : List.of("stories", "calls", "notes", "ratings")) {
            Object value = row.get(key);
            if (value instanceof List<?> list && !list.isEmpty()) score++;
        }
        return score;
    }

    private static boolean useful(Map<String, Object> row) {
        if (row == null || row.isEmpty()) return false;
        for (String key : List.of("sector", "name", "target", "median", "consensus")) {
            Object value = row.get(key);
            if (value instanceof String text && !text.isBlank()) return true;
        }
        for (String key : List.of("stories", "calls", "notes", "ratings")) {
            Object value = row.get(key);
            if (value instanceof List<?> list && !list.isEmpty()) return true;
        }
        return false;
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

    private String infoUrl(String symbol) {
        String sid = HoldingBriefTexts.tickertapeSid(
                fetch("https://api.tickertape.in/stocks/search?text=" + encode(symbol)), symbol);
        if (sid.isEmpty()) sid = symbol;
        return "https://api.tickertape.in/stocks/info/" + encode(sid);
    }

    private JsonNode fetch(String url) {
        try {
            return read(pages.get(url));
        } catch (RuntimeException ex) {
            return null;
        }
    }

    private Map<String, Object> shallow(Map<String, Object> row) {
        Map<String, Object> copy = new LinkedHashMap<>(row);
        copy.put("ratings", List.copyOf((List<?>) row.get("ratings")));
        copy.put("calls", List.copyOf((List<?>) row.get("calls")));
        copy.put("notes", List.copyOf((List<?>) row.get("notes")));
        copy.put("stories", List.copyOf((List<?>) row.get("stories")));
        return copy;
    }

    private List<Map<String, String>> stories(String symbol, String company) {
        String name = company == null ? "" : company.replace("\"", "").trim();
        String who = name.isBlank()
                ? "\"" + symbol + "\""
                : "(\"" + name + "\" OR \"" + symbol + "\")";
        String events = who + " (stake OR promoter OR \"bulk deal\" OR \"block deal\" OR project OR plant OR capex OR results OR merger OR upgrade OR downgrade OR \"price target\" OR overweight OR underweight)";
        String brokers = who + " (\"Morgan Stanley\" OR \"Goldman Sachs\" OR \"JP Morgan\" OR Jefferies OR CLSA OR Nomura OR Macquarie OR Bernstein OR UBS OR HSBC OR Citi OR \"Bank of America\" OR \"ICICI Securities\" OR \"Motilal Oswal\")";
        List<FeedParser.Item> items = new ArrayList<>();
        items.addAll(itemsOf(brokers));
        items.addAll(itemsOf(events));
        List<Map<String, String>> calls = new ArrayList<>();
        List<Map<String, String>> rest = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();
        for (FeedParser.Item item : items) {
            if (!HoldingBriefTexts.mentionsHolding(item.title(), symbol, company)) continue;
            HoldingBriefTexts.Headline headline = HoldingBriefTexts.headline(item.title(), item.snippet());
            if (headline == null) continue;
            String link = item.link() == null ? "" : item.link().trim();
            if (!link.startsWith("https://") || !seen.add(link)) continue;
            Map<String, String> story = new LinkedHashMap<>();
            story.put("title", headline.title());
            story.put("url", link);
            story.put("source", headline.source().isEmpty() ? "News" : headline.source());
            story.put("kind", headline.kind());
            if (!headline.broker().isEmpty()) story.put("broker", headline.broker());
            if (!headline.stance().isEmpty()) story.put("stance", headline.stance());
            if (!headline.target().isEmpty()) story.put("target", headline.target());
            Instant published = PublishedDates.parse(item.publishedRaw());
            if (published == null || published.isBefore(Instant.now().minus(java.time.Duration.ofDays(30)))) continue;
            story.put("publishedAt", published.toString());
            if (repeatOf(calls, story) || repeatOf(rest, story)) continue;
            if ("broker".equals(headline.kind())) calls.add(story);
            else rest.add(story);
        }
        List<Map<String, String>> stories = new ArrayList<>();
        stories.addAll(calls);
        stories.addAll(rest);
        if (stories.size() > MAX_STORIES) return List.copyOf(stories.subList(0, MAX_STORIES));
        return stories;
    }

    /** A reworded copy replaces the kept headline only when it is newer. */
    private static boolean repeatOf(List<Map<String, String>> stories, Map<String, String> story) {
        for (int i = 0; i < stories.size(); i++) {
            Map<String, String> kept = stories.get(i);
            if (!HoldingBriefTexts.sameStory(kept.get("title"), story.get("title"))) continue;
            String candidate = story.get("publishedAt");
            String current = kept.get("publishedAt");
            if (candidate != null && !candidate.isBlank() && (current == null || current.isBlank() || candidate.compareTo(current) > 0)) {
                stories.set(i, story);
            }
            return true;
        }
        return false;
    }

    private List<FeedParser.Item> itemsOf(String query) {
        String url = "https://news.google.com/rss/search?q=" + encode(query + " when:30d")
                + "&hl=en-IN&gl=IN&ceid=IN:en";
        FeedFetcher.Fetch fetch = feeds.fetch(url, null, null);
        if (fetch == null || fetch.items() == null) return List.of();
        return fetch.items();
    }

    private JsonNode read(String body) {
        if (body == null || body.isBlank()) return null;
        try {
            return mapper.readTree(body);
        } catch (Exception ex) {
            return null;
        }
    }

    private static List<String> normalize(List<String> symbols, int max) {
        if (symbols == null || symbols.isEmpty()) {
            throw new ResearchException("Add at least one symbol.", "VALIDATION_ERROR", 400);
        }
        if (symbols.size() > max) {
            throw new ResearchException("Ask for at most " + max + " symbols.", "VALIDATION_ERROR", 400);
        }
        Set<String> unique = new LinkedHashSet<>();
        for (String symbol : symbols) {
            String ticker = symbol == null ? "" : symbol.trim().toUpperCase(Locale.ROOT);
            if (!SYMBOL.matcher(ticker).matches()) {
                throw new ResearchException("Enter a ticker such as INFY or TCS.", "VALIDATION_ERROR", 400);
            }
            unique.add(ticker);
        }
        if (unique.isEmpty()) {
            throw new ResearchException("Add at least one symbol.", "VALIDATION_ERROR", 400);
        }
        return List.copyOf(unique);
    }

    private static Map<String, Object> blank(String symbol) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("symbol", symbol);
        row.put("name", "");
        row.put("sector", "");
        row.put("target", "");
        row.put("high", "");
        row.put("low", "");
        row.put("median", "");
        row.put("consensus", "");
        row.put("analysts", "");
        row.put("ratings", List.of());
        row.put("calls", List.of());
        row.put("notes", List.of());
        row.put("stories", List.of());
        return row;
    }

    private static String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }

    private record Cached(Instant until, Map<String, Object> row) {}
}

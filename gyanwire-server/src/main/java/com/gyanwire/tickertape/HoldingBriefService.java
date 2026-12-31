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

    /** Listing-level cache is isolated from ticker-level portfolio research. */
    public Map<String,Object> lookupListing(UUID userId, Map<String,Object> listing) {
        if (userId == null) throw new ResearchException("Sign in to connect Tickertape.", "AUTH_UNAUTHORIZED", 401);
        String symbol=String.valueOf(listing.getOrDefault("symbol",""));
        String code=String.valueOf(listing.getOrDefault("bseCode","")), isin=String.valueOf(listing.getOrDefault("isin",""));
        if (!"BSE".equals(listing.get("venue")) || !code.matches("[0-9]{6}") || !isin.matches("INE[A-Z0-9]{9}")
                || !(listing.get("listingId") instanceof Number) || symbol.isBlank()) return Map.of("holdings",List.of());
        String key="BSE:"+code+":"+isin+":"+symbol;
        Map<String,Object> row;
        Future<Map<String,Object>> pending=workers.submit(() -> {
            synchronized (refreshLocks[(key.hashCode() & Integer.MAX_VALUE) % refreshLocks.length]) {
                Cached local=cache.get(key);
                if(local!=null && local.until().isAfter(Instant.now())) return current(local.row());
                var saved=responses.recallFresh(WebResponseStore.brief(key),MAP,FRESH)
                        .filter(r -> Boolean.TRUE.equals(r.get("researchIdentityVerified")));
                if(saved.isPresent()) return current(saved.get());
                var fresh=bseBrief(listing,code,isin);
                boolean hit=Boolean.TRUE.equals(fresh.get("researchIdentityVerified"))
                        && "available".equals(fresh.get("researchStatus"));
                cache.put(key,new Cached(Instant.now().plus(hit?FRESH:MISS),fresh));
                if(hit) responses.remember(WebResponseStore.brief(key),fresh);
                return fresh;
            }
        });
        try { row=pending.get(25,TimeUnit.SECONDS); }
        catch(Exception ex) { pending.cancel(true); row=blank(symbol); row.put("researchStatus","provider_unavailable"); }
        var result=new LinkedHashMap<>(row);
        result.put("symbol",symbol);
        result.put("listingId",listing.get("listingId"));
        result.put("exchange","BSE");
        result.put("isin",isin);
        return Map.of("holdings",List.of(result));
    }

    private Map<String,Object> bseBrief(Map<String,Object> listing,String code,String isin) {
        String symbol=String.valueOf(listing.get("symbol")), company=java.util.Objects.toString(listing.get("companyName"),"");
        var row=blank(symbol);
        row.put("name",company);
        row.put("sector",java.util.Objects.toString(listing.get("sector"),""));
        row.put("providerExchange","BSE");
        String root="https://api.moneycontrol.com/mcapi/v1/";
        String issuer=java.util.Objects.toString(listing.get("issuerSymbol"),"");
        if (!issuer.isBlank() && SYMBOL.matcher(issuer).matches()) {
            // Directory proves the same issuer; the provider's NSE observation remains labelled NSE.
            var nse=refreshIfNeeded(issuer);
            if (Boolean.TRUE.equals(nse.get("researchIdentityVerified")) &&
                    (!java.util.Objects.toString(nse.get("target"),"").isBlank()
                     || !java.util.Objects.toString(nse.get("median"),"").isBlank()
                     || !asRows(nse.get("notes")).isEmpty())) {
                var mapped=new LinkedHashMap<>(nse);
                mapped.put("providerExchange","NSE");
                mapped.put("researchStatus","available");
                return mapped;
            }
        }
        String id=HoldingBriefTexts.verifiedBseScId(fetch(root+"stock/search?query="+encode(code)),code,isin);
        if(id.isEmpty() && !company.isBlank())
            id=HoldingBriefTexts.verifiedBseScId(fetch(root+"stock/search?query="+encode(company)),code,isin);
        if(id.isEmpty()) { row.put("researchStatus","identity_unavailable"); return row; }
        row.put("researchIdentityVerified",true);
        String sc=encode(id);
        var target=CompletableFuture.supplyAsync(() -> HoldingBriefTexts.target(fetch(root+"stock/estimates/price-forecast?scId="+sc+"&ex=B&deviceType=W")),io);
        var consensus=CompletableFuture.supplyAsync(() -> HoldingBriefTexts.consensus(fetch(root+"stock/estimates/analyst-rating?deviceType=W&scId="+sc+"&ex=B")),io);
        var ideas=CompletableFuture.supplyAsync(() -> fetch(root+"broker-research/stock-ideas?scId="+sc+"&start=0&limit=200"),io);
        try { CompletableFuture.allOf(target,consensus,ideas).get(15,TimeUnit.SECONDS); }
        catch(Exception ex) { /* independent completed evidence remains usable */ }
        var t=finished(target,new HoldingBriefTexts.Target("","",""));
        var c=finished(consensus,new HoldingBriefTexts.Consensus("","",List.of()));
        var n=finished(ideas,null);
        row.put("target",t.mean()); row.put("high",t.high()); row.put("low",t.low());
        row.put("targetSource","Moneycontrol");
        row.put("consensus",c.label()); row.put("analysts",c.analysts()); row.put("ratings",c.ratings());
        row.put("calls",HoldingBriefTexts.recentNotes(HoldingBriefTexts.calls(n),java.time.LocalDate.now()));
        row.put("notes",HoldingBriefTexts.recentNotes(HoldingBriefTexts.notes(n),java.time.LocalDate.now()));
        row.put("researchStatus",t.mean().isBlank() && c.label().isBlank() && asRows(row.get("notes")).isEmpty()?"no_targets":"available");
        return row;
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
        if (cached != null && cached.until().isAfter(Instant.now()) && named(cached.row()) && cached.row().containsKey("researchLinks")) {
            return current(cached.row());
        }
        var storedFresh = responses.recallFresh(WebResponseStore.brief(symbol), MAP, FRESH)
                .filter(row -> named(row) && useful(row) && row.containsKey("researchLinks"));
        if (storedFresh.isPresent()) return current(storedFresh.get());
        CompletableFuture<JsonNode> infoFuture = CompletableFuture.supplyAsync(
                () -> fetch(infoUrl(symbol)), io);
        CompletableFuture<String> medianFuture = CompletableFuture.supplyAsync(
                () -> HoldingBriefTexts.median(fetch(
                        "https://stockanalysis.com/quote/nse/" + encode(symbol) + "/forecast/__data.json")),
                io);
        CompletableFuture<JsonNode> searchFuture = CompletableFuture.supplyAsync(
                () -> fetch("https://api.moneycontrol.com/mcapi/v1/stock/search?query=" + encode(symbol)), io);
        CompletableFuture<String> verifiedId = searchFuture.thenCombineAsync(infoFuture, (search, info) ->
                HoldingBriefTexts.verifiedScId(search, symbol, HoldingBriefTexts.companyName(info, symbol)), io);
        CompletableFuture<HoldingBriefTexts.Target> targetFuture = verifiedId.thenApplyAsync(scId -> {
            if (scId.isEmpty()) return new HoldingBriefTexts.Target("", "", "");
            return HoldingBriefTexts.target(fetch(
                    "https://api.moneycontrol.com/mcapi/v1/stock/estimates/price-forecast?scId="
                            + encode(scId) + "&ex=N&deviceType=W"));
        }, io);
        CompletableFuture<HoldingBriefTexts.Consensus> consensusFuture = verifiedId.thenApplyAsync(scId -> {
            if (scId.isEmpty()) return new HoldingBriefTexts.Consensus("", "", List.of());
            return HoldingBriefTexts.consensus(fetch(
                    "https://api.moneycontrol.com/mcapi/v1/stock/estimates/analyst-rating?deviceType=W&scId="
                            + encode(scId) + "&ex=N"));
        }, io);
        CompletableFuture<JsonNode> ideasFuture = verifiedId.thenApplyAsync(scId -> {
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

        CompletableFuture<List<Map<String, String>>> researchFuture = infoFuture.thenApplyAsync(info ->
                researchLinks(HoldingBriefTexts.companyName(info, symbol)), io)
                .exceptionally(ex -> List.of()).completeOnTimeout(List.of(), 12, TimeUnit.SECONDS);

        boolean complete = false;
        try {
            CompletableFuture.allOf(
                    infoFuture, targetFuture, consensusFuture, callsFuture, notesFuture, storiesFuture, medianFuture, researchFuture)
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
            verifiedId.cancel(true);
            researchFuture.cancel(true);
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
        row.put("targetSource", "Moneycontrol");
        row.put("medianSource", "Stock Analysis");
        row.put("consensus", consensus.label());
        row.put("analysts", consensus.analysts());
        row.put("ratings", consensus.ratings());
        row.put("calls", HoldingBriefTexts.recentNotes(calls, java.time.LocalDate.now()));
        row.put("notes", HoldingBriefTexts.recentNotes(notes, java.time.LocalDate.now()));
        row.put("stories", HoldingBriefTexts.recentStories(stories, Instant.now()));
        row.put("researchLinks", finished(researchFuture, List.of()));
        row.put("researchIdentityVerified", !finished(verifiedId, "").isBlank());
        boolean hit = useful(row);
        Map<String, Object> stored = Map.copyOf(shallow(row));
        Map<String, Object> previous = recallBrief(symbol);
        // A sector-only reply must not replace a saved target, consensus, and calls.
        if (complete && hit && (previous == null || richness(stored) >= richness(previous))) {
            cache.put(symbol, new Cached(Instant.now().plus(FRESH), stored));
            responses.remember(WebResponseStore.brief(symbol), stored);
            return stored;
        }
        if (previous != null) {
            // Preserve the saved brief on partial provider failure, but do not discard
            // fresh independent discovery for the same verified issuer.
            if (!name.isBlank() && name.equalsIgnoreCase(String.valueOf(previous.get("name")))
                    && !asRows(stored.get("researchLinks")).isEmpty()) {
                previous = new LinkedHashMap<>(previous);
                previous.put("researchLinks", stored.get("researchLinks"));
            }
            return markSaved(symbol, previous);
        }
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
        // Legacy saved rows used Moneycontrol for range/count and Stock Analysis
        // for median. Retain provenance even when serving an older cache entry.
        copy.putIfAbsent("targetSource", "Moneycontrol");
        if (!java.util.Objects.toString(copy.get("median"), "").isBlank())
            copy.putIfAbsent("medianSource", "Stock Analysis");
        copy.put("calls", HoldingBriefTexts.recentNotes(asRows(row.get("calls")), java.time.LocalDate.now()));
        copy.put("notes", HoldingBriefTexts.recentNotes(asRows(row.get("notes")), java.time.LocalDate.now()));
        copy.put("stories", HoldingBriefTexts.recentStories(asRows(row.get("stories")), Instant.now()));
        if (row.containsKey("researchLinks"))
            copy.put("researchLinks", recentResearchLinks(asRows(row.get("researchLinks")), Instant.now()));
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
        for (String key : List.of("stories", "calls", "notes", "ratings", "researchLinks")) {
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
        for (String key : List.of("stories", "calls", "notes", "ratings", "researchLinks")) {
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
        copy.put("researchLinks", List.copyOf((List<?>) row.get("researchLinks")));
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

    private List<Map<String, String>> researchLinks(String company) {
        String name = company == null ? "" : company.replaceAll("(?i)\\b(limited|ltd|private|pvt)\\b", "")
                .replace("\"", "").trim();
        if (name.length() < 3) return List.of();
        String query = "\"" + name + "\" (\"price target\" OR \"target price\" OR brokerage OR \"research report\")";
        return researchLinksFrom(itemsOf(query, 365), name, Instant.now());
    }

    static List<Map<String, String>> researchLinksFrom(List<FeedParser.Item> items, String name, Instant now) {
        Map<String, Map<String, String>> unique = new LinkedHashMap<>();
        for (FeedParser.Item item : items) {
            String title = item.title() == null ? "" : item.title().trim();
            if (!HoldingBriefTexts.mentionsHolding(title, "", name)) continue;
            if (!Pattern.compile("(?i)price target|target price|target of|brokerage|research report|equity research").matcher(title).find()) continue;
            String link = item.link() == null ? "" : item.link().trim();
            try {
                var uri = java.net.URI.create(link);
                if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null || uri.getUserInfo() != null) continue;
            } catch (RuntimeException ex) { continue; }
            Instant date = PublishedDates.parse(item.publishedRaw());
            if (date == null || date.isAfter(now) || date.isBefore(now.minus(Duration.ofDays(365)))) continue;
            String source = title.contains(" - ") ? title.substring(title.lastIndexOf(" - ") + 3) : "Research coverage";
            unique.putIfAbsent(link, Map.of("title", title, "url", link, "publishedAt", date.toString(), "source", source));
        }
        return recentResearchLinks(new ArrayList<>(unique.values()), now);
    }

    private static List<Map<String, String>> recentResearchLinks(List<Map<String, String>> rows, Instant now) {
        return rows.stream().filter(row -> {
            Instant date = PublishedDates.parse(row.get("publishedAt"));
            return date != null && !date.isAfter(now) && !date.isBefore(now.minus(Duration.ofDays(365)));
        }).sorted(java.util.Comparator.comparing((Map<String, String> row) -> row.get("publishedAt")).reversed())
                .limit(5).toList();
    }

    private List<FeedParser.Item> itemsOf(String query) {
        return itemsOf(query, 30);
    }

    private List<FeedParser.Item> itemsOf(String query, int days) {
        String url = "https://news.google.com/rss/search?q=" + encode(query + " when:" + days + "d")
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
        row.put("researchLinks", List.of());
        row.put("researchIdentityVerified", false);
        return row;
    }

    private static String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }

    private record Cached(Instant until, Map<String, Object> row) {}
}

package com.gyanwire.ideas.evidence;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.mcp.McpStreamableClient;
import com.gyanwire.research.engine.HttpFetchClient;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

/**
 * Live zero-auth open-source demand validation inspired by DemandRadar / DemandScope:
 * queries HN Algolia, Reddit public search JSON, and npm download stats in parallel.
 * Never throws and never caches failed/rate-limited responses.
 */
@Service
public class DemandEvidenceService {

    private static final Duration SUCCESS_TTL = Duration.ofHours(6);
    private static final int FETCH_TIMEOUT_MS = 2_400;
    private static final long TOTAL_BUDGET_MS = 3_000L;
    private static final String USER_AGENT = "GyanwireResearch/1.0 (+https://gyanwire.com)";

    private static final Pattern BUYING_INTENT = Pattern.compile(
            "\\b(would pay|pay for|willing to pay|budget for|wish there was|is there an app|"
                    + "need a tool|looking for|alternative to|replacement for|frustrated|annoying|"
                    + "manual|spreadsheet|workaround)\\b",
            Pattern.CASE_INSENSITIVE);

    private static final Set<String> STOP = Set.of(
            "the", "and", "for", "with", "from", "this", "that", "into", "over", "after", "amid",
            "says", "said", "will", "new", "launches", "launched", "unveils", "announces", "rolls",
            "india", "indian", "global", "today", "week", "year", "now", "more", "most", "about");

    private final HttpFetchClient http;
    private final ObjectMapper mapper;
    private final McpStreamableClient mcp;
    private final String trendPulseMcpUrl;
    private final String gatewayToken;
    private final ConcurrentHashMap<String, CachedPulse> cache = new ConcurrentHashMap<>();
    private final ExecutorService pool = Executors.newFixedThreadPool(5, runnable -> {
        Thread t = new Thread(runnable, "demand-evidence");
        t.setDaemon(true);
        return t;
    });

    public DemandEvidenceService(
            HttpFetchClient http,
            ObjectMapper mapper,
            McpStreamableClient mcp,
            @Value("${app.mcp.trend-pulse-url:}") String trendPulseMcpUrl,
            @Value("${app.mcp.gateway-token:}") String gatewayToken
    ) {
        this.http = http;
        this.mapper = mapper;
        this.mcp = mcp;
        this.trendPulseMcpUrl = trendPulseMcpUrl == null ? "" : trendPulseMcpUrl.trim();
        this.gatewayToken = gatewayToken == null ? "" : gatewayToken.trim();
    }

    public CompletableFuture<DemandPulse> gatherAsync(String headline, List<String> entities, String industry) {
        String query = buildQuery(headline, entities);
        if (query.isBlank()) {
            return CompletableFuture.completedFuture(DemandPulse.estimated(""));
        }
        CachedPulse hit = cache.get(query);
        if (hit != null && hit.expires().isAfter(Instant.now())) {
            return CompletableFuture.completedFuture(hit.pulse());
        }
        return CompletableFuture.supplyAsync(() -> gatherSync(query, industry), pool);
    }

    public DemandPulse await(CompletableFuture<DemandPulse> future) {
        if (future == null) {
            return DemandPulse.estimated("");
        }
        try {
            DemandPulse pulse = future.get(TOTAL_BUDGET_MS, TimeUnit.MILLISECONDS);
            return pulse == null ? DemandPulse.estimated("") : pulse;
        } catch (Exception ex) {
            return DemandPulse.estimated("");
        }
    }

    private DemandPulse gatherSync(String query, String industry) {
        CompletableFuture<HnResult> hnJob = CompletableFuture.supplyAsync(() -> fetchHn(query), pool);
        CompletableFuture<SoResult> soJob = CompletableFuture.supplyAsync(() -> fetchStackOverflow(query), pool);
        CompletableFuture<Integer> wikiJob = CompletableFuture.supplyAsync(() -> fetchWikipedia(query), pool);
        CompletableFuture<Long> npmJob = CompletableFuture.supplyAsync(() -> fetchNpm(query, industry), pool);
        CompletableFuture<RedditResult> mcpTrendJob = CompletableFuture.supplyAsync(() -> fetchTrendPulseMcp(query), pool);

        HnResult hn = safeJoin(hnJob, HnResult.failed());
        SoResult so = safeJoin(soJob, SoResult.failed());
        int wikiMatches = safeJoin(wikiJob, 0);
        long npmDownloads = safeJoin(npmJob, 0L);
        RedditResult mcpTrend = safeJoin(mcpTrendJob, RedditResult.failed());

        List<Snippet> snippets = new ArrayList<>();
        snippets.addAll(hn.snippets());
        snippets.addAll(so.snippets());
        snippets.addAll(mcpTrend.snippets());
        if (snippets.size() > 4) {
            snippets = new ArrayList<>(snippets.subList(0, 4));
        }

        int sourcesOk = (hn.ok() ? 1 : 0) + (so.ok() ? 1 : 0) + (mcpTrend.ok() ? 1 : 0) + (wikiMatches > 0 ? 1 : 0);
        String status = sourcesOk >= 2 ? "verified" : sourcesOk == 1 ? "partial" : "estimated";
        int totalDiscussions = hn.threads() + so.questions() + mcpTrend.posts();
        int totalIntent = so.intentHits() + mcpTrend.intentHits();
        int score = computeDemandScore(hn.threads(), hn.points(), so.questions() + mcpTrend.posts(), totalIntent, npmDownloads, sourcesOk);
        String lifecycle = classifyLifecycle(status, totalDiscussions, hn.points(), totalIntent, npmDownloads, wikiMatches);
        DemandPulse pulse = new DemandPulse(
                query,
                status,
                hn.threads(),
                hn.points(),
                mcpTrend.posts(),
                totalIntent,
                npmDownloads,
                score,
                List.copyOf(snippets),
                so.questions(),
                wikiMatches,
                lifecycle);

        if (sourcesOk > 0) {
            cache.put(query, new CachedPulse(pulse, Instant.now().plus(SUCCESS_TTL)));
        }
        return pulse;
    }

    private SoResult fetchStackOverflow(String query) {
        try {
            String encoded = URLEncoder.encode(query, StandardCharsets.UTF_8);
            String url = "https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&site=stackoverflow&pagesize=4&q=" + encoded;
            String raw = http.get(url, USER_AGENT, FETCH_TIMEOUT_MS);
            if (raw == null || raw.isBlank()) {
                return SoResult.failed();
            }
            JsonNode items = mapper.readTree(raw).path("items");
            if (!items.isArray()) {
                return SoResult.failed();
            }
            int count = items.size();
            int intentHits = 0;
            List<Snippet> snippets = new ArrayList<>();
            for (JsonNode item : items) {
                String title = item.path("title").asText("").trim();
                String link = item.path("link").asText("").trim();
                int views = item.path("view_count").asInt(0);
                String intent = detectIntent(title);
                if (!intent.isBlank()) intentHits++;
                if (snippets.size() < 2 && !title.isBlank() && link.startsWith("http")) {
                    snippets.add(new Snippet("Stack Overflow", title, link, views + " views", intent));
                }
            }
            return new SoResult(true, count, intentHits, snippets);
        } catch (Exception ex) {
            return SoResult.failed();
        }
    }

    private int fetchWikipedia(String query) {
        try {
            String encoded = URLEncoder.encode(query, StandardCharsets.UTF_8);
            String url = "https://en.wikipedia.org/w/api.php?action=opensearch&limit=3&format=json&search=" + encoded;
            String raw = http.get(url, USER_AGENT, FETCH_TIMEOUT_MS);
            if (raw == null || raw.isBlank()) {
                return 0;
            }
            JsonNode root = mapper.readTree(raw);
            return root.isArray() && root.size() >= 2 && root.get(1).isArray() ? root.get(1).size() : 0;
        } catch (Exception ex) {
            return 0;
        }
    }

    private RedditResult fetchTrendPulseMcp(String query) {
        if (mcp == null || !mcp.isConfigured(trendPulseMcpUrl)) {
            return RedditResult.failed();
        }
        var res = mcp.callTool(trendPulseMcpUrl, gatewayToken, "search_trends",
                Map.of("query", query, "sources", List.of("hackernews", "github", "pypi", "npm", "stackoverflow", "arxiv", "wikipedia")),
                FETCH_TIMEOUT_MS);
        if (res.isEmpty()) {
            return RedditResult.failed();
        }
        JsonNode root = res.get();
        JsonNode items = root.isArray() ? root : root.path("results");
        if (!items.isArray()) {
            return new RedditResult(true, 0, 0, List.of());
        }
        int posts = items.size();
        int intent = 0;
        List<Snippet> snippets = new ArrayList<>();
        for (JsonNode it : items) {
            String title = it.path("title").asText("").trim();
            String url = it.path("url").asText("").trim();
            String src = it.path("source").asText("Trend-Pulse");
            String hit = detectIntent(title);
            if (!hit.isBlank()) intent++;
            if (snippets.size() < 2 && !title.isBlank() && url.startsWith("http")) {
                snippets.add(new Snippet(src, title, url, "trend-pulse", hit));
            }
        }
        return new RedditResult(true, posts, intent, snippets);
    }

    static String classifyLifecycle(
            String status, int discussions, int hnPoints, int intentHits, long npmDownloads, int wikiMatches
    ) {
        if ("estimated".equals(status)) return "estimated";
        if (intentHits >= 1 || hnPoints >= 80 || discussions >= 8 || npmDownloads >= 10_000) return "rising";
        if (discussions >= 2 || wikiMatches >= 2 || npmDownloads >= 500) return "steady";
        return "early";
    }

    private HnResult fetchHn(String query) {
        try {
            String encoded = URLEncoder.encode(query, StandardCharsets.UTF_8);
            String url = "https://hn.algolia.com/api/v1/search?query=" + encoded + "&tags=story&hitsPerPage=6";
            String raw = http.get(url, USER_AGENT, FETCH_TIMEOUT_MS);
            if (raw == null || raw.isBlank()) {
                return HnResult.failed();
            }
            JsonNode root = mapper.readTree(raw);
            JsonNode hits = root.path("hits");
            if (!hits.isArray()) {
                return HnResult.failed();
            }
            int totalHits = root.path("nbHits").asInt(hits.size());
            int points = 0;
            List<Snippet> snippets = new ArrayList<>();
            for (JsonNode hit : hits) {
                int p = hit.path("points").asInt(0);
                int comments = hit.path("num_comments").asInt(0);
                points += p;
                if (snippets.size() < 2) {
                    String title = hit.path("title").asText("").trim();
                    String id = hit.path("objectID").asText("").trim();
                    if (!title.isBlank() && !id.isBlank()) {
                        snippets.add(new Snippet(
                                "HN",
                                title,
                                "https://news.ycombinator.com/item?id=" + id,
                                p + " pts · " + comments + " comments",
                                detectIntent(title)));
                    }
                }
            }
            return new HnResult(true, Math.min(totalHits, 500), points, snippets);
        } catch (Exception ex) {
            return HnResult.failed();
        }
    }

    private RedditResult fetchReddit(String query) {
        try {
            String encoded = URLEncoder.encode(query, StandardCharsets.UTF_8);
            String url = "https://www.reddit.com/search.json?q=" + encoded + "&sort=relevance&t=year&limit=8";
            String raw = http.get(url, USER_AGENT, FETCH_TIMEOUT_MS);
            if (raw == null || raw.isBlank()) {
                return RedditResult.failed();
            }
            JsonNode children = mapper.readTree(raw).path("data").path("children");
            if (!children.isArray()) {
                return RedditResult.failed();
            }
            int posts = 0;
            int intentHits = 0;
            List<Snippet> snippets = new ArrayList<>();
            for (JsonNode child : children) {
                JsonNode data = child.path("data");
                String title = data.path("title").asText("").trim();
                String body = data.path("selftext").asText("").trim();
                String permalink = data.path("permalink").asText("").trim();
                String sub = data.path("subreddit_name_prefixed").asText("").trim();
                int score = data.path("score").asInt(0);
                int comments = data.path("num_comments").asInt(0);
                if (title.isBlank()) {
                    continue;
                }
                posts++;
                String intent = detectIntent(title + " " + body);
                if (!intent.isBlank()) {
                    intentHits++;
                }
                if (snippets.size() < 2 && !permalink.isBlank()) {
                    snippets.add(new Snippet(
                            sub.isBlank() ? "Reddit" : sub,
                            title,
                            "https://www.reddit.com" + permalink,
                            score + " up · " + comments + " comments",
                            intent));
                }
            }
            return new RedditResult(true, posts, intentHits, snippets);
        } catch (Exception ex) {
            return RedditResult.failed();
        }
    }

    private long fetchNpm(String query, String industry) {
        if (!"AI".equalsIgnoreCase(industry) && !"IT".equalsIgnoreCase(industry) && !"GitHub".equalsIgnoreCase(industry)) {
            return 0L;
        }
        try {
            String candidate = firstPackageToken(query);
            if (candidate.isBlank()) {
                return 0L;
            }
            String url = "https://api.npmjs.org/downloads/point/last-month/"
                    + URLEncoder.encode(candidate, StandardCharsets.UTF_8);
            String raw = http.get(url, USER_AGENT, 1_500);
            if (raw == null || raw.isBlank()) {
                return 0L;
            }
            return mapper.readTree(raw).path("downloads").asLong(0L);
        } catch (Exception ex) {
            return 0L;
        }
    }

    static int computeDemandScore(
            int hnThreads,
            int hnPoints,
            int redditPosts,
            int intentHits,
            long npmDownloads,
            int sourcesOk
    ) {
        if (sourcesOk <= 0) {
            return 0;
        }
        int totalSignals = hnThreads + redditPosts;
        if (intentHits >= 2 || (totalSignals >= 12 && hnPoints >= 150) || npmDownloads >= 50_000) {
            return 5;
        }
        if (intentHits >= 1 || totalSignals >= 6 || hnPoints >= 50 || npmDownloads >= 5_000) {
            return 4;
        }
        if (totalSignals >= 2 || hnPoints >= 10) {
            return 3;
        }
        return 2;
    }

    static String buildQuery(String headline, List<String> entities) {
        List<String> terms = new ArrayList<>();
        if (entities != null) {
            for (String entity : entities) {
                if (entity == null || entity.isBlank()) {
                    continue;
                }
                String clean = entity.trim().replaceAll("[^\\p{L}\\p{N}\\s-]", "").trim();
                if (clean.length() >= 2 && !terms.contains(clean)) {
                    terms.add(clean);
                }
                if (terms.size() >= 2) {
                    break;
                }
            }
        }
        if (headline != null && !headline.isBlank()) {
            for (String token : headline.toLowerCase(Locale.ROOT).split("[^a-z0-9]+")) {
                if (token.length() < 3 || STOP.contains(token)) {
                    continue;
                }
                boolean dup = false;
                for (String existing : terms) {
                    if (existing.toLowerCase(Locale.ROOT).contains(token)) {
                        dup = true;
                        break;
                    }
                }
                if (!dup) {
                    terms.add(token);
                }
                if (terms.size() >= 4) {
                    break;
                }
            }
        }
        return String.join(" ", terms).trim();
    }

    static String detectIntent(String text) {
        if (text == null || text.isBlank()) {
            return "";
        }
        var m = BUYING_INTENT.matcher(text);
        return m.find() ? m.group(1).toLowerCase(Locale.ROOT) : "";
    }

    private static String firstPackageToken(String query) {
        for (String token : query.toLowerCase(Locale.ROOT).split("\\s+")) {
            String clean = token.replaceAll("[^a-z0-9-]", "");
            if (clean.length() >= 3 && !STOP.contains(clean)) {
                return clean;
            }
        }
        return "";
    }

    private static <T> T safeJoin(CompletableFuture<T> job, T fallback) {
        try {
            T val = job.get(TOTAL_BUDGET_MS, TimeUnit.MILLISECONDS);
            return val == null ? fallback : val;
        } catch (Exception ex) {
            return fallback;
        }
    }

    public record Snippet(String source, String title, String url, String metric, String intent) {
        public Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("source", source);
            m.put("title", title);
            m.put("url", url);
            m.put("metric", metric);
            if (intent != null && !intent.isBlank()) {
                m.put("intent", intent);
            }
            return m;
        }
    }

    public record DemandPulse(
            String query,
            String status,
            int hnThreads,
            int hnPoints,
            int redditPosts,
            int buyingIntentCount,
            long npmMonthlyDownloads,
            int demandScore,
            List<Snippet> snippets,
            int stackOverflowQuestions,
            int wikipediaMatches,
            String lifecycle
    ) {
        public DemandPulse(
                String query,
                String status,
                int hnThreads,
                int hnPoints,
                int redditPosts,
                int buyingIntentCount,
                long npmMonthlyDownloads,
                int demandScore,
                List<Snippet> snippets
        ) {
            this(query, status, hnThreads, hnPoints, redditPosts, buyingIntentCount,
                    npmMonthlyDownloads, demandScore, snippets, 0, 0,
                    "estimated".equals(status) ? "estimated" : (demandScore >= 4 ? "rising" : "steady"));
        }

        public static DemandPulse estimated(String query) {
            return new DemandPulse(query == null ? "" : query, "estimated", 0, 0, 0, 0, 0L, 0, List.of(), 0, 0, "estimated");
        }

        public boolean hasLiveSignals() {
            return !"estimated".equals(status) && demandScore > 0;
        }

        public String summaryReason() {
            if (!hasLiveSignals()) {
                return "Live demand lookup unavailable; demand is estimated from market relevance.";
            }
            List<String> parts = new ArrayList<>();
            if (hnThreads > 0) {
                parts.add(hnThreads + " HN threads");
            }
            if (stackOverflowQuestions > 0) {
                parts.add(stackOverflowQuestions + " Stack Overflow threads");
            }
            if (redditPosts > 0) {
                parts.add(redditPosts + " Trend-Pulse hits");
            }
            if (npmMonthlyDownloads > 0) {
                parts.add(npmMonthlyDownloads + " monthly npm downloads");
            }
            if (wikipediaMatches > 0) {
                parts.add(wikipediaMatches + " Wikipedia topic matches");
            }
            if (parts.isEmpty()) {
                return "Checked commercial-clean public feeds with low chatter so far (early window).";
            }
            return "Live evidence (" + (lifecycle == null ? "steady" : lifecycle) + "): " + String.join(", ", parts) + ".";
        }

        public Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("query", query);
            m.put("status", status);
            m.put("lifecycle", lifecycle == null || lifecycle.isBlank() ? "estimated" : lifecycle);
            m.put("hnThreads", hnThreads);
            m.put("hnPoints", hnPoints);
            m.put("stackOverflowQuestions", stackOverflowQuestions);
            m.put("wikipediaMatches", wikipediaMatches);
            m.put("redditPosts", redditPosts);
            m.put("buyingIntentCount", buyingIntentCount);
            m.put("npmMonthlyDownloads", npmMonthlyDownloads);
            m.put("demandScore", demandScore);
            m.put("summary", summaryReason());
            List<Map<String, Object>> rows = new ArrayList<>();
            for (Snippet s : snippets == null ? List.<Snippet>of() : snippets) {
                rows.add(s.toMap());
            }
            m.put("snippets", rows);
            return m;
        }
    }

    private record SoResult(boolean ok, int questions, int intentHits, List<Snippet> snippets) {
        static SoResult failed() {
            return new SoResult(false, 0, 0, List.of());
        }
    }

    private record HnResult(boolean ok, int threads, int points, List<Snippet> snippets) {
        static HnResult failed() {
            return new HnResult(false, 0, 0, List.of());
        }
    }

    private record RedditResult(boolean ok, int posts, int intentHits, List<Snippet> snippets) {
        static RedditResult failed() {
            return new RedditResult(false, 0, 0, List.of());
        }
    }

    private record CachedPulse(DemandPulse pulse, Instant expires) {
    }
}

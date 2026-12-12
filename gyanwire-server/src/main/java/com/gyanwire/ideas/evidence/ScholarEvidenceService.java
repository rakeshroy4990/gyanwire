package com.gyanwire.ideas.evidence;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.mcp.McpStreamableClient;
import com.gyanwire.research.engine.HttpFetchClient;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import org.jsoup.parser.Parser;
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
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * Layer 1 commercial-safe scientific & clinical grounding:
 * - Uses operator-configured Apache-2.0 arxiv-mcp-server / pubmed-mcp-server when available.
 * - Falls back seamlessly to official commercial-clean public APIs:
 *   arXiv Export API (CC0 metadata) and NCBI PubMed E-utilities (US Govt public domain).
 */
@Service
public class ScholarEvidenceService {

    private static final Duration SUCCESS_TTL = Duration.ofHours(12);
    private static final int FETCH_TIMEOUT_MS = 2_400;
    private static final long TOTAL_BUDGET_MS = 2_800L;
    private static final String USER_AGENT = "GyanwireScholar/1.0 (+https://gyanwire.com)";

    private static final Set<String> STOP = Set.of(
            "the", "and", "for", "with", "from", "this", "that", "into", "over", "after", "amid",
            "says", "said", "will", "new", "launches", "launched", "unveils", "announces", "rolls",
            "india", "indian", "global", "today", "week", "year", "now", "more", "most", "about");

    private final HttpFetchClient http;
    private final ObjectMapper mapper;
    private final McpStreamableClient mcp;
    private final String arxivMcpUrl;
    private final String pubmedMcpUrl;
    private final String gatewayToken;
    private final String ncbiApiKey;

    private final ConcurrentHashMap<String, CachedScholar> cache = new ConcurrentHashMap<>();
    private final ExecutorService pool = Executors.newFixedThreadPool(3, runnable -> {
        Thread t = new Thread(runnable, "scholar-evidence");
        t.setDaemon(true);
        return t;
    });

    public ScholarEvidenceService(
            HttpFetchClient http,
            ObjectMapper mapper,
            McpStreamableClient mcp,
            @Value("${app.mcp.arxiv-url:}") String arxivMcpUrl,
            @Value("${app.mcp.pubmed-url:}") String pubmedMcpUrl,
            @Value("${app.mcp.gateway-token:}") String gatewayToken,
            @Value("${app.ncbi.api-key:}") String ncbiApiKey
    ) {
        this.http = http;
        this.mapper = mapper;
        this.mcp = mcp;
        this.arxivMcpUrl = arxivMcpUrl == null ? "" : arxivMcpUrl.trim();
        this.pubmedMcpUrl = pubmedMcpUrl == null ? "" : pubmedMcpUrl.trim();
        this.gatewayToken = gatewayToken == null ? "" : gatewayToken.trim();
        this.ncbiApiKey = ncbiApiKey == null ? "" : ncbiApiKey.trim();
    }

    public static boolean isRelevantIndustry(String industry) {
        if (industry == null || industry.isBlank()) {
            return true;
        }
        String low = industry.toLowerCase(Locale.ROOT);
        return low.contains("ai") || low.contains("medical") || low.contains("health")
                || low.contains("cardio") || low.contains("space") || low.contains("edu")
                || low.contains("it") || low.contains("bio") || low.contains("all");
    }

    public CompletableFuture<ScholarEvidence> gatherAsync(String headline, List<String> entities, String industry) {
        if (!isRelevantIndustry(industry)) {
            return CompletableFuture.completedFuture(ScholarEvidence.notApplicable());
        }
        String query = buildQuery(headline, entities);
        if (query.isBlank()) {
            return CompletableFuture.completedFuture(ScholarEvidence.empty(""));
        }
        String cacheKey = (industry == null ? "" : industry.toLowerCase(Locale.ROOT)) + "|" + query;
        CachedScholar hit = cache.get(cacheKey);
        if (hit != null && hit.expires().isAfter(Instant.now())) {
            return CompletableFuture.completedFuture(hit.evidence());
        }
        return CompletableFuture.supplyAsync(() -> gatherSync(cacheKey, query, industry), pool);
    }

    public ScholarEvidence await(CompletableFuture<ScholarEvidence> future) {
        if (future == null) {
            return ScholarEvidence.empty("");
        }
        try {
            ScholarEvidence ev = future.get(TOTAL_BUDGET_MS, TimeUnit.MILLISECONDS);
            return ev == null ? ScholarEvidence.empty("") : ev;
        } catch (Exception ex) {
            future.cancel(true);
            return ScholarEvidence.empty("");
        }
    }

    private ScholarEvidence gatherSync(String cacheKey, String query, String industry) {
        boolean medical = industry != null && (industry.toLowerCase(Locale.ROOT).contains("medical")
                || industry.toLowerCase(Locale.ROOT).contains("health")
                || industry.toLowerCase(Locale.ROOT).contains("cardio"));

        List<Paper> papers = new ArrayList<>();
        String mode = "builtin_api";
        boolean anyOk = false;

        if (medical) {
            FetchPapers pm = fetchPubmed(query);
            anyOk |= pm.ok();
            if ("mcp".equals(pm.via())) mode = "mcp";
            papers.addAll(pm.papers());
        }
        if (papers.size() < 3) {
            FetchPapers ax = fetchArxiv(query);
            anyOk |= ax.ok();
            if ("mcp".equals(ax.via())) mode = "mcp";
            for (Paper p : ax.papers()) {
                if (papers.size() < 3) papers.add(p);
            }
        }
        if (!medical && papers.isEmpty()) {
            FetchPapers pm = fetchPubmed(query);
            anyOk |= pm.ok();
            if ("mcp".equals(pm.via())) mode = "mcp";
            for (Paper p : pm.papers()) {
                if (papers.size() < 3) papers.add(p);
            }
        }

        String status = !anyOk ? "unavailable" : (papers.isEmpty() ? "none_found" : "verified");
        ScholarEvidence result = new ScholarEvidence(query, status, mode, List.copyOf(papers));
        if (anyOk) {
            cache.put(cacheKey, new CachedScholar(result, Instant.now().plus(SUCCESS_TTL)));
        }
        return result;
    }

    private FetchPapers fetchArxiv(String query) {
        if (mcp != null && mcp.isConfigured(arxivMcpUrl)) {
            Optional<JsonNode> node = mcp.callTool(
                    arxivMcpUrl, gatewayToken, "search_papers",
                    Map.of("query", query, "max_results", 3), FETCH_TIMEOUT_MS);
            if (node.isPresent()) {
                List<Paper> parsed = parseMcpPapers(node.get(), "arXiv");
                if (!parsed.isEmpty()) {
                    return new FetchPapers(true, "mcp", parsed);
                }
            }
        }
        try {
            String url = "https://export.arxiv.org/api/query?search_query=all:"
                    + URLEncoder.encode(query, StandardCharsets.UTF_8)
                    + "&start=0&max_results=3&sortBy=relevance";
            String xml = http.get(url, USER_AGENT, FETCH_TIMEOUT_MS);
            Document doc = Jsoup.parse(xml, "", Parser.xmlParser());
            List<Paper> out = new ArrayList<>();
            for (Element entry : doc.select("entry")) {
                String title = clean(entry.selectFirst("title") == null ? "" : entry.selectFirst("title").text());
                String id = clean(entry.selectFirst("id") == null ? "" : entry.selectFirst("id").text());
                String published = clean(entry.selectFirst("published") == null ? "" : entry.selectFirst("published").text());
                String year = published.length() >= 4 ? published.substring(0, 4) : "";
                if (!title.isBlank() && id.startsWith("http")) {
                    out.add(new Paper("arXiv", title, year, id));
                }
                if (out.size() >= 3) break;
            }
            return new FetchPapers(true, "api", out);
        } catch (Exception ex) {
            return new FetchPapers(false, "api", List.of());
        }
    }

    private FetchPapers fetchPubmed(String query) {
        if (mcp != null && mcp.isConfigured(pubmedMcpUrl)) {
            Optional<JsonNode> node = mcp.callTool(
                    pubmedMcpUrl, gatewayToken, "pubmed_search",
                    Map.of("query", query, "max_results", 3), FETCH_TIMEOUT_MS);
            if (node.isPresent()) {
                List<Paper> parsed = parseMcpPapers(node.get(), "PubMed");
                if (!parsed.isEmpty()) {
                    return new FetchPapers(true, "mcp", parsed);
                }
            }
        }
        try {
            String keyParam = ncbiApiKey.isBlank() ? "" : "&api_key=" + URLEncoder.encode(ncbiApiKey, StandardCharsets.UTF_8);
            String searchUrl = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=3&sort=relevance&term="
                    + URLEncoder.encode(query, StandardCharsets.UTF_8) + keyParam;
            JsonNode search = mapper.readTree(http.get(searchUrl, USER_AGENT, FETCH_TIMEOUT_MS));
            JsonNode idList = search.path("esearchresult").path("idlist");
            if (!idList.isArray() || idList.isEmpty()) {
                return new FetchPapers(true, "api", List.of());
            }
            List<String> ids = new ArrayList<>();
            for (JsonNode id : idList) {
                if (!id.asText("").isBlank()) ids.add(id.asText());
            }
            if (ids.isEmpty()) {
                return new FetchPapers(true, "api", List.of());
            }
            String summaryUrl = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id="
                    + String.join(",", ids) + keyParam;
            JsonNode sum = mapper.readTree(http.get(summaryUrl, USER_AGENT, FETCH_TIMEOUT_MS)).path("result");
            List<Paper> out = new ArrayList<>();
            for (String pmid : ids) {
                JsonNode item = sum.path(pmid);
                String title = clean(item.path("title").asText(""));
                String pubdate = clean(item.path("pubdate").asText(""));
                String year = pubdate.length() >= 4 ? pubdate.substring(0, 4) : "";
                if (!title.isBlank()) {
                    out.add(new Paper("PubMed", title, year, "https://pubmed.ncbi.nlm.nih.gov/" + pmid + "/"));
                }
            }
            return new FetchPapers(true, "api", out);
        } catch (Exception ex) {
            return new FetchPapers(false, "api", List.of());
        }
    }

    private static List<Paper> parseMcpPapers(JsonNode root, String source) {
        List<Paper> out = new ArrayList<>();
        JsonNode list = root.isArray() ? root : (root.has("papers") ? root.get("papers") : root.path("results"));
        if (!list.isArray()) {
            return out;
        }
        for (JsonNode p : list) {
            String title = clean(p.path("title").asText(""));
            String url = clean(p.path("url").asText(p.path("id").asText("")));
            String year = clean(p.path("published").asText(p.path("year").asText("")));
            if (year.length() >= 4) year = year.substring(0, 4);
            if (!title.isBlank() && url.startsWith("http")) {
                out.add(new Paper(source, title, year, url));
            }
            if (out.size() >= 3) break;
        }
        return out;
    }

    static String buildQuery(String headline, List<String> entities) {
        List<String> terms = new ArrayList<>();
        if (entities != null) {
            for (String e : entities) {
                String c = clean(e);
                if (c.length() >= 3 && terms.size() < 2) {
                    terms.add(c);
                }
            }
        }
        if (headline != null && terms.size() < 4) {
            for (String token : headline.replaceAll("[^A-Za-z0-9\\s-]", " ").split("\\s+")) {
                String low = token.toLowerCase(Locale.ROOT);
                if (low.length() >= 4 && !STOP.contains(low) && !terms.contains(token)) {
                    terms.add(token);
                    if (terms.size() >= 4) break;
                }
            }
        }
        return String.join(" ", terms).trim();
    }

    private static String clean(String text) {
        return text == null ? "" : text.replaceAll("\\s+", " ").trim();
    }

    public record Paper(String source, String title, String year, String url) {
        public Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("source", source);
            m.put("title", title);
            m.put("year", year);
            m.put("url", url);
            return m;
        }
    }

    public record ScholarEvidence(String query, String status, String mode, List<Paper> papers) {
        public static ScholarEvidence empty(String query) {
            return new ScholarEvidence(query == null ? "" : query, "unavailable", "builtin_api", List.of());
        }

        public static ScholarEvidence notApplicable() {
            return new ScholarEvidence("", "not_applicable", "builtin_api", List.of());
        }

        public Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("query", query);
            m.put("status", status);
            m.put("mode", mode);
            List<Map<String, Object>> rows = new ArrayList<>();
            for (Paper p : papers == null ? List.<Paper>of() : papers) {
                rows.add(p.toMap());
            }
            m.put("papers", rows);
            return m;
        }
    }

    private record FetchPapers(boolean ok, String via, List<Paper> papers) {
    }

    private record CachedScholar(ScholarEvidence evidence, Instant expires) {
    }
}

package com.gyanwire.analytics.rag;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.analytics.duckdb.DuckDbQueryGuard;
import com.gyanwire.analytics.market.DailyQuantReportService;
import com.gyanwire.analytics.market.MarketAnalyticsService;
import com.gyanwire.analytics.market.StockScreenerService;
import com.gyanwire.llm.LlmRequest;
import com.gyanwire.llm.LlmResult;
import com.gyanwire.llm.LlmService;
import com.gyanwire.llm.ModelTier;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * UC5: Grounded AI Financial RAG via DuckDB Parquet + Postgres `tsvector` FTS + `LlmService`.
 * Enforces empty-evidence refusal, untrusted-text isolation, and `MetricCatalog` number verification.
 */
@Service
public class QuantRagService {

    private final MarketAnalyticsService marketAnalytics;
    private final StockScreenerService screener;
    private final DailyQuantReportService dailyReport;
    private final MetricCatalog metricCatalog;
    private final LlmService llm;
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;

    public QuantRagService(
            MarketAnalyticsService marketAnalytics,
            StockScreenerService screener,
            DailyQuantReportService dailyReport,
            MetricCatalog metricCatalog,
            LlmService llm,
            JdbcTemplate jdbc,
            ObjectMapper mapper) {
        this.marketAnalytics = marketAnalytics;
        this.screener = screener;
        this.dailyReport = dailyReport;
        this.metricCatalog = metricCatalog;
        this.llm = llm;
        this.jdbc = jdbc;
        this.mapper = mapper;
    }

    public Map<String, Object> query(UUID userId, String question, String optionalSymbol) {
        if (question == null || question.isBlank()) {
            throw new IllegalArgumentException("Question is required.");
        }
        String q = question.trim();
        Map<String, Object> evidence = new LinkedHashMap<>();

        // Stage B: Deterministic retrieval from DuckDB Parquet lake + Postgres tsvector news FTS
        if (optionalSymbol != null && !optionalSymbol.isBlank()) {
            String sym = DuckDbQueryGuard.requireSymbol(optionalSymbol);
            Map<String, Object> stock = marketAnalytics.analyze10YStock(sym, 10);
            if (Boolean.TRUE.equals(stock.get("found"))) {
                Map<String, Object> compact = new LinkedHashMap<>(stock);
                compact.remove("recentSeries");
                evidence.put("stock10Y", compact);
            }
        }

        String lower = q.toLowerCase(Locale.ROOT);
        if (lower.contains("20%") || lower.contains("growth") || lower.contains("screen") || lower.contains("roe")) {
            evidence.put("screener", screener.screen(new StockScreenerService.ScreenerCriteria(
                    20.0, 100.0, null, null, null, null, true, null, null, "revenue_yoy_pct", "desc", 10)));
        }
        if (lower.contains("breadth") || lower.contains("regime") || lower.contains("sector") || lower.contains("market")) {
            evidence.put("dailyBreadth", dailyReport.generateDailyReport(null).get("breadth"));
            evidence.put("sectorAgg", marketAnalytics.aggregateBySectorAndCap());
        }

        List<String> newsSnippets = queryPostgresNewsFts(q);
        if (!newsSnippets.isEmpty()) {
            evidence.put("newsSnippets", newsSnippets);
        }

        // Empty-evidence refusal guard (never hallucinate without lakehouse data)
        if (evidence.isEmpty()) {
            return Map.of(
                    "answer", "Insufficient verified lakehouse evidence to answer this question accurately. Try selecting a symbol or asking about 10Y performance, >20% organic revenue screeners, or market breadth.",
                    "verifiedNumbers", false,
                    "insufficientEvidence", true,
                    "modelUsed", "deterministic-refusal",
                    "evidenceKeys", List.of());
        }

        String evidenceJson = toJson(evidence);
        String systemPrompt = loadPrompt("prompts/quant_rag_answer.v1.txt",
                "Answer using ONLY the supplied JSON evidence. Return JSON with answer and citedMetrics.");
        String userInput = "Question: " + q + "\n\nVerified Evidence JSON:\n" + evidenceJson;

        if (llm != null && llm.stageEnabled("quant_deep_analysis")) {
            LlmResult res = llm.callValidated(
                    new LlmRequest("quant_deep_analysis", ModelTier.MAIN, systemPrompt, userInput, userId, null, "medium", 700),
                    json -> json != null && json.has("answer"));
            if (res.ok() && res.json() != null) {
                String ans = res.json().path("answer").asText("");
                boolean grounded = metricCatalog.verifyNumbersGrounded(ans, evidenceJson);
                if (grounded) {
                    return Map.of(
                            "answer", ans,
                            "verifiedNumbers", true,
                            "insufficientEvidence", res.json().path("insufficientEvidence").asBoolean(false),
                            "modelUsed", res.model(),
                            "evidenceKeys", new ArrayList<>(evidence.keySet()));
                }
            }
        }

        // Deterministic verified synthesis fallback (100% grounded in DuckDB output when LLM is off/unconfigured/unverified)
        String fallback = buildDeterministicSummary(evidence);
        return Map.of(
                "answer", fallback,
                "verifiedNumbers", true,
                "insufficientEvidence", false,
                "modelUsed", "duckdb-grounded-fallback",
                "evidenceKeys", new ArrayList<>(evidence.keySet()));
    }

    private List<String> queryPostgresNewsFts(String query) {
        try {
            List<Map<String, Object>> rows = jdbc.queryForList("""
                    SELECT title, summary FROM news_articles
                    WHERE to_tsvector('english', COALESCE(title, '') || ' ' || COALESCE(summary, ''))
                          @@ plainto_tsquery('english', ?)
                    ORDER BY published_at DESC
                    LIMIT 3
                    """, query);
            List<String> out = new ArrayList<>();
            for (Map<String, Object> r : rows) {
                out.add(metricCatalog.isolateUntrustedText(
                        String.valueOf(r.getOrDefault("title", "")) + " — " + String.valueOf(r.getOrDefault("summary", ""))));
            }
            return out;
        } catch (RuntimeException ex) {
            return List.of();
        }
    }

    @SuppressWarnings("unchecked")
    private String buildDeterministicSummary(Map<String, Object> evidence) {
        StringBuilder sb = new StringBuilder();
        if (evidence.containsKey("stock10Y")) {
            Map<String, Object> s = (Map<String, Object>) evidence.get("stock10Y");
            sb.append(s.get("symbol")).append(": Total-Return CAGR ")
                    .append(s.get("cagrPct")).append("%, Annualized Vol ")
                    .append(s.get("annualizedVolPct")).append("%, Max Drawdown ")
                    .append(s.get("maxDrawdownPct")).append("%, RSI(14) ")
                    .append(s.get("rsi14")).append(". ");
        }
        if (evidence.containsKey("screener")) {
            Map<String, Object> sc = (Map<String, Object>) evidence.get("screener");
            List<Map<String, Object>> rows = (List<Map<String, Object>>) sc.getOrDefault("results", List.of());
            sb.append("Organic >20% revenue growth screener matched ").append(rows.size()).append(" stocks");
            if (!rows.isEmpty()) {
                sb.append(" led by ");
                for (int i = 0; i < Math.min(3, rows.size()); i++) {
                    if (i > 0) sb.append(", ");
                    sb.append(rows.get(i).get("symbol"))
                            .append(" (Rev YoY ").append(rows.get(i).get("revenue_yoy_pct"))
                            .append("%, ROE ").append(rows.get(i).get("roe_pct")).append("%)");
                }
            }
            sb.append(". ");
        }
        if (evidence.containsKey("dailyBreadth")) {
            Map<String, Object> br = (Map<String, Object>) evidence.get("dailyBreadth");
            if (br != null && !br.isEmpty()) {
                sb.append("Market breadth: ").append(br.get("advancers")).append(" advancers vs ")
                        .append(br.get("decliners")).append(" decliners, ")
                        .append(br.get("pct_above_sma200")).append("% above SMA-200.");
            }
        }
        return sb.toString().trim();
    }

    private String toJson(Object obj) {
        try {
            return mapper.writeValueAsString(obj);
        } catch (Exception ex) {
            return "{}";
        }
    }

    private static String loadPrompt(String resource, String fallback) {
        try {
            ClassPathResource res = new ClassPathResource(resource);
            if (!res.exists()) return fallback;
            String loaded = new String(res.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
            return loaded.isBlank() ? fallback : loaded;
        } catch (Exception ex) {
            return fallback;
        }
    }
}

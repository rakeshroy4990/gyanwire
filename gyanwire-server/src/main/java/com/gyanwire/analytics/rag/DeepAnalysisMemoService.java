package com.gyanwire.analytics.rag;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import com.gyanwire.analytics.duckdb.DuckDbQueryGuard;
import com.gyanwire.analytics.market.MarketAnalyticsService;
import com.gyanwire.analytics.mcp.McpLakeIngestionService;
import com.gyanwire.analytics.quant.MultiFactorScoringService;
import com.gyanwire.llm.LlmRequest;
import com.gyanwire.llm.LlmResult;
import com.gyanwire.llm.LlmService;
import com.gyanwire.llm.ModelCatalog;
import com.gyanwire.llm.ModelTier;
import com.gyanwire.usage.UsageService;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * High-End AI Deep Analysis Memo synthesizer wired strictly through `com.gyanwire.llm.LlmService`.
 *
 * Model routing (per `.cursor/rules/gyanwire.mdc` & frozen Plan v3):
 * - Pro / Team (`UsageService.allowsHighModel(userId)`) + `LLM_STAGE_QUANT_DEEP_ANALYSIS=true`:
 *   calls `ModelTier.MAIN` (`gpt-6.1-sol`) with `effortOverride = "high"`.
 * - Free / Student or degraded spend cap: calls `ModelTier.LIGHT` (`gpt-6-luna`).
 * - Flag off or unconfigured LLM key: produces a deterministic, 100% DuckDB-grounded memo.
 * - Never sends user holdings to an external LLM unless BOTH DPDP consent AND `QUANT_LLM_HOLDINGS_DPA_READY=true`.
 */
@Service
public class DeepAnalysisMemoService {

    private final MarketAnalyticsService marketAnalytics;
    private final MultiFactorScoringService scoringService;
    private final McpLakeIngestionService mcpLake;
    private final MetricCatalog metricCatalog;
    private final LlmService llm;
    private final ObjectProvider<UsageService> usageProvider;
    private final AnalyticsProperties props;
    private final ObjectMapper mapper;

    public DeepAnalysisMemoService(
            MarketAnalyticsService marketAnalytics,
            MultiFactorScoringService scoringService,
            McpLakeIngestionService mcpLake,
            MetricCatalog metricCatalog,
            LlmService llm,
            ObjectProvider<UsageService> usageProvider,
            AnalyticsProperties props,
            ObjectMapper mapper) {
        this.marketAnalytics = marketAnalytics;
        this.scoringService = scoringService;
        this.mcpLake = mcpLake;
        this.metricCatalog = metricCatalog;
        this.llm = llm;
        this.usageProvider = usageProvider;
        this.props = props;
        this.mapper = mapper;
    }

    public Map<String, Object> synthesizeMemo(UUID userId, String rawSymbol, String focusQuestion) {
        return synthesizeMemo(userId, rawSymbol, focusQuestion, false);
    }

    public Map<String, Object> synthesizeVerifiedMemo(UUID userId, String rawSymbol, String focusQuestion) {
        return synthesizeMemo(userId, rawSymbol, focusQuestion, true);
    }

    private Map<String, Object> synthesizeMemo(UUID userId, String rawSymbol, String focusQuestion,
                                               boolean verifiedOnly) {
        String symbol = DuckDbQueryGuard.requireSymbol(rawSymbol);
        Map<String, Object> stock10Y = verifiedOnly ? marketAnalytics.analyzeVerifiedStock(symbol, 10)
                : marketAnalytics.analyze10YStock(symbol, 10);
        if (!Boolean.TRUE.equals(stock10Y.get("found"))) {
            return Map.of(
                    "symbol", symbol,
                    "executiveSummary", "We do not have 10-year price history for " + symbol + " yet.",
                    "risks", List.of("Price history is not available for this stock yet."),
                    "citationCount", 0,
                    "modelUsed", "deterministic-refusal",
                    "reasoningEffort", "none");
        }

        Map<String, Object> compact10Y = new LinkedHashMap<>(stock10Y);
        compact10Y.remove("recentSeries");

        Map<String, Object> scoreboard = verifiedOnly ? Map.of()
                : scoringService.computeScoreboard(LocalDate.now(), Set.of());
        @SuppressWarnings("unchecked")
        List<MultiFactorScoringService.StockScoreRow> rows =
                (List<MultiFactorScoringService.StockScoreRow>) scoreboard.getOrDefault("scores", List.of());
        MultiFactorScoringService.StockScoreRow matchedScore = rows.stream()
                .filter(r -> symbol.equals(r.symbol()))
                .findFirst()
                .orElse(null);

        Map<String, Object> evidence = new LinkedHashMap<>();
        evidence.put("symbol", symbol);
        evidence.put("metrics10Y", compact10Y);
        evidence.put("regime", scoreboard.get("regime"));
        if (matchedScore != null) {
            evidence.put("multiFactorScore", matchedScore);
        }

        // DPDP guard: include user holding context ONLY if both DPA is ready AND user granted consent
        boolean includeHoldingsContext = userId != null
                && props.isLlmHoldingsDpaReady()
                && mcpLake.hasAnalyticsConsent(userId);
        evidence.put("personalHoldingsIncluded", includeHoldingsContext);

        String evidenceJson = toJson(evidence);
        boolean highModelAllowed = isHighModelAllowed(userId);
        ModelTier requestedTier = highModelAllowed ? ModelTier.MAIN : ModelTier.LIGHT;
        String effort = highModelAllowed ? "high" : "low";

        if (llm != null && llm.stageEnabled("quant_deep_analysis")) {
            String system = loadPrompt("prompts/quant_deep_analysis.v1.txt",
                    "Produce a grounded Deep Analysis Memo JSON strictly from the evidence.");
            String input = "Focus: " + (focusQuestion == null || focusQuestion.isBlank() ? "Full institutional factor & risk synthesis." : focusQuestion)
                    + "\n\nVerified Evidence JSON:\n" + evidenceJson;

            LlmResult res = llm.callValidated(
                    new LlmRequest("quant_deep_analysis", requestedTier, system, input, userId, null, effort, 1200),
                    json -> json != null && json.has("executiveSummary"));
            if (res.ok() && res.json() != null) {
                JsonNode j = res.json();
                String exec = j.path("executiveSummary").asText("");
                if (metricCatalog.verifyNumbersGrounded(exec, evidenceJson)) {
                    List<String> risks = readStringList(j.path("risks"));
                    List<String> citations = readStringList(j.path("citations"));
                    return Map.of(
                            "symbol", symbol,
                            "executiveSummary", exec,
                            "factorBreakdown", readStringList(j.path("factorBreakdown")),
                            "regimeContext", j.path("regimeContext").asText(""),
                            "risks", risks,
                            "citations", citations,
                            "citationCount", citations.size(),
                            "modelUsed", res.model(),
                            "reasoningEffort", effort,
                            "verifiedNumbers", true);
                }
            }
        }

        // Deterministic grounded memo fallback (when LLM stage flag is off or API key not configured)
        List<String> citations = List.of(
                "Yearly growth=" + compact10Y.get("cagrPct") + "%",
                "Yearly price swing=±" + compact10Y.get("annualizedVolPct") + "%",
                "Worst past drop=" + compact10Y.get("maxDrawdownPct") + "%",
                "Buying heat=" + compact10Y.get("rsi14") + "/100");
        String stanceLabel = matchedScore == null ? "" : switch (String.valueOf(matchedScore.hysteresisState())) {
            case "ENTER" -> "Ready to consider buying in steps";
            case "HOLD" -> "Steady enough to keep holding";
            case "EXIT" -> "Review closely and consider trimming";
            default -> "Keep on your watchlist for now";
        };
        String exec = symbol + " has grown at an average of " + compact10Y.get("cagrPct") + "% per year over this window, "
                + "with typical yearly price swings of about ±" + compact10Y.get("annualizedVolPct")
                + "% and a worst peak-to-bottom drop of " + compact10Y.get("maxDrawdownPct") + "%. "
                + (matchedScore != null
                ? "Compared with other tracked Indian stocks, it ranks higher than " + matchedScore.compositeScore()
                + "% of the list (" + stanceLabel + ")."
                : "");

        return Map.of(
                "symbol", symbol,
                "executiveSummary", exec.trim(),
                "factorBreakdown", matchedScore != null ? List.of(
                        "Price trend strength: " + describeStrength(matchedScore.momentumZ()),
                        "Business quality: " + describeStrength(matchedScore.qualityZ()),
                        "Sales & profit growth: " + describeStrength(matchedScore.growthZ())) : List.of(),
                "regimeContext", describeRegime(scoreboard.get("regime")),
                "risks", List.of(
                        "In past market slumps, the stock fell as much as " + compact10Y.get("maxDrawdownPct") + "% from its peak before recovering.",
                        "When market fear rises sharply (fear index at or above 30, or a 10% quick market drop), slow down new purchases and keep positions smaller.",
                        "Educational research summary based on historical numbers — not personalized investment advice."),
                "citations", citations,
                "citationCount", citations.size(),
                "modelUsed", highModelAllowed ? ModelCatalog.MAIN_MODEL + " (verified data summary)" : "verified-data-summary",
                "reasoningEffort", effort,
                "verifiedNumbers", true);
    }

    private static String describeStrength(double z) {
        if (z >= 0.8) return "Very strong compared with peers";
        if (z >= 0.2) return "Above average";
        if (z >= -0.3) return "Around average";
        if (z >= -0.8) return "Below average";
        return "Weak compared with peers";
    }

    private static String describeRegime(Object regimeObj) {
        String raw = String.valueOf(regimeObj);
        if (raw.contains("BULL_RISK_ON")) return "Overall market mood is healthy and rising — normal step-by-step buying works well.";
        if (raw.contains("CRISIS")) return "Overall market mood is fearful after a sharp drop — protect cash and only add in small pieces.";
        if (raw.contains("BEAR_RISK_OFF")) return "Overall market mood is cautious and weak — keep new buys smaller and spread them out.";
        return "Overall market mood is mixed and selective — stick to strong companies and buy on mild dips.";
    }

    private boolean isHighModelAllowed(UUID userId) {
        if (userId == null) return false;
        UsageService u = usageProvider == null ? null : usageProvider.getIfAvailable();
        return u != null && u.allowsHighModel(userId);
    }

    private static List<String> readStringList(JsonNode node) {
        List<String> out = new ArrayList<>();
        if (node != null && node.isArray()) {
            for (JsonNode n : node) {
                if (n.isTextual()) out.add(n.asText());
            }
        }
        return out;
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

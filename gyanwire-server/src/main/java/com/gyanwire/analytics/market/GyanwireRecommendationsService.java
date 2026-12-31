package com.gyanwire.analytics.market;

import com.gyanwire.analytics.quant.MultiFactorScoringService;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

/**
 * Ranks locally priced companies by the Stock Plan Overall rating and returns
 * the top names scoring strictly above 70.
 */
@Service
public class GyanwireRecommendationsService {

    public static final int MIN_RATING_EXCLUSIVE = 70;
    public static final int LIMIT = 10;
    public static final int YEARS = 10;

    private final MarketAnalyticsService marketAnalytics;
    private final MultiFactorScoringService scoringService;

    public GyanwireRecommendationsService(
            MarketAnalyticsService marketAnalytics,
            MultiFactorScoringService scoringService) {
        this.marketAnalytics = marketAnalytics;
        this.scoringService = scoringService;
    }

    public Map<String, Object> recommend() {
        return recommend("balanced");
    }

    public Map<String, Object> recommend(String riskStyle) {
        return recommend(riskStyle, false, LIMIT, Set.of(), false);
    }

    public Map<String, Object> recommendVerified(String riskStyle) {
        return recommend(riskStyle, true, LIMIT, Set.of(), false);
    }

    /** Same verified rating gate, with portfolio exclusions applied before truncation. */
    public Map<String, Object> recommendVerified(String riskStyle, int limit, java.util.Collection<String> excluded) {
        return recommend(riskStyle, true, Math.max(1, Math.min(50, limit)),
                upperSymbols(excluded == null ? List.of() : new ArrayList<>(excluded)), true);
    }

    private Map<String, Object> recommend(String riskStyle, boolean verifiedOnly, int limit, Set<String> excluded, boolean includeRatingEvidence) {
        String taste = StockPlanRating.normalizeRiskStyle(riskStyle);
        Map<String, Map<String, Object>> scoreRows = verifiedOnly ? Map.of() : indexScoreboard();
        Set<String> priced = upperSymbols(verifiedOnly ? marketAnalytics.listVerifiedSymbols() : marketAnalytics.listLocallyPricedSymbols());
        Set<String> universe = new TreeSet<>(priced);
        if (!verifiedOnly) universe.addAll(upperSymbols(marketAnalytics.listFundamentalSymbols()));

        List<Map<String, Object>> rated = new ArrayList<>();
        for (String symbol : universe) {
            if (!priced.contains(symbol) || excluded.contains(symbol)) continue;
            try {
                Map<String, Object> stock = verifiedOnly
                        ? marketAnalytics.analyzeSavedStock(symbol, YEARS)
                        : marketAnalytics.analyze10YStock(symbol, YEARS);
                Integer rating = StockPlanRating.score(stock, scoreRows.get(symbol), taste);
                if (rating == null || rating <= MIN_RATING_EXCLUSIVE) continue;
                Map<String,Object> row = resultRow(symbol, stock, rating);
                if (includeRatingEvidence) {
                    Map<String,Object> evidence = new LinkedHashMap<>(stock);
                    evidence.put("marketSession", Map.of("asOf", java.time.Instant.now().toString()));
                    row.put("ratingEvidence", evidence);
                }
                rated.add(row);
            } catch (RuntimeException ignored) {
                // Skip a single name that cannot be analyzed; the rest of the list still returns.
            }
        }

        rated.sort(Comparator
                .comparing((Map<String, Object> row) -> (Integer) row.get("overallRating"))
                .reversed()
                .thenComparing(row -> String.valueOf(row.get("symbol"))));
        int eligibleCount = rated.size();
        if (rated.size() > limit) {
            rated = new ArrayList<>(rated.subList(0, limit));
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("minRatingExclusive", MIN_RATING_EXCLUSIVE);
        out.put("limit", limit);
        out.put("eligibleCount", eligibleCount);
        out.put("years", YEARS);
        out.put("riskStyle", taste);
        out.put("count", rated.size());
        out.put("results", rated);
        return out;
    }

    private Map<String, Map<String, Object>> indexScoreboard() {
        Map<String, Map<String, Object>> indexed = new LinkedHashMap<>();
        Map<String, Object> board = scoringService.computeScoreboard(LocalDate.now(), Set.of());
        Object scores = board == null ? null : board.get("scores");
        if (!(scores instanceof List<?> rows)) return indexed;
        for (Object row : rows) {
            Map<String, Object> mapped = scoreRowMap(row);
            if (mapped == null) continue;
            Object symbol = mapped.get("symbol");
            if (symbol == null) continue;
            indexed.put(String.valueOf(symbol).trim().toUpperCase(Locale.ROOT), mapped);
        }
        return indexed;
    }

    private static Map<String, Object> scoreRowMap(Object row) {
        if (row instanceof MultiFactorScoringService.StockScoreRow score) {
            Map<String, Object> mapped = new LinkedHashMap<>();
            mapped.put("symbol", score.symbol());
            mapped.put("compositeScore", score.compositeScore());
            mapped.put("qualityZ", score.qualityZ());
            mapped.put("growthZ", score.growthZ());
            return mapped;
        }
        if (row instanceof Map<?, ?> map) {
            Map<String, Object> mapped = new LinkedHashMap<>();
            map.forEach((k, v) -> mapped.put(String.valueOf(k), v));
            return mapped;
        }
        return null;
    }

    private static Map<String, Object> resultRow(String symbol, Map<String, Object> stock, int rating) {
        Map<String, Object> fundamentals = fundamentalsOf(stock);
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("symbol", symbol);
        row.put("companyName", firstText(
                fundamentals == null ? null : fundamentals.get("company_name"),
                stock == null ? null : stock.get("company_name"),
                symbol));
        row.put("sector", firstText(
                fundamentals == null ? null : fundamentals.get("sector"),
                stock == null ? null : stock.get("sector"),
                null));
        row.put("overallRating", rating);
        row.put("priceHistoryAsOf", stock.get("end_date"));
        return row;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> fundamentalsOf(Map<String, Object> stock) {
        if (stock == null) return null;
        Object raw = stock.get("fundamentals");
        return raw instanceof Map<?, ?> map ? (Map<String, Object>) map : null;
    }

    private static String firstText(Object... values) {
        for (Object value : values) {
            if (value == null) continue;
            String text = String.valueOf(value).trim();
            if (!text.isBlank() && !"null".equalsIgnoreCase(text)) return text;
        }
        return null;
    }

    private static Set<String> upperSymbols(List<String> symbols) {
        Set<String> out = new TreeSet<>();
        if (symbols == null) return out;
        for (String symbol : symbols) {
            if (symbol == null || symbol.isBlank()) continue;
            out.add(symbol.trim().toUpperCase(Locale.ROOT));
        }
        return out;
    }
}

package com.gyanwire.news;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Must-know impact: popularity (outlets covering the story), business-ready,
 * must-know signal strength, and freshness. Each part is 0-100; the total is
 * their weighted average.
 */
public final class ImpactScorer {

    public static final String BADGE_TRENDING = "trending";
    public static final String BADGE_MUST_KNOW = "must_know";
    public static final String BADGE_BUSINESS_READY = "business_ready";

    static final Set<String> STRONG_SIGNALS = Set.of(
            "funding", "regulation", "launch", "approval", "shortage", "pricing");

    public record Result(
            int total,
            int popularity,
            int business,
            int mustKnow,
            int freshness,
            int coverageCount,
            List<String> badges
    ) {
        public Map<String, Object> parts() {
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("popularity", popularity);
            out.put("business", business);
            out.put("mustKnow", mustKnow);
            out.put("freshness", freshness);
            return out;
        }

        public boolean has(String badge) {
            return badges.contains(badge);
        }
    }

    private ImpactScorer() {
    }

    public static Result score(NewsRow row, boolean worthIdea, NewsProperties.Rank rank, Instant now) {
        NewsProperties.Impact w = rank.getImpact();
        int coverage = coverageCount(row);
        int popularity = popularity(coverage, row.sourceWeight(), w.getFullCoverage());
        int business = clamp(row.opportunityScore() + (worthIdea ? w.getWorthIdeaBonus() : 0));
        int mustKnow = mustKnow(row.signalType(), row.specificity());
        int freshness = OpportunityScorer.recencyPoints(row.publishedAt(), now, rank.getFreshFullDays(), 14, 100);
        int weightSum = Math.max(1, w.getPopularity() + w.getBusiness() + w.getMustKnow() + w.getFreshness());
        double weighted = popularity * (double) w.getPopularity()
                + business * (double) w.getBusiness()
                + mustKnow * (double) w.getMustKnow()
                + freshness * (double) w.getFreshness();
        int total = clamp((int) Math.round(weighted / weightSum));
        List<String> badges = new ArrayList<>();
        if (coverage >= w.getTrendingSources()) {
            badges.add(BADGE_TRENDING);
        }
        if (isStrong(row.signalType()) && total >= w.getMustKnowMin()) {
            badges.add(BADGE_MUST_KNOW);
        }
        if (worthIdea && row.opportunityScore() >= w.getBusinessReadyMin()) {
            badges.add(BADGE_BUSINESS_READY);
        }
        return new Result(total, popularity, business, mustKnow, freshness, coverage, List.copyOf(badges));
    }

    /** This outlet plus every other distinct outlet that ran the same story. */
    static int coverageCount(NewsRow row) {
        Set<String> names = new HashSet<>();
        String own = row.sourceName() == null ? "" : row.sourceName().trim().toLowerCase(Locale.ROOT);
        if (row.alsoCoveredBy() != null) {
            for (String name : row.alsoCoveredBy()) {
                if (name == null || name.isBlank()) {
                    continue;
                }
                String key = name.trim().toLowerCase(Locale.ROOT);
                if (!key.equals(own)) {
                    names.add(key);
                }
            }
        }
        return 1 + names.size();
    }

    /** Log scale: one outlet is 0, {@code fullCoverage} or more outlets is 100. Source weight nudges it. */
    static int popularity(int coverage, double sourceWeight, int fullCoverage) {
        int full = Math.max(2, fullCoverage);
        double base = 100.0 * Math.min(1.0, Math.log(Math.max(1, coverage)) / Math.log(full));
        double weightNudge = (sourceWeight - 1.0) * 25.0;
        return clamp((int) Math.round(base + weightNudge));
    }

    static int mustKnow(String signal, int specificity) {
        double factor = switch (signal == null ? "other" : signal.toLowerCase(Locale.ROOT)) {
            case "funding", "regulation", "launch", "approval", "shortage", "pricing" -> 1.0;
            case "stars", "tool", "tech" -> 0.6;
            case "research" -> 0.35;
            case "opinion" -> 0.15;
            case "fyi" -> 0.0;
            default -> 0.3;
        };
        return clamp((int) Math.round(70 * factor + 30 * (clamp(specificity) / 100.0)));
    }

    static boolean isStrong(String signal) {
        return signal != null && STRONG_SIGNALS.contains(signal.toLowerCase(Locale.ROOT));
    }

    private static int clamp(int value) {
        return Math.max(0, Math.min(100, value));
    }
}

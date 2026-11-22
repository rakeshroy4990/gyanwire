package com.gyanwire.news;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

/** Sort and filters for news browse and the must-know page. */
public record BrowseOptions(String sort, Set<String> signals, int windowDays, boolean businessOnly, int minImpact) {

    public static final String SORT_TOP = "top";
    public static final String SORT_POPULAR = "popular";
    public static final String SORT_BUSINESS = "business";
    public static final String SORT_NEWEST = "newest";
    public static final List<String> SORTS = List.of(SORT_TOP, SORT_POPULAR, SORT_BUSINESS, SORT_NEWEST);
    public static final List<String> SIGNALS = List.of(
            "launch", "funding", "approval", "regulation", "pricing", "shortage",
            "research", "opinion", "other", "stars", "tool", "tech");
    public static final List<Integer> WINDOWS = List.of(1, 7, 30);

    public BrowseOptions {
        sort = sort == null ? SORT_TOP : sort;
        signals = signals == null ? Set.of() : Set.copyOf(new TreeSet<>(signals));
    }

    public static BrowseOptions defaults() {
        return new BrowseOptions(SORT_TOP, Set.of(), 7, false, 0);
    }

    public static BrowseOptions withWindow(int windowDays) {
        return new BrowseOptions(SORT_TOP, Set.of(), windowDays, false, 0);
    }

    /**
     * Parses request params. Throws {@link IllegalArgumentException} with a user-facing
     * message when a value is outside the allowed set.
     */
    public static BrowseOptions parse(
            String sort,
            List<String> signals,
            String window,
            Boolean businessOnly,
            Integer minImpact,
            int defaultWindowDays
    ) {
        String sortKey = sort == null || sort.isBlank() ? SORT_TOP : sort.trim().toLowerCase(Locale.ROOT);
        if (!SORTS.contains(sortKey)) {
            throw new IllegalArgumentException("Sort must be one of " + String.join(", ", SORTS) + ".");
        }
        Set<String> picked = new TreeSet<>();
        if (signals != null) {
            for (String raw : signals) {
                if (raw == null) {
                    continue;
                }
                for (String part : raw.split(",")) {
                    String key = part.trim().toLowerCase(Locale.ROOT);
                    if (key.isEmpty()) {
                        continue;
                    }
                    if (!SIGNALS.contains(key)) {
                        throw new IllegalArgumentException("Unknown signal type: " + part.trim() + ".");
                    }
                    picked.add(key);
                }
            }
        }
        int days = defaultWindowDays;
        if (window != null && !window.isBlank()) {
            String token = window.trim().toLowerCase(Locale.ROOT);
            if (!token.matches("\\d{1,2}d?")) {
                throw new IllegalArgumentException("Window must be 1d, 7d, or 30d.");
            }
            days = Integer.parseInt(token.replace("d", ""));
            if (!WINDOWS.contains(days)) {
                throw new IllegalArgumentException("Window must be 1d, 7d, or 30d.");
            }
        }
        int min = minImpact == null ? 0 : minImpact;
        if (min < 0 || min > 100) {
            throw new IllegalArgumentException("minImpact must be between 0 and 100.");
        }
        return new BrowseOptions(sortKey, picked, days, Boolean.TRUE.equals(businessOnly), min);
    }

    public boolean newest() {
        return SORT_NEWEST.equals(sort);
    }

    public String cacheKey() {
        return sort + "|" + String.join(",", new TreeSet<>(signals)) + "|" + windowDays + "|" + businessOnly + "|" + minImpact;
    }

    public Map<String, Object> filtersMap() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("signals", new ArrayList<>(new TreeSet<>(signals)));
        out.put("windowDays", windowDays);
        out.put("businessOnly", businessOnly);
        out.put("minImpact", minImpact);
        return out;
    }
}

package com.gyanwire.analytics.market;

import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Resolves a typed Deep Analysis query to NSE symbols and company names. */
@Service
public class SymbolResolveService {

    public interface Catalog {
        List<NseSymbolMatcher.CatalogRow> currentRows();

        List<NseSymbolMatcher.CatalogRow> fullText(String query);
    }

    public interface Tickertape {
        List<TickertapeSymbolSearch.Hit> search(String text);
    }

    private final Catalog catalog;
    private final Tickertape tickertape;
    private final NseSymbolMatcher matcher;

    public SymbolResolveService(Catalog catalog, Tickertape tickertape, NseSymbolMatcher matcher) {
        this.catalog = catalog;
        this.tickertape = tickertape;
        this.matcher = matcher;
    }

    public Map<String, Object> resolve(String rawQuery) {
        return resolve(rawQuery, true);
    }

    /** Merge the existing NSE catalog with archive hits without adding external search latency. */
    public Map<String, Object> resolveCatalog(String rawQuery) {
        return resolve(rawQuery, false);
    }

    private Map<String, Object> resolve(String rawQuery, boolean externalFallback) {
        String query = rawQuery == null ? "" : rawQuery.trim();
        if (query.isBlank() || query.length() > 80) {
            throw new IllegalArgumentException("Search text must be 1 to 80 characters.");
        }

        List<NseSymbolMatcher.CatalogRow> rows = catalog.currentRows();
        NseSymbolMatcher.ResolveResult catalogHit = matcher.resolve(query, rows);
        List<NseSymbolMatcher.Match> matches = new ArrayList<>(catalogHit.matches());

        if (matches.isEmpty() && NseNameNormalizer.compact(query).length() >= 5) {
            for (NseSymbolMatcher.CatalogRow row : catalog.fullText(query)) {
                matches.add(new NseSymbolMatcher.Match(
                        row.symbol(), row.companyName(), "NSE", 60, "fts"));
            }
        }

        if (matches.isEmpty() && externalFallback) {
            matches.addAll(tickertapeFallback(query, rows));
        }

        if (matches.size() > 5) {
            matches = new ArrayList<>(matches.subList(0, 5));
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("query", query);
        out.put("unique", NseSymbolMatcher.unique(matches));
        out.put("matches", matches.stream().map(this::toMap).toList());
        return out;
    }

    private List<NseSymbolMatcher.Match> tickertapeFallback(String query, List<NseSymbolMatcher.CatalogRow> rows) {
        for (String attempt : rewriteQueries(query, rows)) {
            List<TickertapeSymbolSearch.Hit> hits = tickertape.search(attempt);
            if (hits == null || hits.isEmpty()) {
                continue;
            }
            int score = hits.size() == 1 ? 90 : 75;
            List<NseSymbolMatcher.Match> mapped = new ArrayList<>();
            for (TickertapeSymbolSearch.Hit hit : hits) {
                mapped.add(new NseSymbolMatcher.Match(
                        hit.symbol(), hit.companyName(), hit.exchange(), score, "tickertape"));
            }
            return mapped;
        }
        return List.of();
    }

    static List<String> rewriteQueries(String query, List<NseSymbolMatcher.CatalogRow> rows) {
        List<String> attempts = new ArrayList<>();
        attempts.add(query);
        String compact = NseNameNormalizer.compact(query);
        String spaced = spaceTrailingSuffix(compact);
        if (spaced != null && !spaced.equalsIgnoreCase(query)) {
            attempts.add(spaced);
        }
        boolean exact = rows != null && rows.stream().anyMatch(row -> compact.equals(row.symbol()));
        if (!exact && compact.endsWith("INDIA") && compact.length() > 5) {
            String stripped = compact.substring(0, compact.length() - 5);
            if (!stripped.isBlank() && attempts.stream().noneMatch(stripped::equalsIgnoreCase)) {
                attempts.add(stripped);
            }
        }
        return attempts;
    }

    private static String spaceTrailingSuffix(String compact) {
        if (compact == null) {
            return null;
        }
        for (String suffix : List.of("LIMITED", "INDIA", "LTD")) {
            if (compact.endsWith(suffix) && compact.length() > suffix.length()) {
                return compact.substring(0, compact.length() - suffix.length()) + " " + suffix;
            }
        }
        return null;
    }

    private Map<String, Object> toMap(NseSymbolMatcher.Match match) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("symbol", match.symbol());
        row.put("companyName", match.companyName());
        row.put("exchange", match.exchange());
        row.put("score", match.score());
        row.put("reason", match.reason());
        return row;
    }
}

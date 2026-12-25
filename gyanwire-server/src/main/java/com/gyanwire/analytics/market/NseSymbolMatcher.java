package com.gyanwire.analytics.market;

import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/** Ranks NSE catalog rows against a typed symbol or company name. */
@Component
public class NseSymbolMatcher {

    public record CatalogRow(String symbol, String companyName, String compactName, String coreName) {
        public CatalogRow {
            symbol = symbol == null ? "" : symbol.trim().toUpperCase();
            companyName = companyName == null ? "" : companyName.trim();
            compactName = compactName == null || compactName.isBlank()
                    ? NseNameNormalizer.compact(companyName)
                    : compactName;
            coreName = coreName == null || coreName.isBlank()
                    ? NseNameNormalizer.core(companyName)
                    : coreName;
        }
    }

    public record Match(String symbol, String companyName, String exchange, int score, String reason) {}

    public record ResolveResult(String query, boolean unique, List<Match> matches) {}

    public ResolveResult resolve(String rawQuery, List<CatalogRow> rows) {
        String query = rawQuery == null ? "" : rawQuery.trim();
        String compactQuery = NseNameNormalizer.symbolForm(query);
        String compactNameQuery = NseNameNormalizer.compact(query);
        String coreQuery = NseNameNormalizer.core(query);
        List<Match> scored = new ArrayList<>();
        if (rows != null) {
            for (CatalogRow row : rows) {
                Match match = score(row, compactQuery, compactNameQuery, coreQuery);
                if (match != null) {
                    scored.add(match);
                }
            }
        }
        scored.sort(Comparator
                .comparingInt(Match::score).reversed()
                .thenComparing((Match m) -> m.symbol().length(), Comparator.reverseOrder())
                .thenComparing(Match::symbol));
        if (scored.size() > 5) {
            scored = new ArrayList<>(scored.subList(0, 5));
        }
        return new ResolveResult(query, unique(scored), List.copyOf(scored));
    }

    public static boolean unique(List<Match> matches) {
        if (matches == null || matches.isEmpty()) {
            return false;
        }
        Match top = matches.get(0);
        if (top.score() < 85) {
            return false;
        }
        if (matches.size() == 1) {
            return true;
        }
        return top.score() - matches.get(1).score() >= 10;
    }

    private static Match score(CatalogRow row, String compactQuery, String compactNameQuery, String coreQuery) {
        if (row == null || row.symbol().isBlank()) {
            return null;
        }
        if (!compactQuery.isBlank() && compactQuery.equals(row.symbol())) {
            return match(row, 100, "exact_symbol");
        }
        if (compactNameQuery.length() < 3) {
            return null;
        }
        if (compactNameQuery.equals(row.compactName())
                || (!coreQuery.isBlank() && coreQuery.equals(row.coreName()))) {
            return match(row, 95, "exact_compact_name");
        }
        if ((!row.compactName().isBlank() && row.compactName().startsWith(compactNameQuery))
                || (!coreQuery.isBlank() && !row.coreName().isBlank() && row.coreName().startsWith(coreQuery))) {
            return match(row, 90, "name_prefix");
        }
        if (row.symbol().length() >= 4 && compactQuery.startsWith(row.symbol())) {
            return match(row, 85, "query_startswith_symbol");
        }
        if (compactQuery.length() >= 3 && row.symbol().startsWith(compactQuery)) {
            return match(row, 80, "symbol_prefix");
        }
        if (compactNameQuery.length() >= 5
                && ((!row.compactName().isBlank() && row.compactName().contains(compactNameQuery))
                || (!coreQuery.isBlank() && !row.coreName().isBlank() && row.coreName().contains(coreQuery)))) {
            return match(row, 70, "name_contains");
        }
        return null;
    }

    private static Match match(CatalogRow row, int score, String reason) {
        return new Match(row.symbol(), row.companyName(), "NSE", score, reason);
    }
}

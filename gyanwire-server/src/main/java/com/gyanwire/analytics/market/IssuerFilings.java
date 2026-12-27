package com.gyanwire.analytics.market;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.core.io.ClassPathResource;

import java.io.IOException;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Curated figures from public issuer filings, separate from provider snapshots. */
final class IssuerFilings {
    private static final List<Filing> FILINGS = load();

    private IssuerFilings() {}

    static Map<String, Object> attach(Map<String, Object> stock, LocalDate asOf) {
        if (stock == null || !Boolean.TRUE.equals(stock.get("found"))) return stock;
        var filing = FILINGS.stream()
                .filter(row -> row.symbol().equals(stock.get("symbol")))
                .filter(row -> !LocalDate.parse(row.publishedAt()).isAfter(asOf))
                .max(Comparator.comparing(Filing::period).thenComparing(Filing::publishedAt));
        if (filing.isEmpty()) return stock;

        Filing row = filing.get();
        Map<String, Object> fundamentals = copyMap(stock.get("fundamentals"));
        Map<String, Object> evidence = copyMap(fundamentals.get("metricEvidence"));
        fundamentals.putIfAbsent("source", row.source());
        fundamentals.putIfAbsent("as_of_date", row.period());
        if (row.sector() != null) fundamentals.put("sector", row.sector());
        if (row.industry() != null) fundamentals.put("industry", row.industry());
        LocalDate filingPeriod = LocalDate.parse(row.period());
        LocalDate filingPublication = LocalDate.parse(row.publishedAt());
        row.metrics().forEach((key, value) -> {
            Map<String, Object> prior = copyMap(evidence.get(key));
            LocalDate priorPeriod = readDate(prior.get("period"));
            LocalDate priorPublication = readDate(prior.get("publishedAt"));
            if (fundamentals.get(key) != null && priorPeriod != null && priorPublication != null
                    && !priorPublication.isAfter(asOf) && !priorPeriod.isAfter(priorPublication)
                    && (priorPeriod.isAfter(filingPeriod)
                        || (priorPeriod.equals(filingPeriod) && priorPublication.isAfter(filingPublication)))) return;
            fundamentals.put(key, value);
            evidence.put(key, Map.of(
                    "period", row.period(), "publishedAt", row.publishedAt(), "source", row.source(),
                    "sourceUrl", row.metricSourceUrls().getOrDefault(key, row.sourceUrl())));
        });
        fundamentals.put("metricEvidence", evidence);
        Map<String, Object> result = new LinkedHashMap<>(stock);
        result.put("fundamentals", fundamentals);
        return result;
    }

    static List<String> symbolsForSector(String sector, LocalDate asOf) {
        if (sector == null || sector.isBlank()) return List.of();
        return FILINGS.stream().filter(row -> sector.equalsIgnoreCase(row.sector()))
                .filter(row -> !LocalDate.parse(row.publishedAt()).isAfter(asOf))
                .map(Filing::symbol).distinct().toList();
    }

    private static LocalDate readDate(Object value) {
        if (!(value instanceof String date) || date.length() < 10) return null;
        try {
            return LocalDate.parse(date.substring(0, 10));
        } catch (DateTimeParseException ignored) {
            return null;
        }
    }

    private static Map<String, Object> copyMap(Object value) {
        Map<String, Object> copy = new LinkedHashMap<>();
        if (value instanceof Map<?, ?> map) {
            map.forEach((key, entry) -> {
                if (key instanceof String name) copy.put(name, entry);
            });
        }
        return copy;
    }

    private static List<Filing> load() {
        try (var input = new ClassPathResource("analytics/issuer-filings.json").getInputStream()) {
            return new ObjectMapper().readValue(input, new TypeReference<List<Filing>>() {});
        } catch (IOException error) {
            throw new IllegalStateException("Could not read verified issuer filings", error);
        }
    }

    private record Filing(String symbol, String period, String publishedAt, String source, String sourceUrl, String sector, String industry,
                          Map<String, String> metricSourceUrls, Map<String, Double> metrics) {}
}

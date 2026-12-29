package com.gyanwire.analytics.market;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/** Lake row, then Yahoo overlay, then Tickertape fill for missing P/E or P/B. */
public final class FundamentalsMerge {

    private static final String[] STATEMENT_MONEY = {
            "other_income",
            "profit_before_tax",
            "net_income",
            "net_worth",
            "contingent_liabilities",
            "operating_cashflow",
            "free_cashflow"
    };
    /** Full rupee statement amounts sit well above ₹1 crore; Tickertape crore figures do not. */
    private static final double RUPEE_SCALE = 10_000_000d;
    private static final Set<String> TICKERTAPE_FILL_FIELDS =
            Set.of("pe", "pb", "bookValue", "sector_pe_median", "sector");

    private FundamentalsMerge() {}

    public static Map<String, Object> merge(
            Map<String, Object> local,
            Map<String, Object> yahoo,
            Map<String, Object> tickertape) {
        return merge(local, yahoo, tickertape, null);
    }

    public static Map<String, Object> merge(
            Map<String, Object> local,
            Map<String, Object> yahoo,
            Map<String, Object> tickertape,
            Map<String, Object> statements) {
        Map<String, Object> out = new LinkedHashMap<>();
        copyPresent(out, local);
        copyPresent(out, yahoo);
        if (yahoo!=null && "YAHOO_LIVE_FUNDAMENTALS".equals(yahoo.get("source"))
                && knownTaxonomy(yahoo.get("sector")) && knownTaxonomy(yahoo.get("industry"))) {
            out.put("providerSector",yahoo.get("sector"));
            out.put("providerIndustry",yahoo.get("industry"));
        }
        if (out.get("pe") == null && tickertape != null && tickertape.get("pe") != null) {
            out.put("pe", tickertape.get("pe"));
        }
        if (out.get("pb") == null && tickertape != null && tickertape.get("pb") != null) {
            out.put("pb", tickertape.get("pb"));
        }
        if (out.get("bookValue") == null && tickertape != null && tickertape.get("bookValue") != null) {
            out.put("bookValue", tickertape.get("bookValue"));
        }
        if (out.get("sector_pe_median") == null && tickertape != null && tickertape.get("sector_pe_median") != null) {
            out.put("sector_pe_median", tickertape.get("sector_pe_median"));
        }
        if (out.get("sector") == null && tickertape != null && tickertape.get("sector") != null) {
            out.put("sector", tickertape.get("sector"));
        }
        fillMissing(out, statements);
        normalizeStatementMoney(out);
        if (!out.isEmpty() && out.get("isFinancial") == null && out.get("sector") != null) {
            out.put("isFinancial", StockPlanBuyChecks.isFinancialSector(out.get("sector")));
        }
        if (!out.isEmpty()) {
            Map<String, Object> evidence = new LinkedHashMap<>();
            for (var entry : out.entrySet()) {
                if (asDouble(entry.getValue()) == null) continue;
                String key = entry.getKey();
                Map<String, Object> owner = hasValue(yahoo, key) ? yahoo
                        : hasValue(local, key) ? local
                        : TICKERTAPE_FILL_FIELDS.contains(key) && hasValue(tickertape, key) ? tickertape
                        : statements;
                if (owner == null) continue;
                Map<String, Object> dates = new LinkedHashMap<>();
                if (owner.get("as_of_date") != null) dates.put("period", owner.get("as_of_date"));
                if (owner.get("published_at") != null) dates.put("publishedAt", owner.get("published_at"));
                if (owner.get("fetchedAt") != null) dates.put("retrievedAt", owner.get("fetchedAt"));
                if (owner.get("source") != null) dates.put("source", owner.get("source"));
                if (owner.get("metricEvidence") instanceof Map<?, ?> supplied
                        && supplied.get(key) instanceof Map<?, ?> actual) {
                    actual.forEach((field, val) -> { if (field instanceof String name && val != null) dates.put(name, val); });
                }
                evidence.put(key, dates);
            }
            out.put("metricEvidence", evidence);
        }
        return out.isEmpty() ? null : out;
    }

    /**
     * Overlay a new published DB row or provider snapshot onto an already assembled
     * selected company. Never turn a retrieval date into a filing publication date.
     */
    @SuppressWarnings("unchecked")
    static Map<String, Object> overlayEvidence(Map<String, Object> existing, Map<String, Object> incoming,
                                               java.time.LocalDate asOf) {
        Map<String, Object> out = new LinkedHashMap<>(existing == null ? Map.of() : existing);
        if (incoming == null || incoming.isEmpty()) return out;
        Map<String, Object> normalized = merge(null, incoming, null);
        if (normalized == null) return out;
        Map<String, Object> priorEvidence = out.get("metricEvidence") instanceof Map<?, ?> map
                ? new LinkedHashMap<>((Map<String, Object>) map) : new LinkedHashMap<>();
        Map<?, ?> newEvidence = normalized.get("metricEvidence") instanceof Map<?, ?> map ? map : Map.of();
        for (var entry : normalized.entrySet()) {
            String key = entry.getKey();
            Object value = entry.getValue();
            if (value == null || "metricEvidence".equals(key)) continue;
            if (!(value instanceof Number)) {
                // Preserve the existing company's verified identity and filing source;
                // provider observation metadata is separately carried by the field evidence.
                if ("fetchedAt".equals(key)) out.put(key, value);
                else if (Set.of("providerSector","providerIndustry").contains(key)
                        && knownTaxonomy(normalized.get("providerSector")) && knownTaxonomy(normalized.get("providerIndustry"))) out.put(key,value);
                else if (Set.of("sector","industry").contains(key) && !knownTaxonomy(out.get(key)) && knownTaxonomy(value)) out.put(key, value);
                else out.putIfAbsent(key, value);
                continue;
            }
            Map<?, ?> oldField = priorEvidence.get(key) instanceof Map<?, ?> map ? map : Map.of();
            Map<?, ?> newField = newEvidence.get(key) instanceof Map<?, ?> map ? map : Map.of();
            java.time.LocalDate oldPublication = date(oldField.get("publishedAt"));
            java.time.LocalDate newPublication = date(newField.get("publishedAt"));
            java.time.LocalDate oldPeriod = date(oldField.get("period"));
            java.time.LocalDate newPeriod = date(newField.get("period"));
            boolean oldVerified = oldPublication != null && !oldPublication.isAfter(asOf)
                    && oldPeriod != null && !oldPeriod.isAfter(oldPublication) && !oldPeriod.isBefore(asOf.minusDays((key.startsWith("growth_") || key.startsWith("annual_")) ? 550 : 200));
            boolean newVerified = newPublication != null && !newPublication.isAfter(asOf)
                    && newPeriod != null && !newPeriod.isAfter(newPublication);
            boolean valuation = "pe".equals(key) || "pb".equals(key);
            if (newPublication != null && !newVerified) continue;
            if (!valuation && oldVerified && (!newVerified || oldPeriod.isAfter(newPeriod)
                    || (oldPeriod.equals(newPeriod) && oldPublication.isAfter(newPublication)))) continue;
            if (!valuation && !newVerified && oldPeriod != null && newPeriod != null && oldPeriod.isAfter(newPeriod)) continue;
            out.put(key, value);
            priorEvidence.put(key, new LinkedHashMap<>(newField));
        }
        if (!priorEvidence.isEmpty()) out.put("metricEvidence", priorEvidence);
        return out;
    }

    private static boolean knownTaxonomy(Object value) {
        return value != null && !Set.of("", "unknown", "nse/bse", "n/a", "na", "indian stocks", "unclassified", "other", "-")
                .contains(String.valueOf(value).trim().toLowerCase(java.util.Locale.ROOT));
    }

    private static java.time.LocalDate date(Object value) {
        if (value == null || String.valueOf(value).length() < 10) return null;
        try { return java.time.LocalDate.parse(String.valueOf(value).substring(0, 10)); }
        catch (RuntimeException ignored) { return null; }
    }

    private static boolean hasValue(Map<String, Object> source, String key) {
        return source != null && source.get(key) != null;
    }

    private static void fillMissing(Map<String, Object> target, Map<String, Object> source) {
        if (source == null) return;
        for (Map.Entry<String, Object> entry : source.entrySet()) {
            if (entry.getValue() != null && target.get(entry.getKey()) == null) {
                target.put(entry.getKey(), entry.getValue());
            }
        }
    }

    private static void copyPresent(Map<String, Object> target, Map<String, Object> source) {
        if (source == null) return;
        for (Map.Entry<String, Object> entry : source.entrySet()) {
            if (entry.getValue() != null) target.put(entry.getKey(), entry.getValue());
        }
    }

    static void normalizeStatementMoney(Map<String, Object> row) {
        if (row == null) return;
        for (String key : STATEMENT_MONEY) {
            Double value = asDouble(row.get(key));
            if (value != null && Math.abs(value) >= RUPEE_SCALE) {
                row.put(key, Math.round((value / RUPEE_SCALE) * 100.0) / 100.0);
            }
        }
    }

    private static Double asDouble(Object value) {
        if (value instanceof Number number) {
            double parsed = number.doubleValue();
            return Double.isFinite(parsed) ? parsed : null;
        }
        return null;
    }
}

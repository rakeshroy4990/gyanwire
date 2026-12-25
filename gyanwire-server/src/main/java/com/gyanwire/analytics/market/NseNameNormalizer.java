package com.gyanwire.analytics.market;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** Compact and core forms used to match NSE symbols and company names. */
public final class NseNameNormalizer {

    static final Set<String> NOISE = Set.of(
            "LTD", "LIMITED", "INC", "INCORPORATED", "PLC", "CORP", "CORPORATION",
            "COMPANY", "CO", "THE", "OF", "AND", "PVT", "PRIVATE", "INDIA", "INDIAN");

    private NseNameNormalizer() {}

    public static String symbolForm(String raw) {
        String clean = String.valueOf(raw == null ? "" : raw).trim().toUpperCase(Locale.ROOT);
        if (clean.endsWith(".NS") || clean.endsWith(".BO")) {
            clean = clean.substring(0, clean.length() - 3);
        }
        clean = clean.replaceFirst("-(EQ|BE|BZ|SM)$", "");
        return clean.replaceAll("[^A-Z0-9.&^-]", "");
    }

    public static String compact(String raw) {
        return String.valueOf(raw == null ? "" : raw)
                .toUpperCase(Locale.ROOT)
                .replaceAll("[^A-Z0-9]", "");
    }

    public static String core(String raw) {
        List<String> kept = new ArrayList<>();
        for (String token : tokens(raw)) {
            if (!NOISE.contains(token)) {
                kept.add(token);
            }
        }
        return String.join("", kept);
    }

    public static List<String> tokens(String raw) {
        String text = String.valueOf(raw == null ? "" : raw).toUpperCase(Locale.ROOT);
        String[] parts = text.split("[^A-Z0-9]+");
        List<String> out = new ArrayList<>();
        for (String part : parts) {
            if (!part.isBlank()) {
                out.add(part);
            }
        }
        return out;
    }
}

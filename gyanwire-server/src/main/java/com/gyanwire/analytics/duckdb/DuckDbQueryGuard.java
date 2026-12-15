package com.gyanwire.analytics.duckdb;

import java.nio.file.Path;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Prevents SQL injection, arbitrary file reads, and unbounded result sets on DuckDB queries.
 */
public final class DuckDbQueryGuard {

    public static final int MAX_API_ROWS = 5_000;
    private static final Pattern SAFE_IDENT = Pattern.compile("^[a-zA-Z_][a-zA-Z0-9_]{0,63}$");
    private static final Pattern SAFE_SYMBOL = Pattern.compile("^[A-Z0-9][A-Z0-9.&^\\-]{0,24}$");
    private static final Pattern SAFE_MEMORY = Pattern.compile("^[0-9]{1,5}(MB|GB|MiB|GiB|KB)$");

    private DuckDbQueryGuard() {}

    public static String requireIdentifier(String raw, Set<String> allowlist) {
        if (raw == null || raw.isBlank()) {
            throw new IllegalArgumentException("Missing identifier.");
        }
        String clean = raw.trim().toLowerCase(Locale.ROOT);
        if (!SAFE_IDENT.matcher(clean).matches() || !allowlist.contains(clean)) {
            throw new IllegalArgumentException("Disallowed analytical column: " + raw);
        }
        return clean;
    }

    public static String requireSymbol(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new IllegalArgumentException("Missing ticker symbol.");
        }
        String clean = raw.trim().toUpperCase(Locale.ROOT);
        if (clean.endsWith(".NS") || clean.endsWith(".BO")) {
            clean = clean.substring(0, clean.length() - 3);
        }
        if (!SAFE_SYMBOL.matcher(clean).matches()) {
            throw new IllegalArgumentException("Invalid ticker symbol: " + raw);
        }
        return clean;
    }

    public static int clampLimit(Integer requested, int defaultLimit) {
        int lim = requested == null ? defaultLimit : requested;
        return Math.max(1, Math.min(lim, MAX_API_ROWS));
    }

    public static String sanitizeMemoryLimit(String raw, String fallback) {
        if (raw == null || !SAFE_MEMORY.matcher(raw.trim()).matches()) {
            return fallback;
        }
        return raw.trim();
    }

    public static String sqlQuotePath(Path path) {
        String normalized = path.toAbsolutePath().normalize().toString();
        if (normalized.contains("\0") || normalized.contains(";") || normalized.contains("\n")) {
            throw new IllegalArgumentException("Unsafe filesystem path.");
        }
        return "'" + normalized.replace("'", "''") + "'";
    }

    public static String sqlQuoteLiteral(String value) {
        if (value == null) return "NULL";
        return "'" + value.replace("'", "''") + "'";
    }
}

package com.gyanwire.tickertape;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/** Decides which Tickertape tools Gyanwire may call. Order tools stay blocked. */
public final class TickertapeToolGate {

    public enum Kind { CALL_EMPTY, CALL_SYMBOL, SKIP, BLOCKED }

    public record CallPlan(Kind kind, String argument) {}

    private static final Pattern NAME_BLOCK = Pattern.compile(
            "(?i)(?:^|_)(?:trade|trades|trading|order|orders|buy|sell|cancel|withdraw|withdrawal|remit|remittance)(?:_|$)");
    private static final Pattern DESC_BLOCK = Pattern.compile(
            "(?i)(place (?:an |a )?(?:order|trade)|buy (?:shares|stock|equity)|sell (?:shares|stock|equity)|cancel (?:an |the )?order)");

    private TickertapeToolGate() {}

    public static CallPlan plan(String name, String description, Map<String, Object> inputSchema, String symbol) {
        String safeName = name == null ? "" : name;
        String safeDesc = description == null ? "" : description;
        if (NAME_BLOCK.matcher(safeName).find() || DESC_BLOCK.matcher(safeDesc).find()) {
            return new CallPlan(Kind.BLOCKED, null);
        }
        List<String> required = required(inputSchema);
        if (required.isEmpty()) {
            return new CallPlan(Kind.CALL_EMPTY, null);
        }
        if (required.size() == 1 && isSymbolKey(required.get(0))) {
            if (symbol == null || symbol.isBlank()) {
                return new CallPlan(Kind.SKIP, required.get(0));
            }
            return new CallPlan(Kind.CALL_SYMBOL, required.get(0));
        }
        return new CallPlan(Kind.SKIP, null);
    }

    private static boolean isSymbolKey(String key) {
        String normalized = key.toLowerCase(Locale.ROOT);
        return normalized.equals("symbol") || normalized.equals("ticker") || normalized.equals("sid");
    }

    private static List<String> required(Map<String, Object> schema) {
        if (schema == null) return List.of();
        Object required = schema.get("required");
        if (!(required instanceof List<?> list) || list.isEmpty()) return List.of();
        List<String> names = new ArrayList<>();
        for (Object item : list) names.add(String.valueOf(item));
        return names;
    }
}

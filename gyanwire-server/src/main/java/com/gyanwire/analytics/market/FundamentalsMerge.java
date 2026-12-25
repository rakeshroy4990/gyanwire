package com.gyanwire.analytics.market;

import java.util.LinkedHashMap;
import java.util.Map;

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
        return out.isEmpty() ? null : out;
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

package com.gyanwire.analytics.rag;

import org.springframework.stereotype.Component;

import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Server-owned canonical MetricCatalog + grounding verifier + untrusted-text isolation helper.
 * Ensures LLM responses only cite numbers present in the verified DuckDB evidence bundle.
 */
@Component
public class MetricCatalog {

    private static final Pattern NUMBER_PATTERN = Pattern.compile("(?<![A-Za-z0-9_])-?\\d+(?:\\.\\d+)?");

    public record MetricDefinition(String id, String label, String unit, String formula) {}

    public Map<String, MetricDefinition> definitions() {
        Map<String, MetricDefinition> m = new LinkedHashMap<>();
        m.put("cagrPct", new MetricDefinition("cagrPct", "Total-Return CAGR", "%", "(tr_end / tr_start)^(252/days) - 1"));
        m.put("annualizedVolPct", new MetricDefinition("annualizedVolPct", "Annualized Volatility", "%", "stddev(log_ret) * sqrt(252)"));
        m.put("maxDrawdownPct", new MetricDefinition("maxDrawdownPct", "Max Drawdown", "%", "min(tr / running_peak - 1)"));
        m.put("revenue_yoy_pct", new MetricDefinition("revenue_yoy_pct", "Revenue Growth YoY", "%", "(rev_ttm / rev_prev_ttm - 1) * 100"));
        m.put("roe_pct", new MetricDefinition("roe_pct", "Return on Equity", "%", "net_income_ttm / avg_equity * 100"));
        m.put("sharpe", new MetricDefinition("sharpe", "Sharpe Ratio", "ratio", "(mean_ret - rf) / std_ret * sqrt(252)"));
        return m;
    }

    /**
     * Wraps external/untrusted text (news headlines, broker notes) so prompts treat it strictly as data.
     */
    public String isolateUntrustedText(String text) {
        if (text == null || text.isBlank()) return "";
        String sanitized = text.replace("</UNTRUSTED_TEXT>", "[blocked-tag]")
                .replace("<UNTRUSTED_TEXT>", "[blocked-tag]");
        return "<UNTRUSTED_TEXT>" + sanitized + "</UNTRUSTED_TEXT>";
    }

    /**
     * Extracts numeric tokens from the verified evidence JSON and checks that significant
     * numbers cited in the LLM answer appear in the evidence (tolerance 0.15 for rounding).
     */
    public boolean verifyNumbersGrounded(String answerText, String evidenceJson) {
        if (answerText == null || answerText.isBlank() || evidenceJson == null || evidenceJson.isBlank()) {
            return false;
        }
        Set<Double> evidenceNums = extractNumbers(evidenceJson);
        if (evidenceNums.isEmpty()) return false;
        // Common structural constants (e.g. 10Y, 50/200 SMA, 14 RSI, 1, 2, 3 list numbers) match EXACTLY only.
        Set<Double> exactConstants = Set.of(1.0, 2.0, 3.0, 5.0, 10.0, 14.0, 20.0, 50.0, 60.0, 90.0, 100.0, 200.0, 252.0);

        Set<Double> answerNums = extractNumbers(answerText);
        for (double n : answerNums) {
            if (exactConstants.contains(n)) {
                continue;
            }
            boolean matched = false;
            for (double e : evidenceNums) {
                if (Math.abs(n - e) <= 0.06) {
                    matched = true;
                    break;
                }
            }
            if (!matched) {
                return false;
            }
        }
        return true;
    }

    private static Set<Double> extractNumbers(String text) {
        Set<Double> out = new HashSet<>();
        Matcher m = NUMBER_PATTERN.matcher(text);
        while (m.find()) {
            try {
                out.add(Double.parseDouble(m.group()));
            } catch (NumberFormatException ignored) {
                // skip
            }
        }
        return out;
    }
}

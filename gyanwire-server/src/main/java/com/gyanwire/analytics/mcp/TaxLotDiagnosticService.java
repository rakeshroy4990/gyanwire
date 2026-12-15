package com.gyanwire.analytics.mcp;

import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Descriptive FIFO Tax-Lot Diagnostics (STCG vs LTCG holding-period countdown).
 * Strictly informational; personalized rebalance diffs remain gated behind `QUANT_PERSONALIZED_DIFFS_ENABLED` (Gate B).
 */
@Service
public class TaxLotDiagnosticService {

    private final McpLakeIngestionService mcpLake;
    private final AnalyticsProperties props;

    public TaxLotDiagnosticService(McpLakeIngestionService mcpLake, AnalyticsProperties props) {
        this.mcpLake = mcpLake;
        this.props = props;
    }

    public Map<String, Object> inspectUserLots(UUID userId) {
        List<Map<String, Object>> history = userId == null
                ? List.of()
                : mcpLake.queryUserHoldingsHistory(userId, 200);

        // Group earliest observed capture per symbol as conservative descriptive lot anchor
        Map<String, Map<String, Object>> earliestBySym = new LinkedHashMap<>();
        for (int i = history.size() - 1; i >= 0; i--) {
            Map<String, Object> r = history.get(i);
            String sym = String.valueOf(r.get("symbol"));
            earliestBySym.putIfAbsent(sym, r);
        }

        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        List<Map<String, Object>> lots = new ArrayList<>();
        for (var e : earliestBySym.entrySet()) {
            Map<String, Object> r = e.getValue();
            LocalDate capturedDate = parseDate(r.get("captured_at"), today);
            long heldDays = Math.max(0, ChronoUnit.DAYS.between(capturedDate, today));
            boolean isLtcg = heldDays > 365;
            long daysToLtcg = isLtcg ? 0 : (366 - heldDays);
            lots.add(Map.of(
                    "symbol", e.getKey(),
                    "quantity", r.getOrDefault("quantity", 0),
                    "firstObservedDate", capturedDate.toString(),
                    "holdingDays", heldDays,
                    "taxBucket", isLtcg ? "LTCG (>365d)" : "STCG (<=365d)",
                    "daysToLtcg", daysToLtcg));
        }

        return Map.of(
                "disclosure", "Descriptive FIFO holding-period diagnostics based on captured broker snapshots. Not tax or investment advice.",
                "personalizedDiffsEnabled", props.isPersonalizedDiffsEnabled(),
                "lots", lots);
    }

    private static LocalDate parseDate(Object raw, LocalDate fallback) {
        if (raw == null) return fallback;
        String s = String.valueOf(raw);
        try {
            if (s.length() >= 10) return LocalDate.parse(s.substring(0, 10));
            return Instant.parse(s).atZone(ZoneOffset.UTC).toLocalDate();
        } catch (Exception ex) {
            return fallback;
        }
    }
}

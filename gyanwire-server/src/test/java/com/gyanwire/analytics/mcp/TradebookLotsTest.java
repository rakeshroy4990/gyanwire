package com.gyanwire.analytics.mcp;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class TradebookLotsTest {

    @Test
    void fifoKeepsTheOldestUnsoldShares() {
        List<Map<String, Object>> lots = TradebookLots.build(
                "TESTCO",
                List.of(
                        Map.of("symbol", "TESTCO", "side", "buy", "quantity", 10, "price", 100, "date", "2024-01-10"),
                        Map.of("symbol", "TESTCO", "side", "buy", "quantity", 5, "price", 120, "date", "2025-06-01"),
                        Map.of("symbol", "TESTCO", "side", "sell", "quantity", 4, "price", 130, "date", "2026-01-15")),
                List.of(),
                "2026-12-24");

        assertThat(lots).hasSize(2);
        assertThat(lots.get(0)).containsEntry("quantity", 6.0).containsEntry("acquiredOn", "2024-01-10");
        assertThat(lots.get(1)).containsEntry("quantity", 5.0).containsEntry("acquiredOn", "2025-06-01");
    }

    @Test
    void splitKeepsTheOriginalDateAndBonusSharesUseTheBonusDate() {
        List<Map<String, Object>> lots = TradebookLots.build(
                "TESTCO",
                List.of(Map.of("symbol", "TESTCO", "side", "buy", "quantity", 10, "price", 200, "date", "2024-01-10")),
                List.of(
                        Map.of("symbol", "TESTCO", "date", "2025-01-10", "type", "SPLIT", "ratio", 2),
                        Map.of("symbol", "TESTCO", "date", "2025-06-10", "type", "BONUS", "ratio", 1)),
                "2026-12-24");

        assertThat(lots).hasSize(2);
        assertThat(lots.get(0)).containsEntry("quantity", 20.0).containsEntry("price", 100.0)
                .containsEntry("acquiredOn", "2024-01-10");
        assertThat(lots.get(1)).containsEntry("quantity", 20.0).containsEntry("price", 0.0)
                .containsEntry("acquiredOn", "2025-06-10");
    }

    @Test
    void noTradesMeansNoLots() {
        assertThat(TradebookLots.build("TESTCO", List.of(), List.of(), "2026-12-24")).isEmpty();
    }
}

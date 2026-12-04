package com.gyanwire.tickertape;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class TickertapeToolGateTest {

    @Test
    void blocksOrderToolsAndStillAllowsMarketStatus() {
        assertThat(TickertapeToolGate.plan("place_order", "Place a US equity order", Map.of(), null).kind())
                .isEqualTo(TickertapeToolGate.Kind.BLOCKED);
        assertThat(TickertapeToolGate.plan("buy_equity", "Buy shares", Map.of(), null).kind())
                .isEqualTo(TickertapeToolGate.Kind.BLOCKED);
        assertThat(TickertapeToolGate.plan(
                "market_status",
                "Checks trading hours, market holidays, and whether the US market is open",
                Map.of("type", "object", "properties", Map.of()),
                null
        ).kind()).isEqualTo(TickertapeToolGate.Kind.CALL_EMPTY);
    }

    @Test
    void callsPortfolioImmediatelyAndQuoteOnlyWithASymbol() {
        assertThat(TickertapeToolGate.plan(
                "get_portfolio",
                "Holdings",
                Map.of("type", "object", "properties", Map.of()),
                null
        ).kind()).isEqualTo(TickertapeToolGate.Kind.CALL_EMPTY);

        Map<String, Object> quote = Map.of(
                "type", "object",
                "properties", Map.of("symbol", Map.of("type", "string")),
                "required", List.of("symbol")
        );
        assertThat(TickertapeToolGate.plan("get_quote", "Quote", quote, null).kind())
                .isEqualTo(TickertapeToolGate.Kind.SKIP);
        TickertapeToolGate.CallPlan planned = TickertapeToolGate.plan("get_quote", "Quote", quote, "AAPL");
        assertThat(planned.kind()).isEqualTo(TickertapeToolGate.Kind.CALL_SYMBOL);
        assertThat(planned.argument()).isEqualTo("symbol");
    }
}

package com.gyanwire.tickertape;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class ShareHoldingsDiffTest {

    @Test
    void firstSnapshotWritesNoTrades() {
        Map<String, ShareHoldingsDiff.Holding> next = Map.of(
                "INFY", holding("INFY", 10, 100.0, 110.0)
        );

        assertThat(ShareHoldingsDiff.changes(null, next)).isEmpty();
    }

    @Test
    void unchangedQuantityWritesNothingEvenIfPriceMoved() {
        Map<String, ShareHoldingsDiff.Holding> previous = Map.of(
                "INFY", holding("INFY", 10, 100.0, 110.0)
        );
        Map<String, ShareHoldingsDiff.Holding> next = Map.of(
                "INFY", holding("INFY", 10, 100.0, 130.0)
        );

        assertThat(ShareHoldingsDiff.changes(previous, next)).isEmpty();
    }

    @Test
    void newSymbolIsABuyAtTheAveragePrice() {
        Map<String, ShareHoldingsDiff.Holding> previous = Map.of(
                "INFY", holding("INFY", 10, 100.0, 110.0)
        );
        Map<String, ShareHoldingsDiff.Holding> next = Map.of(
                "INFY", holding("INFY", 10, 100.0, 110.0),
                "TCS", holding("TCS", 4, 200.0, 210.0)
        );

        List<ShareHoldingsDiff.Trade> trades = ShareHoldingsDiff.changes(previous, next);

        assertThat(trades).hasSize(1);
        ShareHoldingsDiff.Trade buy = trades.get(0);
        assertThat(buy.symbol()).isEqualTo("TCS");
        assertThat(buy.side()).isEqualTo("buy");
        assertThat(buy.quantity()).isEqualTo(4);
        assertThat(buy.price()).isEqualTo(200.0);
        assertThat(buy.pnl()).isNull();
    }

    @Test
    void addedSharesUseTheImpliedPriceFromAverageCost() {
        Map<String, ShareHoldingsDiff.Holding> previous = Map.of(
                "INFY", holding("INFY", 10, 100.0, 110.0)
        );
        Map<String, ShareHoldingsDiff.Holding> next = Map.of(
                "INFY", holding("INFY", 15, 110.0, 120.0)
        );

        List<ShareHoldingsDiff.Trade> trades = ShareHoldingsDiff.changes(previous, next);

        assertThat(trades).hasSize(1);
        ShareHoldingsDiff.Trade buy = trades.get(0);
        assertThat(buy.side()).isEqualTo("buy");
        assertThat(buy.quantity()).isEqualTo(5);
        assertThat(buy.price()).isEqualTo(130.0);
        assertThat(buy.pnl()).isNull();
    }

    @Test
    void reducedSharesAreASellAtLastPriceWithProfitVersusAverageCost() {
        Map<String, ShareHoldingsDiff.Holding> previous = Map.of(
                "INFY", holding("INFY", 10, 100.0, 110.0)
        );
        Map<String, ShareHoldingsDiff.Holding> next = Map.of(
                "INFY", holding("INFY", 6, 100.0, 125.0)
        );

        List<ShareHoldingsDiff.Trade> trades = ShareHoldingsDiff.changes(previous, next);

        assertThat(trades).hasSize(1);
        ShareHoldingsDiff.Trade sell = trades.get(0);
        assertThat(sell.side()).isEqualTo("sell");
        assertThat(sell.quantity()).isEqualTo(4);
        assertThat(sell.price()).isEqualTo(125.0);
        assertThat(sell.pnl()).isEqualTo(100.0);
    }

    @Test
    void missingSymbolIsAFullSellAtThePreviousLastPrice() {
        Map<String, ShareHoldingsDiff.Holding> previous = Map.of(
                "INFY", holding("INFY", 10, 100.0, 110.0)
        );

        List<ShareHoldingsDiff.Trade> trades = ShareHoldingsDiff.changes(previous, Map.of());

        assertThat(trades).hasSize(1);
        ShareHoldingsDiff.Trade sell = trades.get(0);
        assertThat(sell.symbol()).isEqualTo("INFY");
        assertThat(sell.side()).isEqualTo("sell");
        assertThat(sell.quantity()).isEqualTo(10);
        assertThat(sell.price()).isEqualTo(110.0);
        assertThat(sell.pnl()).isEqualTo(100.0);
    }

    @Test
    void sellWithoutALastPriceDoesNotUseAverageCost() {
        Map<String, ShareHoldingsDiff.Holding> previous = Map.of(
                "INFY", holding("INFY", 10, 100.0, 110.0)
        );
        Map<String, ShareHoldingsDiff.Holding> next = Map.of(
                "INFY", holding("INFY", 6, 100.0, null)
        );

        List<ShareHoldingsDiff.Trade> trades = ShareHoldingsDiff.changes(previous, next);

        assertThat(trades).hasSize(1);
        ShareHoldingsDiff.Trade sell = trades.get(0);
        assertThat(sell.price()).isEqualTo(110.0);
        assertThat(sell.pnl()).isEqualTo(40.0);
    }

    @Test
    void soldOutWithoutAnyLastPriceLeavesPriceAndPnlEmpty() {
        Map<String, ShareHoldingsDiff.Holding> previous = Map.of(
                "INFY", holding("INFY", 10, 100.0, null)
        );

        List<ShareHoldingsDiff.Trade> trades = ShareHoldingsDiff.changes(previous, Map.of());

        assertThat(trades).hasSize(1);
        ShareHoldingsDiff.Trade sell = trades.get(0);
        assertThat(sell.price()).isNull();
        assertThat(sell.pnl()).isNull();
    }

    private static ShareHoldingsDiff.Holding holding(String symbol, double quantity, Double average, Double last) {
        return new ShareHoldingsDiff.Holding(symbol, quantity, average, last);
    }
}

package com.gyanwire.tickertape;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Turns two share-holding snapshots into buy and sell rows. */
public final class ShareHoldingsDiff {

    private static final double QTY_EPS = 1e-9;

    private ShareHoldingsDiff() {}

    public record Holding(String symbol, double quantity, Double averagePrice, Double lastPrice, String isin) {
        public Holding(String symbol, double quantity, Double averagePrice, Double lastPrice) {
            this(symbol, quantity, averagePrice, lastPrice, "");
        }
    }

    public record Trade(
            String symbol,
            String side,
            double quantity,
            Double price,
            Double pnl,
            String sourceId,
            Double averagePrice
    ) {
        public Trade(String symbol, String side, double quantity, Double price, Double pnl) {
            this(symbol, side, quantity, price, pnl, "", null);
        }

        public Trade(String symbol, String side, double quantity, Double price, Double pnl, String sourceId) {
            this(symbol, side, quantity, price, pnl, sourceId, null);
        }
    }

    public static List<Trade> changes(Map<String, Holding> previous, Map<String, Holding> next) {
        if (previous == null) return List.of();
        Map<String, Holding> before = previous;
        Map<String, Holding> after = next == null ? Map.of() : next;
        Set<String> symbols = new LinkedHashSet<>();
        symbols.addAll(before.keySet());
        symbols.addAll(after.keySet());
        List<Trade> trades = new ArrayList<>();
        for (String symbol : symbols) {
            Holding oldRow = before.get(symbol);
            Holding newRow = after.get(symbol);
            double oldQty = oldRow == null ? 0 : oldRow.quantity();
            double newQty = newRow == null ? 0 : newRow.quantity();
            double delta = newQty - oldQty;
            if (Math.abs(delta) < QTY_EPS) continue;
            if (delta > 0) {
                trades.add(new Trade(symbol, "buy", delta, buyPrice(oldRow, newRow, delta), null));
            } else {
                trades.add(new Trade(symbol, "sell", -delta, null, null));
            }
        }
        return trades;
    }

    private static Double buyPrice(Holding oldRow, Holding newRow, double added) {
        if (newRow == null) return null;
        if (oldRow == null || oldRow.quantity() <= QTY_EPS) {
            return firstPrice(newRow.averagePrice(), newRow.lastPrice());
        }
        if (oldRow.averagePrice() != null && newRow.averagePrice() != null && added > QTY_EPS) {
            double implied = (newRow.quantity() * newRow.averagePrice() - oldRow.quantity() * oldRow.averagePrice()) / added;
            if (Double.isFinite(implied) && implied > 0) return implied;
        }
        return firstPrice(newRow.lastPrice(), newRow.averagePrice());
    }

    private static Double firstPrice(Double primary, Double fallback) {
        if (primary != null && Double.isFinite(primary)) return primary;
        if (fallback != null && Double.isFinite(fallback)) return fallback;
        return null;
    }
}

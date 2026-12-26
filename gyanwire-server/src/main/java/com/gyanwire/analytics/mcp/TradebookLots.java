package com.gyanwire.analytics.mcp;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** First-in, first-out lots from Zerodha tradebook fills, with split and bonus records when present. */
public final class TradebookLots {

    private static final double QTY_EPS = 1e-6;

    private TradebookLots() {}

    public static List<Map<String, Object>> build(
            String symbol,
            List<Map<String, Object>> trades,
            List<Map<String, Object>> corporateActions,
            String asOf) {
        return build(symbol, trades, corporateActions, asOf, null);
    }

    public static List<Map<String, Object>> build(
            String symbol,
            List<Map<String, Object>> trades,
            List<Map<String, Object>> corporateActions,
            String asOf,
            Double expectedQuantity) {
        String key = symbol == null ? "" : symbol.trim().toUpperCase(Locale.ROOT);
        if (key.isBlank()) return List.of();

        List<Event> events = new ArrayList<>();
        int index = 0;
        if (trades != null) {
            for (Map<String, Object> trade : trades) {
                if (!key.equals(text(trade.get("symbol")).toUpperCase(Locale.ROOT))) continue;
                String date = date(trade.get("date"));
                Double quantity = number(trade.get("quantity"));
                Double price = number(trade.get("price"));
                String side = text(trade.get("side")).toLowerCase(Locale.ROOT);
                if (date == null || quantity == null || quantity <= 0 || price == null || side.isBlank()) {
                    return List.of();
                }
                events.add(Event.trade(date, index++, side, quantity, price));
            }
        }
        if (corporateActions != null) {
            for (Map<String, Object> action : corporateActions) {
                if (!key.equals(text(action.get("symbol")).toUpperCase(Locale.ROOT))) continue;
                String date = date(action.get("date"));
                String type = text(action.get("type")).toUpperCase(Locale.ROOT);
                Double ratio = number(action.get("ratio"));
                if (date == null || ratio == null || ratio <= 0) continue;
                if (!"SPLIT".equals(type) && !"BONUS".equals(type)) continue;
                events.add(Event.action(date, index++, type, ratio));
            }
        }
        events.sort(Comparator
                .comparing((Event event) -> event.date)
                .thenComparingInt(event -> event.order)
                .thenComparingInt(event -> event.index));

        List<Lot> lots = new ArrayList<>();
        LocalDate asOfDate = date(asOf) == null ? null : LocalDate.parse(date(asOf));
        for (Event event : events) {
            if (asOfDate != null && event.date.isAfter(asOfDate)) continue;
            if (event.action) {
                if ("SPLIT".equals(event.type)) {
                    for (Lot lot : lots) {
                        lot.quantity *= event.ratio;
                        lot.price /= event.ratio;
                    }
                } else {
                    double open = lots.stream().mapToDouble(lot -> lot.quantity).sum();
                    double bonus = open * event.ratio;
                    if (bonus > QTY_EPS) {
                        lots.add(new Lot(bonus, 0, event.date.toString()));
                    }
                }
                continue;
            }
            if ("buy".equals(event.side)) {
                lots.add(new Lot(event.quantity, event.price, event.date.toString()));
                continue;
            }
            double left = event.quantity;
            while (left > QTY_EPS && !lots.isEmpty()) {
                Lot lot = lots.get(0);
                double take = Math.min(lot.quantity, left);
                lot.quantity -= take;
                left -= take;
                if (lot.quantity <= QTY_EPS) lots.remove(0);
            }
            if (left > QTY_EPS) return List.of();
        }

        List<Map<String, Object>> kept = new ArrayList<>();
        double held = 0;
        for (Lot lot : lots) {
            if (lot.quantity <= QTY_EPS) continue;
            held += lot.quantity;
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("symbol", key);
            row.put("quantity", lot.quantity);
            row.put("price", lot.price);
            row.put("acquiredOn", lot.acquiredOn);
            kept.add(row);
        }
        if (expectedQuantity != null && Math.abs(held - expectedQuantity) > QTY_EPS) return List.of();
        return kept;
    }

    private static String text(Object value) {
        return value == null ? "" : String.valueOf(value).trim();
    }

    private static String date(Object value) {
        String text = text(value);
        if (text.length() >= 10 && text.substring(0, 10).matches("\\d{4}-\\d{2}-\\d{2}")) {
            return text.substring(0, 10);
        }
        return null;
    }

    private static Double number(Object value) {
        if (value instanceof Number number) return number.doubleValue();
        if (value == null) return null;
        try {
            return Double.parseDouble(String.valueOf(value).trim());
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    private static final class Lot {
        double quantity;
        double price;
        final String acquiredOn;

        Lot(double quantity, double price, String acquiredOn) {
            this.quantity = quantity;
            this.price = price;
            this.acquiredOn = acquiredOn;
        }
    }

    private static final class Event {
        final LocalDate date;
        final int order;
        final int index;
        final boolean action;
        final String side;
        final String type;
        final double quantity;
        final double price;
        final double ratio;

        private Event(LocalDate date, int order, int index, boolean action, String side, String type,
                      double quantity, double price, double ratio) {
            this.date = date;
            this.order = order;
            this.index = index;
            this.action = action;
            this.side = side;
            this.type = type;
            this.quantity = quantity;
            this.price = price;
            this.ratio = ratio;
        }

        static Event trade(String date, int index, String side, double quantity, double price) {
            return new Event(LocalDate.parse(date), 1, index, false, side, "", quantity, price, 0);
        }

        static Event action(String date, int index, String type, double ratio) {
            return new Event(LocalDate.parse(date), 0, index, true, "", type, 0, 0, ratio);
        }
    }
}

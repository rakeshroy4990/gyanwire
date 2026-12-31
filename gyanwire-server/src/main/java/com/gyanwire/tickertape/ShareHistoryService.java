package com.gyanwire.tickertape;

import com.gyanwire.research.ResearchException;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class ShareHistoryService {

    private static final double QTY_EPS = 1e-9;
    private static final Duration SETTLEMENT_WINDOW = Duration.ofDays(10);

    private final ShareHistoryStore store;
    private final ShareHoldingsReader reader;
    private final ShareFillsReader fills;

    public ShareHistoryService(ShareHistoryStore store, ShareHoldingsReader reader, ShareFillsReader fills) {
        this.store = store;
        this.reader = reader;
        this.fills = fills;
    }

    @EventListener
    public void onBookRefresh(ShareBookRefreshedEvent event) {
        if (event == null) return;
        recordRefresh(event.userId(), event.broker(), event.previousPayload(), event.payloadJson(), event.fetchedAt());
    }

    public void recordRefresh(UUID userId, String broker, String previousPayload, String nextPayload, Instant recordedAt) {
        if (userId == null || broker == null || broker.isBlank()) return;
        Instant at = recordedAt == null ? Instant.now() : recordedAt;
        List<ShareFillsReader.Fill> bookFills = "kite".equalsIgnoreCase(broker) ? fills.read(nextPayload) : List.of();
        Set<String> usedFills = new HashSet<>();

        ShareHoldingsReader.Book previous = previousPayload == null || previousPayload.isBlank()
                ? null
                : reader.read(broker, previousPayload);
        ShareHoldingsReader.Book next = reader.read(broker, nextPayload);

        Set<String> renamed = new HashSet<>();
        if (previous != null && previous.readable() && next.readable()) {
            List<ShareHoldingsDiff.Trade> changes = withoutRenames(
                    ShareHoldingsDiff.changes(previous.holdings(), next.holdings()),
                    previous.holdings(),
                    next.holdings(),
                    renamed
            );
            for (ShareHoldingsDiff.Trade trade : changes) {
                ShareHoldingsDiff.Trade priced = priceFromFills(
                        userId,
                        broker,
                        trade,
                        previous.holdings().get(trade.symbol()),
                        bookFills,
                        usedFills
                );
                if (priced.price() != null && store.fillBlank(userId, broker, priced)) continue;
                if (alreadyRecorded(userId, broker, priced, at, previous.holdings().get(trade.symbol()))) continue;
                store.save(userId, broker, priced, at);
            }
        }

        Map<String, ShareHoldingsDiff.Holding> averages = previous != null && previous.readable()
                ? previous.holdings()
                : Map.of();
        for (FillGroup group : groupFills(unused(bookFills, usedFills)).values()) {
            if (renamed.contains(group.symbol)) continue;
            ShareHoldingsDiff.Trade trade = group.asTrade(averages.get(group.symbol));
            if (trade.price() != null && store.fillBlank(userId, broker, trade)) continue;
            if (trade.price() != null && store.fillInferred(userId, broker, trade)) continue;
            ShareHoldingsDiff.Holding held = previous != null && previous.readable()
                    ? previous.holdings().get(group.symbol)
                    : null;
            if (alreadyRecorded(userId, broker, trade, at, held)) continue;
            store.save(userId, broker, trade, at);
        }
    }

    public List<Map<String, Object>> list(UUID userId, String broker, String symbol) {
        if (userId == null) {
            throw new ResearchException("Sign in to see share history.", "AUTH_UNAUTHORIZED", 401);
        }
        String ticker = symbol == null || symbol.isBlank() ? null : symbol.trim().toUpperCase(Locale.ROOT);
        if (ticker != null && !ticker.matches("^[A-Z0-9][A-Z0-9.\\-]{0,14}$")) {
            throw new ResearchException("Send a valid share symbol.", "VALIDATION_ERROR", 400);
        }
        List<Map<String, Object>> rows = new ArrayList<>();
        for (ShareHistoryStore.Event event : store.list(userId, broker, ticker)) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("symbol", event.symbol());
            row.put("side", event.side());
            row.put("quantity", event.quantity());
            row.put("price", event.price());
            row.put("priceBasis", event.price() == null ? "unknown" : (event.sourceId() != null && !event.sourceId().isBlank() ? "fill" : "estimated"));
            row.put("pnl", event.pnl());
            row.put("recordedAt", event.recordedAt() == null ? null : event.recordedAt().toString());
            rows.add(row);
        }
        return rows;
    }

    private ShareHoldingsDiff.Trade priceFromFills(
            UUID userId,
            String broker,
            ShareHoldingsDiff.Trade trade,
            ShareHoldingsDiff.Holding oldRow,
            List<ShareFillsReader.Fill> bookFills,
            Set<String> usedFills
    ) {
        FillGroup group = match(userId, broker, trade, bookFills, usedFills);
        if (group == null) {
            if ("sell".equals(trade.side())) {
                Double average = oldRow == null ? null : oldRow.averagePrice();
                return new ShareHoldingsDiff.Trade(trade.symbol(), "sell", trade.quantity(), null, null, "", average);
            }
            return trade;
        }
        return group.asTrade(oldRow, trade.quantity());
    }

    private FillGroup match(
            UUID userId,
            String broker,
            ShareHoldingsDiff.Trade trade,
            List<ShareFillsReader.Fill> bookFills,
            Set<String> usedFills
    ) {
        FillGroup group = new FillGroup(trade.symbol(), trade.side());
        List<ShareFillsReader.Fill> candidates = new ArrayList<>();
        for (ShareFillsReader.Fill fill : bookFills) {
            if (!trade.symbol().equals(fill.symbol()) || !trade.side().equals(fill.side())) continue;
            if (usedFills.contains(fill.sourceId())) continue;
            if (fillAlreadyRecorded(userId, broker, fill)) {
                usedFills.add(fill.sourceId());
                continue;
            }
            candidates.add(fill);
            group.add(fill);
        }
        if (group.quantity <= QTY_EPS) return null;
        if (Math.abs(group.quantity - trade.quantity()) > QTY_EPS) {
            for (ShareFillsReader.Fill fill : candidates) usedFills.add(fill.sourceId());
            return null;
        }
        for (ShareFillsReader.Fill fill : candidates) usedFills.add(fill.sourceId());
        return group;
    }

    private static List<ShareFillsReader.Fill> unused(List<ShareFillsReader.Fill> bookFills, Set<String> usedFills) {
        List<ShareFillsReader.Fill> left = new ArrayList<>();
        for (ShareFillsReader.Fill fill : bookFills) {
            if (!usedFills.contains(fill.sourceId())) left.add(fill);
        }
        return left;
    }

    private List<ShareHoldingsDiff.Trade> withoutRenames(
            List<ShareHoldingsDiff.Trade> trades,
            Map<String, ShareHoldingsDiff.Holding> previous,
            Map<String, ShareHoldingsDiff.Holding> next,
            Set<String> renamed
    ) {
        Set<String> drop = new HashSet<>();
        for (ShareHoldingsDiff.Trade sell : trades) {
            if (!"sell".equals(sell.side())) continue;
            ShareHoldingsDiff.Holding oldRow = previous.get(sell.symbol());
            if (oldRow == null || oldRow.isin() == null || oldRow.isin().isBlank()) continue;
            if (next.containsKey(sell.symbol())) continue;
            for (ShareHoldingsDiff.Trade buy : trades) {
                if (!"buy".equals(buy.side())) continue;
                ShareHoldingsDiff.Holding newRow = next.get(buy.symbol());
                if (newRow == null || newRow.isin() == null || newRow.isin().isBlank()) continue;
                if (!oldRow.isin().equalsIgnoreCase(newRow.isin())) continue;
                if (Math.abs(sell.quantity() - buy.quantity()) > QTY_EPS) continue;
                drop.add(sell.symbol() + "|sell");
                drop.add(buy.symbol() + "|buy");
                renamed.add(sell.symbol());
                renamed.add(buy.symbol());
            }
        }
        if (drop.isEmpty()) return trades;
        List<ShareHoldingsDiff.Trade> kept = new ArrayList<>();
        for (ShareHoldingsDiff.Trade trade : trades) {
            if (!drop.contains(trade.symbol() + "|" + trade.side())) kept.add(trade);
        }
        return kept;
    }

    private boolean alreadyRecorded(
            UUID userId,
            String broker,
            ShareHoldingsDiff.Trade trade,
            Instant at,
            ShareHoldingsDiff.Holding previous
    ) {
        String incomingId = trade.sourceId() == null ? "" : trade.sourceId();
        double heldBefore = previous == null ? 0 : previous.quantity();
        double recorded = netRecorded(userId, broker, trade.symbol());
        for (ShareHistoryStore.Event event : store.list(userId, broker, trade.symbol())) {
            if (!trade.side().equals(event.side())) continue;
            if (Math.abs(trade.quantity() - event.quantity()) > QTY_EPS) continue;
            String existingId = event.sourceId() == null ? "" : event.sourceId();
            if (sourceIdsOverlap(incomingId, existingId)) {
                return true;
            }
            if (trade.price() != null && event.price() != null && Math.abs(trade.price() - event.price()) < 1e-6) {
                if (incomingId.isBlank() || existingId.isBlank() || sourceIdsOverlap(incomingId, existingId)) {
                    return true;
                }
            }
            // A fill can settle once: only while recorded shares are still ahead of the previous book.
            if (incomingId.isBlank() && !existingId.isBlank() && recorded > heldBefore + QTY_EPS
                    && settlesRecentFill(trade, event, at)) {
                return true;
            }
        }
        return false;
    }

    /** Kite rounds average_price, so a T+1 row can miss its trade-day fill price by a few paise. */
    private static boolean settlesRecentFill(ShareHoldingsDiff.Trade trade, ShareHistoryStore.Event event, Instant at) {
        if (trade.price() == null || event.price() == null || event.recordedAt() == null || at == null) return false;
        if (event.recordedAt().isAfter(at) || event.recordedAt().isBefore(at.minus(SETTLEMENT_WINDOW))) return false;
        return Math.abs(trade.price() - event.price()) <= 0.01;
    }

    private double netRecorded(UUID userId, String broker, String symbol) {
        double net = 0;
        for (ShareHistoryStore.Event event : store.list(userId, broker, symbol)) {
            if ("buy".equals(event.side())) net += event.quantity();
            else if ("sell".equals(event.side())) net -= event.quantity();
        }
        return net;
    }

    private boolean fillAlreadyRecorded(UUID userId, String broker, ShareFillsReader.Fill fill) {
        if (fill == null || fill.sourceId() == null || fill.sourceId().isBlank()) return false;
        for (ShareHistoryStore.Event event : store.list(userId, broker, fill.symbol())) {
            if (sourceIdsOverlap(fill.sourceId(), event.sourceId())) return true;
        }
        return false;
    }

    static boolean sourceIdsOverlap(String left, String right) {
        if (left == null || right == null || left.isBlank() || right.isBlank()) return false;
        if (left.equals(right)) return true;
        for (String a : left.split(",")) {
            for (String b : right.split(",")) {
                if (fillKeysOverlap(a.trim(), b.trim())) return true;
            }
        }
        return false;
    }

    private static boolean fillKeysOverlap(String left, String right) {
        if (left.isBlank() || right.isBlank()) return false;
        if (left.equals(right)) return true;
        FillKey a = FillKey.parse(left);
        FillKey b = FillKey.parse(right);
        if (bareIdMatches(left, a, b) || bareIdMatches(right, b, a)) return true;
        if (!a.tradeId.isBlank() && a.tradeId.equals(b.tradeId)) return true;
        if (a.orderId.isBlank() || !a.orderId.equals(b.orderId)) return false;
        if (!a.tradeId.isBlank() && !b.tradeId.isBlank() && !a.tradeId.equals(b.tradeId)) return false;
        if (!a.quantity.isBlank() && !b.quantity.isBlank() && !a.quantity.equals(b.quantity)) return false;
        if (!a.stamp.isBlank() && !b.stamp.isBlank() && !a.stamp.equals(b.stamp)) return false;
        return true;
    }

    private static boolean bareIdMatches(String raw, FillKey parsed, FillKey other) {
        if (!parsed.orderId.isBlank() || !parsed.stamp.isBlank() || !parsed.quantity.isBlank()) return false;
        if (parsed.tradeId.isBlank()) return false;
        return parsed.tradeId.equals(other.tradeId)
                || parsed.tradeId.equals(other.orderId)
                || raw.equals(other.tradeId)
                || raw.equals(other.orderId);
    }

    private record FillKey(String tradeId, String orderId, String stamp, String quantity, String price) {
        static FillKey parse(String token) {
            String[] parts = token.split("\\|", -1);
            if (parts.length == 5 && ("buy".equals(parts[1]) || "sell".equals(parts[1]))) {
                return new FillKey("", "", parts[4], parts[2], parts[3]);
            }
            if (parts.length == 5) {
                return new FillKey(parts[0], parts[1], parts[2], parts[3], parts[4]);
            }
            if (parts.length == 4) {
                return new FillKey("", parts[0], parts[1], parts[2], parts[3]);
            }
            return new FillKey(token, "", "", "", "");
        }
    }

    private static Map<String, FillGroup> groupFills(List<ShareFillsReader.Fill> bookFills) {
        Map<String, FillGroup> groups = new LinkedHashMap<>();
        for (ShareFillsReader.Fill fill : bookFills) {
            String key = fill.symbol() + "|" + fill.side();
            groups.computeIfAbsent(key, ignored -> new FillGroup(fill.symbol(), fill.side())).add(fill);
        }
        return groups;
    }

    private static final class FillGroup {
        final String symbol;
        final String side;
        final List<String> sourceIds = new ArrayList<>();
        double quantity;
        double value;
        boolean priced = true;

        FillGroup(String symbol, String side) {
            this.symbol = symbol;
            this.side = side;
        }

        void add(ShareFillsReader.Fill fill) {
            sourceIds.add(fill.sourceId());
            quantity += fill.quantity();
            if (fill.price() == null || !Double.isFinite(fill.price())) priced = false;
            else value += fill.quantity() * fill.price();
        }

        Double price() {
            if (!priced || quantity <= QTY_EPS) return null;
            return value / quantity;
        }

        String sourceId() {
            return String.join(",", sourceIds);
        }

        ShareHoldingsDiff.Trade asTrade(ShareHoldingsDiff.Holding oldRow) {
            return asTrade(oldRow, quantity);
        }

        ShareHoldingsDiff.Trade asTrade(ShareHoldingsDiff.Holding oldRow, double recordedQty) {
            Double price = price();
            Double pnl = null;
            Double average = oldRow == null ? null : oldRow.averagePrice();
            if ("sell".equals(side) && average != null && price != null) {
                pnl = roundPaise((price - average) * recordedQty);
            }
            return new ShareHoldingsDiff.Trade(symbol, side, recordedQty, price, pnl, sourceId(), average);
        }
    }

    static Double roundPaise(double value) {
        if (!Double.isFinite(value)) return null;
        return Math.round(value * 100.0) / 100.0;
    }
}

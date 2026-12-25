package com.gyanwire.tickertape;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Repository
public class JdbcShareHistoryStore implements ShareHistoryStore {

    private static final double QTY_EPS = 1e-9;

    private final JdbcTemplate jdbc;

    public JdbcShareHistoryStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void save(UUID userId, String broker, ShareHoldingsDiff.Trade trade, Instant recordedAt) {
        jdbc.update("""
                INSERT INTO share_history_events
                    (user_id, broker, symbol, side, quantity, price, pnl, recorded_at, source_id, average_price)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                userId,
                broker,
                trade.symbol(),
                trade.side(),
                trade.quantity(),
                trade.price(),
                trade.pnl(),
                Timestamp.from(recordedAt == null ? Instant.now() : recordedAt),
                trade.sourceId() == null ? "" : trade.sourceId(),
                trade.averagePrice());
    }

    @Override
    public boolean fillBlank(UUID userId, String broker, ShareHoldingsDiff.Trade trade) {
        if (trade == null || trade.price() == null) return false;
        List<Event> blanks = jdbc.query("""
                SELECT user_id, broker, symbol, side, quantity, price, pnl, recorded_at, source_id, average_price
                FROM share_history_events
                WHERE user_id = ? AND broker = ? AND symbol = ? AND side = ? AND price IS NULL
                ORDER BY recorded_at DESC, id DESC
                """, this::map, userId, broker, trade.symbol(), trade.side());
        for (Event event : blanks) {
            if (Math.abs(event.quantity() - trade.quantity()) > QTY_EPS) continue;
            Double pnl = trade.pnl();
            Double average = event.averagePrice() != null ? event.averagePrice() : trade.averagePrice();
            if (pnl == null && "sell".equals(trade.side()) && average != null) {
                pnl = ShareHistoryService.roundPaise((trade.price() - average) * trade.quantity());
            }
            int updated = jdbc.update("""
                    UPDATE share_history_events
                    SET price = ?, pnl = ?, source_id = ?, average_price = COALESCE(average_price, ?)
                    WHERE user_id = ? AND broker = ? AND symbol = ? AND side = ?
                      AND quantity = ? AND price IS NULL AND recorded_at = ?
                    """,
                    trade.price(),
                    pnl,
                    trade.sourceId() == null ? "" : trade.sourceId(),
                    average,
                    userId,
                    broker,
                    trade.symbol(),
                    trade.side(),
                    event.quantity(),
                    Timestamp.from(event.recordedAt()));
            if (updated > 0) return true;
        }
        return false;
    }

    @Override
    public boolean fillInferred(UUID userId, String broker, ShareHoldingsDiff.Trade trade) {
        if (trade == null || trade.price() == null) return false;
        List<Event> inferred = jdbc.query("""
                SELECT user_id, broker, symbol, side, quantity, price, pnl, recorded_at, source_id, average_price
                FROM share_history_events
                WHERE user_id = ? AND broker = ? AND symbol = ? AND side = ? AND source_id = ''
                ORDER BY recorded_at DESC, id DESC
                """, this::map, userId, broker, trade.symbol(), trade.side());
        for (Event event : inferred) {
            if (Math.abs(event.quantity() - trade.quantity()) > QTY_EPS) continue;
            Double pnl = trade.pnl();
            Double average = event.averagePrice() != null ? event.averagePrice() : trade.averagePrice();
            if (pnl == null && "sell".equals(trade.side()) && average != null) {
                pnl = ShareHistoryService.roundPaise((trade.price() - average) * trade.quantity());
            }
            int updated = jdbc.update("""
                    UPDATE share_history_events
                    SET price = ?, pnl = ?, source_id = ?, average_price = COALESCE(average_price, ?)
                    WHERE user_id = ? AND broker = ? AND symbol = ? AND side = ?
                      AND quantity = ? AND source_id = '' AND recorded_at = ?
                    """,
                    trade.price(),
                    pnl,
                    trade.sourceId() == null ? "" : trade.sourceId(),
                    average,
                    userId,
                    broker,
                    trade.symbol(),
                    trade.side(),
                    event.quantity(),
                    Timestamp.from(event.recordedAt()));
            if (updated > 0) return true;
        }
        return false;
    }

    @Override
    public List<Event> list(UUID userId, String broker, String symbol) {
        if (symbol == null || symbol.isBlank()) {
            return jdbc.query("""
                    SELECT user_id, broker, symbol, side, quantity, price, pnl, recorded_at, source_id, average_price
                    FROM share_history_events
                    WHERE user_id = ? AND broker = ?
                    ORDER BY recorded_at DESC, id DESC
                    """, this::map, userId, broker);
        }
        return jdbc.query("""
                SELECT user_id, broker, symbol, side, quantity, price, pnl, recorded_at, source_id, average_price
                FROM share_history_events
                WHERE user_id = ? AND broker = ? AND symbol = ?
                ORDER BY recorded_at DESC, id DESC
                """, this::map, userId, broker, symbol);
    }

    private Event map(java.sql.ResultSet rs, int row) throws java.sql.SQLException {
        double price = rs.getDouble("price");
        Double priceValue = rs.wasNull() ? null : price;
        double pnl = rs.getDouble("pnl");
        Double pnlValue = rs.wasNull() ? null : pnl;
        double average = rs.getDouble("average_price");
        Double averageValue = rs.wasNull() ? null : average;
        return new Event(
                rs.getObject("user_id", UUID.class),
                rs.getString("broker"),
                rs.getString("symbol"),
                rs.getString("side"),
                rs.getDouble("quantity"),
                priceValue,
                pnlValue,
                rs.getTimestamp("recorded_at").toInstant(),
                rs.getString("source_id"),
                averageValue
        );
    }
}

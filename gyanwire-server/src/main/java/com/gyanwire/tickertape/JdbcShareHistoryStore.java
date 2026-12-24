package com.gyanwire.tickertape;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Repository
public class JdbcShareHistoryStore implements ShareHistoryStore {

    private final JdbcTemplate jdbc;

    public JdbcShareHistoryStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void save(UUID userId, String broker, ShareHoldingsDiff.Trade trade, Instant recordedAt) {
        jdbc.update("""
                INSERT INTO share_history_events
                    (user_id, broker, symbol, side, quantity, price, pnl, recorded_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                userId,
                broker,
                trade.symbol(),
                trade.side(),
                trade.quantity(),
                trade.price(),
                trade.pnl(),
                Timestamp.from(recordedAt == null ? Instant.now() : recordedAt));
    }

    @Override
    public List<Event> list(UUID userId, String broker, String symbol) {
        if (symbol == null || symbol.isBlank()) {
            return jdbc.query("""
                    SELECT user_id, broker, symbol, side, quantity, price, pnl, recorded_at
                    FROM share_history_events
                    WHERE user_id = ? AND broker = ?
                    ORDER BY recorded_at DESC, id DESC
                    """, this::map, userId, broker);
        }
        return jdbc.query("""
                SELECT user_id, broker, symbol, side, quantity, price, pnl, recorded_at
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
        return new Event(
                rs.getObject("user_id", UUID.class),
                rs.getString("broker"),
                rs.getString("symbol"),
                rs.getString("side"),
                rs.getDouble("quantity"),
                priceValue,
                pnlValue,
                rs.getTimestamp("recorded_at").toInstant()
        );
    }
}

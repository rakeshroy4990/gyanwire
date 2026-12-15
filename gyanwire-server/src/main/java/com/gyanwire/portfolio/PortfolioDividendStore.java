package com.gyanwire.portfolio;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Repository
public class PortfolioDividendStore {

    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() {};

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;

    public PortfolioDividendStore(JdbcTemplate jdbc, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.mapper = mapper;
    }

    public Optional<Map<String, Object>> load(UUID userId, String broker) {
        if (userId == null || broker == null || broker.isBlank()) return Optional.empty();
        try {
            List<String> rows = jdbc.query(
                    """
                    SELECT payload::text
                    FROM portfolio_dividends
                    WHERE user_id = ? AND broker = ?
                    """,
                    (rs, row) -> rs.getString(1),
                    userId,
                    broker
            );
            if (rows.isEmpty() || rows.get(0) == null || rows.get(0).isBlank()) return Optional.empty();
            Map<String, Object> body = mapper.readValue(rows.get(0), MAP);
            return body == null ? Optional.empty() : Optional.of(body);
        } catch (Exception ignored) {
            return Optional.empty();
        }
    }

    public void save(UUID userId, String broker, Map<String, Object> payload) {
        if (userId == null || broker == null || broker.isBlank() || payload == null) return;
        try {
            jdbc.update(
                    """
                    INSERT INTO portfolio_dividends (user_id, broker, payload, updated_at)
                    VALUES (?, ?, ?::jsonb, now())
                    ON CONFLICT (user_id, broker) DO UPDATE SET
                        payload = EXCLUDED.payload,
                        updated_at = now()
                    """,
                    userId,
                    broker,
                    mapper.writeValueAsString(payload)
            );
        } catch (Exception ignored) {
            // A cache write must not break the page.
        }
    }

    /** Empty payload used when nothing has been saved yet. */
    public static Map<String, Object> emptyPayload() {
        Map<String, Object> empty = new LinkedHashMap<>();
        empty.put("dividends", Map.of());
        empty.put("dividendPerShare", Map.of());
        empty.put("dividendYields", Map.of());
        empty.put("quoted", Map.of());
        empty.put("names", Map.of());
        empty.put("lastDividends", Map.of());
        empty.put("events", List.of());
        empty.put("totalYearly", 0);
        return empty;
    }
}

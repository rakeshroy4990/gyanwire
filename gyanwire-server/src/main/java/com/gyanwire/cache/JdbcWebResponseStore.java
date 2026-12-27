package com.gyanwire.cache;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.time.Duration;
import java.time.Instant;
import java.sql.Timestamp;

@Repository
public class JdbcWebResponseStore implements WebResponseStore {

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;

    public JdbcWebResponseStore(JdbcTemplate jdbc, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.mapper = mapper;
    }

    @Override
    public void remember(String key, Object payload) {
        if (key == null || key.isBlank() || payload == null) return;
        try {
            jdbc.update("""
                    INSERT INTO web_response_cache (cache_key, payload, fetched_at)
                    VALUES (?, ?::jsonb, now())
                    ON CONFLICT (cache_key) DO UPDATE SET
                        payload = EXCLUDED.payload,
                        fetched_at = now()
                    """, key, mapper.writeValueAsString(payload));
        } catch (Exception ignored) {
            // A cache write must not fail the live response.
        }
    }

    @Override
    public <T> Optional<T> recall(String key, TypeReference<T> type) {
        return recallSince(key, type, null);
    }

    @Override
    public <T> Optional<T> recallFresh(String key, TypeReference<T> type, Duration maxAge) {
        return recallSince(key, type, Timestamp.from(Instant.now().minus(maxAge)));
    }

    private <T> Optional<T> recallSince(String key, TypeReference<T> type, Timestamp cutoff) {
        if (key == null || key.isBlank() || type == null) return Optional.empty();
        try {
            String sql = "SELECT payload::text FROM web_response_cache WHERE cache_key = ?";
            List<String> rows = cutoff == null ? jdbc.query(sql, (rs, row) -> rs.getString(1), key)
                    : jdbc.query(sql + " AND fetched_at >= ?", (rs, row) -> rs.getString(1), key, cutoff);
            if (rows.isEmpty() || rows.get(0) == null || rows.get(0).isBlank()) return Optional.empty();
            T body = mapper.readValue(rows.get(0), type);
            return body == null ? Optional.empty() : Optional.of(body);
        } catch (Exception ignored) {
            return Optional.empty();
        }
    }
}

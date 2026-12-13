package com.gyanwire.cache;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class JdbcWebResponseStoreTest {

    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final JdbcWebResponseStore store = new JdbcWebResponseStore(jdbc, new ObjectMapper());

    @Test
    void writesTheResponseAndReadsItBack() {
        store.remember("/api/stocks/fundamentals?symbol=CAMS", Map.of("price", 3200));

        verify(jdbc).update(contains("web_response_cache"), eq("/api/stocks/fundamentals?symbol=CAMS"), contains("3200"));

        when(jdbc.query(anyString(), any(RowMapper.class), eq("/api/stocks/fundamentals?symbol=CAMS")))
                .thenReturn(List.of("{\"price\":3200,\"sector\":\"Finance\"}"));

        Optional<Map<String, Object>> row = store.recall(
                "/api/stocks/fundamentals?symbol=CAMS",
                new TypeReference<>() {});

        assertThat(row).isPresent();
        assertThat(row.get().get("sector")).isEqualTo("Finance");
    }

    @Test
    void aDatabaseMissDoesNotThrow() {
        when(jdbc.update(anyString(), any(), any())).thenThrow(new DataAccessResourceFailureException("down"));
        when(jdbc.query(anyString(), any(RowMapper.class), any())).thenThrow(new DataAccessResourceFailureException("down"));

        assertThatCode(() -> store.remember("k", Map.of("a", 1))).doesNotThrowAnyException();
        assertThat(store.recall("k", new TypeReference<Map<String, Object>>() {})).isEmpty();
    }
}

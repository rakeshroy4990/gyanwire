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
    void honoursRequestedIndustryCacheLimitAndUsesParameterizedTaxonomy() {
        when(jdbc.query(contains("lower(btrim(payload->>'industry'))"), any(RowMapper.class),
                eq("basic materials"), eq("specialty chemicals"), eq(500))).thenReturn(List.of("A", "B"));
        assertThat(store.comparableFundamentalSymbols(" Basic Materials ", "Specialty Chemicals", 500)).containsExactly("A", "B");
        assertThat(store.comparableFundamentalSymbols("Basic Materials", "", 100)).isEmpty();
        verify(jdbc).query(contains("ORDER BY fetched_at DESC"), any(RowMapper.class),
                eq("basic materials"), eq("specialty chemicals"), eq(500));
    }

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
    void bseValuationPeersRespectRequestedLimitAndRejectMismatchedCacheIdentity() {
        String payload="{\"symbol\":\"FIX.BO\",\"isin\":\"INE123A01012\",\"bseCode\":\"500001\",\"source\":\"YAHOO_LIVE_FUNDAMENTALS\",\"pb\":2}";
        var row=Map.<String,Object>of("symbol","FIX","isin","INE123A01012","bseCode","500001","listingId",1L,"payload",payload);
        var wrong=new java.util.LinkedHashMap<>(row);wrong.put("isin","INE999A01012");
        when(jdbc.queryForList(contains("NOT EXISTS (SELECT 1 FROM market_listing n"),eq("basic materials"),eq("steel"),eq(100)))
                .thenReturn(List.of(row,wrong));
        var result=store.comparableBseValuations(" Basic Materials ","Steel",100);
        assertThat(result).hasSize(1);
        assertThat(result.get(0)).containsEntry("issuerSymbol","FIX.BO").containsEntry("valuationOnly",true)
                .containsEntry("exchange","BSE").doesNotContainKey("payload");
        verify(jdbc).queryForList(contains("p.bse_code=c.payload->>'bseCode'"),eq("basic materials"),eq("steel"),eq(100));
    }

    @Test
    void bseDirectoryLookupIsBoundedAndRequiresBothClassifications() {
        var candidate=Map.<String,Object>of("symbol","A","listingId",1L,"isin","INE123A01012","bseCode","500001");
        when(jdbc.queryForList(contains("lower(btrim(p.industry))"),eq("basic materials"),eq("steel"),eq(20)))
                .thenReturn(List.of(candidate));
        assertThat(store.bseValuationCandidates(" Basic Materials ","Steel",100)).containsExactly(candidate);
        assertThat(store.bseValuationCandidates("Basic Materials","",100)).isEmpty();
        verify(jdbc).queryForList(contains("NOT EXISTS (SELECT 1 FROM market_listing n"),eq("basic materials"),eq("steel"),eq(20));
    }

    @Test
    void monthlyValuationStorageUsesMonotonicUpsertAndBoundedRange() {
        String prefix="/api/analytics/valuation-history?issuer=INE123A01012:FIX&month=";
        String key=prefix+"2026-12:pb";
        store.rememberValuationMonth(key, Map.of("value", 2.5, "observedAt", "2026-12-29T09:00:00Z"));
        verify(jdbc).update(contains("WHERE (web_response_cache.payload->>'observedAt') < (EXCLUDED.payload->>'observedAt')"),
                eq(key), contains("2026-12-29T09:00:00Z"));
        when(jdbc.query(contains("LIMIT 180"), any(RowMapper.class), eq(prefix+"2021-12"), eq(prefix+"2027-01")))
                .thenReturn(List.of("{\"value\":2.5}", "invalid", "{\"value\":3.5}"));
        assertThat(store.valuationMonths(prefix+"2021-12",prefix+"2027-01"))
                .containsExactly(Map.of("value",2.5),Map.of("value",3.5));
        verify(jdbc).query(contains("cache_key >= ? AND cache_key < ?"), any(RowMapper.class),
                eq(prefix+"2021-12"),eq(prefix+"2027-01"));
    }

    @Test
    void aDatabaseMissDoesNotThrow() {
        when(jdbc.update(anyString(), any(), any())).thenThrow(new DataAccessResourceFailureException("down"));
        when(jdbc.query(anyString(), any(RowMapper.class), any())).thenThrow(new DataAccessResourceFailureException("down"));

        assertThatCode(() -> store.remember("k", Map.of("a", 1))).doesNotThrowAnyException();
        assertThat(store.recall("k", new TypeReference<Map<String, Object>>() {})).isEmpty();
    }
}

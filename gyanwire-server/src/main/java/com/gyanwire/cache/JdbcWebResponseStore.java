package com.gyanwire.cache;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Map;
import java.util.ArrayList;
import java.util.Optional;
import java.util.Objects;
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

    @Override
    public List<String> comparableFundamentalSymbols(String sector, String industry, int limit) {
        if (sector == null || sector.isBlank() || industry == null || industry.isBlank() || limit <= 0) return List.of();
        String prefix = "/api/analytics/fundamentals?symbol=";
        try {
            return jdbc.query("""
                    SELECT cache_key FROM web_response_cache
                    WHERE cache_key LIKE '/api/analytics/fundamentals?symbol=%'
                      AND cache_key NOT LIKE '/api/analytics/fundamentals?symbol=BSE:%'
                      AND lower(btrim(payload->>'sector')) = ?
                      AND lower(btrim(payload->>'industry')) = ?
                    ORDER BY fetched_at DESC, cache_key LIMIT ?
                    """, (rs, row) -> rs.getString(1).substring(prefix.length()),
                    sector.trim().toLowerCase(java.util.Locale.ROOT), industry.trim().toLowerCase(java.util.Locale.ROOT), Math.min(limit, 100));
        } catch (RuntimeException ignored) {
            return List.of();
        }
    }

    @Override
    public List<Map<String,Object>> comparableBseValuations(String sector,String industry,int limit) {
        if (sector==null || sector.isBlank() || industry==null || industry.isBlank() || limit<=0) return List.of();
        try {
            var rows=jdbc.queryForList("""
                SELECT p.id AS "listingId",p.symbol,p.isin,p.status,p.company AS "companyName",
                       p.bse_code AS "bseCode",c.payload::text AS payload
                FROM web_response_cache c
                JOIN market_listing p ON p.venue='BSE' AND p.isin=c.payload->>'isin'
                  AND p.bse_code=c.payload->>'bseCode' AND p.symbol||'.BO'=c.payload->>'symbol'
                  AND c.cache_key='/api/analytics/fundamentals?symbol=BSE:'||p.bse_code||':'||p.isin||':'||p.symbol||'.BO'
                WHERE c.cache_key LIKE '/api/analytics/fundamentals?symbol=%'
                  AND c.cache_key LIKE '/api/analytics/fundamentals?symbol=BSE:%'
                  AND lower(btrim(c.payload->>'sector'))=? AND lower(btrim(c.payload->>'industry'))=?
                  AND c.payload->>'source'='YAHOO_LIVE_FUNDAMENTALS'
                  AND c.fetched_at>=now()-interval '90 days'
                  AND p.delisted_on IS NULL AND p.status NOT IN ('DELISTED','SUSPENDED')
                  AND NOT EXISTS (SELECT 1 FROM market_listing n WHERE n.isin=p.isin AND n.venue='NSE'
                                  AND n.series='EQ' AND n.delisted_on IS NULL)
                ORDER BY c.fetched_at DESC,c.cache_key LIMIT ?
                """,sector.trim().toLowerCase(java.util.Locale.ROOT),industry.trim().toLowerCase(java.util.Locale.ROOT),Math.min(limit,30));
            var result=new ArrayList<Map<String,Object>>();
            for (var row:rows) {
                try {
                    var facts=mapper.readValue(String.valueOf(row.get("payload")),new TypeReference<Map<String,Object>>() {});
                    String symbol=String.valueOf(row.get("symbol"));
                    if (!Objects.equals(facts.get("symbol"),symbol+".BO") || !Objects.equals(facts.get("isin"),row.get("isin"))
                            || !Objects.equals(facts.get("bseCode"),row.get("bseCode"))
                            || !"YAHOO_LIVE_FUNDAMENTALS".equals(facts.get("source"))) continue;
                    var peer=new java.util.LinkedHashMap<>(row);
                    peer.remove("payload");
                    peer.put("found",true);peer.put("exchange","BSE");peer.put("issuerSymbol",symbol+".BO");
                    peer.put("valuationOnly",true);peer.put("fundamentals",facts);
                    result.add(peer);
                } catch (Exception ignored) { /* malformed snapshot */ }
            }
            return result;
        } catch (RuntimeException ignored) { return List.of(); }
    }

    /** Candidates only: directory taxonomy is not proof of provider comparability. */
    @Override
    public List<Map<String,Object>> bseValuationCandidates(String sector,String industry,int limit) {
        if (sector==null || sector.isBlank() || industry==null || industry.isBlank() || limit<=0) return List.of();
        try {
            return jdbc.queryForList("""
                SELECT p.id AS "listingId",p.symbol,p.isin,p.status,p.company AS "companyName",p.bse_code AS "bseCode"
                FROM market_listing p
                WHERE p.venue='BSE' AND p.delisted_on IS NULL AND p.status NOT IN ('DELISTED','SUSPENDED')
                  AND p.bse_code ~ '^[0-9]{6}$' AND p.isin ~ '^INE[A-Z0-9]{4}01[A-Z0-9]{2}[0-9]$'
                  AND lower(btrim(p.sector))=? AND lower(btrim(p.industry))=?
                  AND NOT EXISTS (SELECT 1 FROM market_listing n WHERE n.isin=p.isin AND n.venue='NSE'
                                  AND n.series='EQ' AND n.delisted_on IS NULL)
                ORDER BY p.last_seen DESC,p.symbol,p.id LIMIT ?
                """,sector.trim().toLowerCase(java.util.Locale.ROOT),industry.trim().toLowerCase(java.util.Locale.ROOT),Math.min(limit,20));
        } catch (RuntimeException ignored) { return List.of(); }
    }

    @Override
    public void rememberValuationMonth(String key, Map<String,Object> observation) {
        try {
            jdbc.update("""
                    INSERT INTO web_response_cache (cache_key,payload,fetched_at)
                    VALUES (?,?::jsonb,now())
                    ON CONFLICT (cache_key) DO UPDATE SET payload=EXCLUDED.payload,fetched_at=now()
                    WHERE (web_response_cache.payload->>'observedAt') < (EXCLUDED.payload->>'observedAt')
                    """,key,mapper.writeValueAsString(observation));
        } catch (Exception ignored) { /* do not block analysis */ }
    }

    @Override
    public List<Map<String,Object>> valuationMonths(String fromKey,String untilKey) {
        try {
            var json=jdbc.query("""
                    SELECT payload::text FROM web_response_cache
                    WHERE cache_key >= ? AND cache_key < ? ORDER BY cache_key DESC LIMIT 180
                    """,(rs,row)->rs.getString(1),fromKey,untilKey);
            var rows=new ArrayList<Map<String,Object>>();
            for (String body:json) {
                try { rows.add(mapper.readValue(body,new TypeReference<Map<String,Object>>() {})); }
                catch (Exception ignored) { /* skip a malformed observation */ }
            }
            return rows;
        } catch (RuntimeException ignored) { return List.of(); }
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

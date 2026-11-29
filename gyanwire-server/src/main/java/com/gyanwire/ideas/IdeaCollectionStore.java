package com.gyanwire.ideas;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Repository
public class IdeaCollectionStore {

    private static final String SUMMARY_SELECT = """
            SELECT c.id, c.news_url, c.title, c.industry, c.signal_type, c.why, c.source,
                   c.created_at, c.updated_at,
                   (SELECT count(*) FROM ideas i
                      JOIN idea_runs r ON r.id = i.run_id
                     WHERE r.user_id = c.user_id AND r.url_hash = c.run_hash) AS idea_count,
                   (SELECT count(*) FROM action_plans p
                     WHERE p.user_id = c.user_id
                       AND p.news_url_hash = c.url_hash
                       AND p.deleted_at IS NULL) AS plan_count,
                   bp.plan_id, bp.plan_label, bp.steps_done, bp.steps_total
            FROM idea_collections c
            LEFT JOIN LATERAL (
                SELECT p.id AS plan_id,
                       p.label AS plan_label,
                       (SELECT count(*) FROM action_plan_steps s
                         WHERE s.plan_id = p.id AND s.done_at IS NOT NULL) AS steps_done,
                       (SELECT count(*) FROM action_plan_steps s
                         WHERE s.plan_id = p.id) AS steps_total
                FROM action_plans p
                WHERE p.user_id = c.user_id
                  AND p.news_url_hash = c.url_hash
                  AND p.deleted_at IS NULL
                ORDER BY (SELECT count(*) FROM action_plan_steps s
                           WHERE s.plan_id = p.id AND s.done_at IS NOT NULL) DESC,
                         p.created_at DESC
                LIMIT 1
            ) bp ON true
            """;

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;

    public IdeaCollectionStore(JdbcTemplate jdbc, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.mapper = mapper;
    }

    public record Saved(UUID id, boolean created) {
    }

    public Saved upsert(
            UUID userId,
            String url,
            String briefHash,
            String runHash,
            String title,
            String industry,
            String signal,
            String why,
            String source
    ) {
        List<UUID> existing = jdbc.query(
                "SELECT id FROM idea_collections WHERE user_id = ? AND url_hash = ?",
                (rs, i) -> rs.getObject("id", UUID.class),
                userId,
                briefHash);
        if (!existing.isEmpty()) {
            UUID id = existing.get(0);
            jdbc.update("""
                    UPDATE idea_collections
                    SET title = CASE WHEN ? = 'Untitled story' THEN title ELSE ? END,
                        industry = COALESCE(NULLIF(?, ''), industry),
                        signal_type = COALESCE(NULLIF(?, ''), signal_type),
                        why = COALESCE(NULLIF(?, ''), why),
                        source = COALESCE(NULLIF(?, ''), source),
                        news_url = ?,
                        run_hash = ?,
                        updated_at = now()
                    WHERE id = ? AND user_id = ?
                    """,
                    title, title, industry, signal, why, source, url, runHash, id, userId);
            return new Saved(id, false);
        }
        UUID id = UUID.randomUUID();
        try {
            jdbc.update("""
                    INSERT INTO idea_collections (
                        id, user_id, news_url, url_hash, run_hash, title, industry, signal_type, why, source
                    ) VALUES (?, ?, ?, ?, ?, ?, NULLIF(?, ''), NULLIF(?, ''), NULLIF(?, ''), NULLIF(?, ''))
                    """,
                    id, userId, url, briefHash, runHash, title, industry, signal, why, source);
            return new Saved(id, true);
        } catch (DuplicateKeyException ex) {
            List<UUID> again = jdbc.query(
                    "SELECT id FROM idea_collections WHERE user_id = ? AND url_hash = ?",
                    (rs, i) -> rs.getObject("id", UUID.class),
                    userId,
                    briefHash);
            if (again.isEmpty()) {
                throw ex;
            }
            return new Saved(again.get(0), false);
        }
    }

    public List<Map<String, Object>> list(UUID userId) {
        return jdbc.query(
                SUMMARY_SELECT + " WHERE c.user_id = ? ORDER BY c.updated_at DESC LIMIT 100",
                (rs, i) -> mapSummary(rs),
                userId);
    }

    public Map<String, Object> findSummary(UUID userId, UUID id) {
        List<Map<String, Object>> rows = jdbc.query(
                SUMMARY_SELECT + " WHERE c.user_id = ? AND c.id = ?",
                (rs, i) -> mapSummary(rs),
                userId,
                id);
        return rows.isEmpty() ? null : rows.get(0);
    }

    public List<Map<String, Object>> listIdeas(UUID userId, UUID collectionId) {
        return jdbc.query("""
                SELECT i.id, i.title, i.why, i.feedback, i.body::text AS body
                FROM ideas i
                JOIN idea_runs r ON r.id = i.run_id
                JOIN idea_collections c ON c.run_hash = r.url_hash AND c.user_id = r.user_id
                WHERE c.id = ? AND c.user_id = ?
                ORDER BY i.score DESC NULLS LAST, i.created_at DESC
                LIMIT 24
                """, (rs, i) -> mapIdea(rs), collectionId, userId);
    }

    public List<Map<String, Object>> listPlans(UUID userId, UUID collectionId) {
        return jdbc.query("""
                SELECT p.id, p.label, p.created_at,
                       (SELECT count(*) FROM action_plan_steps s
                         WHERE s.plan_id = p.id AND s.done_at IS NOT NULL) AS steps_done,
                       (SELECT count(*) FROM action_plan_steps s WHERE s.plan_id = p.id) AS steps_total
                FROM action_plans p
                JOIN idea_collections c ON c.url_hash = p.news_url_hash AND c.user_id = p.user_id
                WHERE c.id = ? AND c.user_id = ? AND p.deleted_at IS NULL
                ORDER BY steps_done DESC, p.created_at DESC
                LIMIT 12
                """, (rs, i) -> {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("planId", rs.getObject("id").toString());
            row.put("label", text(rs.getString("label")));
            row.put("createdAt", instant(rs.getTimestamp("created_at")));
            row.put("stepsDone", rs.getInt("steps_done"));
            row.put("stepsTotal", rs.getInt("steps_total"));
            return row;
        }, collectionId, userId);
    }

    public boolean delete(UUID userId, UUID id) {
        return jdbc.update(
                "DELETE FROM idea_collections WHERE id = ? AND user_id = ?",
                id,
                userId) > 0;
    }

    private Map<String, Object> mapSummary(ResultSet rs) throws SQLException {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("id", rs.getObject("id").toString());
        row.put("newsUrl", text(rs.getString("news_url")));
        row.put("title", text(rs.getString("title")));
        row.put("industry", text(rs.getString("industry")));
        row.put("signalType", text(rs.getString("signal_type")));
        row.put("why", text(rs.getString("why")));
        row.put("source", text(rs.getString("source")));
        row.put("createdAt", instant(rs.getTimestamp("created_at")));
        row.put("updatedAt", instant(rs.getTimestamp("updated_at")));
        row.put("ideaCount", rs.getInt("idea_count"));
        row.put("planCount", rs.getInt("plan_count"));
        Object planId = rs.getObject("plan_id");
        if (planId != null) {
            row.put("planId", planId.toString());
        }
        String label = rs.getString("plan_label");
        if (label != null && !label.isBlank()) {
            row.put("planLabel", label);
        }
        row.put("stepsDone", rs.getInt("steps_done"));
        row.put("stepsTotal", rs.getInt("steps_total"));
        return row;
    }

    private Map<String, Object> mapIdea(ResultSet rs) throws SQLException {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("id", rs.getObject("id").toString());
        row.put("title", text(rs.getString("title")));
        row.put("whyNow", text(rs.getString("why")));
        row.put("saved", rs.getInt("feedback") == 1);
        Object body = readJson(rs.getString("body"));
        if (body instanceof Map<?, ?> map) {
            Object customer = map.get("customer");
            if (customer instanceof Map<?, ?> who && who.get("who") != null) {
                row.put("who", String.valueOf(who.get("who")));
            }
            Object revenue = map.get("revenueModel");
            if (revenue instanceof Map<?, ?> money && money.get("price") != null) {
                row.put("price", String.valueOf(money.get("price")));
            }
            Object whyNow = map.get("whyNow");
            if (whyNow != null && !String.valueOf(whyNow).isBlank()) {
                row.put("whyNow", String.valueOf(whyNow));
            }
        }
        return row;
    }

    private Object readJson(String json) {
        if (json == null || json.isBlank()) {
            return Map.of();
        }
        try {
            return mapper.readValue(json, new TypeReference<Object>() {});
        } catch (Exception ex) {
            return Map.of();
        }
    }

    private static String text(String value) {
        return value == null ? "" : value;
    }

    private static String instant(Timestamp timestamp) {
        return timestamp == null ? "" : timestamp.toInstant().toString();
    }
}

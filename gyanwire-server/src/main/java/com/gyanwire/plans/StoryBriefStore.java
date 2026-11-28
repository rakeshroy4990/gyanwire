package com.gyanwire.plans;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Repository
public class StoryBriefStore {

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;

    public StoryBriefStore(JdbcTemplate jdbc, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.mapper = mapper;
    }

    public List<StoryBriefLines.Line> linesFor(UUID userId, UUID ideaId, String headline) {
        List<StoryBriefLines.Line> found = find(userId, ideaId, headline);
        return found == null ? List.of() : found;
    }

    public List<StoryBriefLines.Line> find(UUID userId, UUID ideaId, String headline) {
        if (userId == null) {
            return null;
        }
        try {
            List<String> rows = jdbc.query("""
                    SELECT brief_json::text AS brief
                    FROM story_briefs
                    WHERE user_id = ?
                      AND (idea_id = ? OR headline_hash = ?)
                    ORDER BY CASE WHEN idea_id = ? THEN 0 ELSE 1 END, created_at DESC
                    LIMIT 1
                    """, (rs, i) -> rs.getString("brief"), userId, ideaId, hash(headline), ideaId);
            if (rows.isEmpty()) {
                return null;
            }
            return parse(rows.get(0));
        } catch (Exception ex) {
            return null;
        }
    }

    public void save(UUID userId, UUID ideaId, String headline, List<StoryBriefLines.Line> lines) {
        if (userId == null || lines == null || lines.isEmpty()) {
            return;
        }
        try {
            jdbc.update("""
                    INSERT INTO story_briefs (id, user_id, idea_id, headline_hash, headline, brief_json, created_at)
                    VALUES (?, ?, ?, ?, ?, ?::jsonb, now())
                    ON CONFLICT (user_id, headline_hash) DO UPDATE SET
                        idea_id = COALESCE(EXCLUDED.idea_id, story_briefs.idea_id),
                        headline = EXCLUDED.headline,
                        brief_json = EXCLUDED.brief_json
                    """,
                    UUID.randomUUID(),
                    userId,
                    ideaId,
                    hash(headline),
                    headline,
                    mapper.writeValueAsString(lines));
        } catch (Exception ignored) {
            // A failed save still returns the brief for this click.
        }
    }

    public UUID resolveIdea(UUID userId, UUID requested, String headline) {
        if (userId == null) {
            return null;
        }
        if (requested != null && owns(userId, requested)) {
            return requested;
        }
        return findByHeadline(userId, headline);
    }

    private boolean owns(UUID userId, UUID ideaId) {
        try {
            List<UUID> rows = jdbc.query(
                    "SELECT id FROM ideas WHERE id = ? AND user_id = ? LIMIT 1",
                    (rs, i) -> rs.getObject("id", UUID.class),
                    ideaId,
                    userId);
            return !rows.isEmpty();
        } catch (Exception ex) {
            return false;
        }
    }

    private UUID findByHeadline(UUID userId, String headline) {
        try {
            List<UUID> rows = jdbc.query("""
                    SELECT i.id
                    FROM ideas i
                    JOIN idea_runs r ON r.id = i.run_id
                    WHERE i.user_id = ?
                      AND lower(regexp_replace(trim(r.title), '\\s+', ' ', 'g')) = ?
                    ORDER BY i.created_at DESC
                    LIMIT 1
                    """,
                    (rs, i) -> rs.getObject("id", UUID.class),
                    userId,
                    StoryBriefLines.norm(headline));
            return rows.isEmpty() ? null : rows.get(0);
        } catch (Exception ex) {
            return null;
        }
    }

    private List<StoryBriefLines.Line> parse(String json) {
        try {
            JsonNode node = mapper.readTree(json);
            List<StoryBriefLines.Line> lines = new ArrayList<>();
            if (node != null && node.isArray()) {
                for (JsonNode item : node) {
                    lines.add(new StoryBriefLines.Line(
                            item.path("field").asText(""),
                            item.path("text").asText(""),
                            item.path("url").asText(""),
                            item.path("sentence").asText("")));
                }
            }
            return lines;
        } catch (Exception ex) {
            return List.of();
        }
    }

    static String hash(String headline) {
        String raw = StoryBriefLines.norm(headline);
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(raw.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception ex) {
            return raw.toLowerCase(Locale.ROOT);
        }
    }
}

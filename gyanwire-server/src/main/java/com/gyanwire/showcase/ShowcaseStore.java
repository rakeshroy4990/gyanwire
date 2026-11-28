package com.gyanwire.showcase;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Read-only view of recent pipeline ideas for the public landing. No user columns leave this class. */
@Repository
public class ShowcaseStore {

    private final JdbcTemplate jdbc;

    public ShowcaseStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<Map<String, Object>> recentIdeas(int days, int limit) {
        return jdbc.query("""
                SELECT r.url_hash, r.url, r.title AS news_title, r.industry, i.body::text AS body, i.created_at
                FROM ideas i
                JOIN idea_runs r ON r.id = i.run_id
                WHERE i.created_at > now() - make_interval(days => ?)
                  AND COALESCE(i.body->>'oneLiner', '') <> ''
                  AND COALESCE(i.body->>'angleType', '') <> 'comparison_content'
                  AND COALESCE(i.feedback, 0) >= 0
                ORDER BY i.score DESC, i.created_at DESC
                LIMIT ?
                """, (rs, n) -> {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("urlHash", rs.getString("url_hash"));
            row.put("url", rs.getString("url"));
            row.put("newsTitle", rs.getString("news_title"));
            row.put("industry", rs.getString("industry"));
            row.put("body", rs.getString("body"));
            return row;
        }, days, limit);
    }
}

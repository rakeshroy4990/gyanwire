package com.gyanwire.showcase;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Landing showcase: real story, the idea it produced, and the first steps.
 * Reads cached pipeline output only; never calls a model.
 */
@Service
public class ShowcaseService {

    public static final int MAX_ITEMS = 3;
    static final int WINDOW_DAYS = 14;
    static final long TTL_MILLIS = 10 * 60 * 1000L;
    private static final int TEXT_MAX = 220;
    private static final Logger log = LoggerFactory.getLogger(ShowcaseService.class);

    private final ShowcaseStore store;
    private final ObjectMapper mapper;
    private volatile List<Map<String, Object>> cached = List.of();
    private volatile long cachedAt;

    public ShowcaseService(ShowcaseStore store, ObjectMapper mapper) {
        this.store = store;
        this.mapper = mapper;
    }

    public List<Map<String, Object>> showcase(int limit) {
        int n = Math.max(1, Math.min(MAX_ITEMS, limit));
        long now = System.currentTimeMillis();
        if (cachedAt == 0 || now - cachedAt > TTL_MILLIS) {
            cached = load();
            cachedAt = now;
        }
        return cached.size() <= n ? cached : cached.subList(0, n);
    }

    void clear() {
        cachedAt = 0;
    }

    private List<Map<String, Object>> load() {
        List<Map<String, Object>> rows;
        try {
            rows = store.recentIdeas(WINDOW_DAYS, 60);
        } catch (Exception ex) {
            log.warn("showcase.load failed: {}", ex.getMessage());
            return List.of();
        }
        return shape(rows, mapper);
    }

    static List<Map<String, Object>> shape(List<Map<String, Object>> rows, ObjectMapper mapper) {
        List<Map<String, Object>> out = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (Map<String, Object> row : rows) {
            if (out.size() >= MAX_ITEMS) break;
            String hash = text(row.get("urlHash"));
            if (hash.isEmpty() || !seen.add(hash)) continue;
            Map<String, Object> body;
            try {
                body = mapper.readValue(text(row.get("body")), new TypeReference<>() {});
            } catch (Exception ex) {
                continue;
            }
            Map<String, Object> item = item(row, body);
            if (item != null) out.add(item);
        }
        return List.copyOf(out);
    }

    private static Map<String, Object> item(Map<String, Object> row, Map<String, Object> body) {
        String newsTitle = clip(row.get("newsTitle"));
        String title = clip(body.get("title"));
        String oneLiner = clip(body.get("oneLiner"));
        if (newsTitle.isEmpty() || title.isEmpty() || oneLiner.isEmpty()) return null;

        Map<String, Object> story = new LinkedHashMap<>();
        story.put("title", newsTitle);
        story.put("source", host(text(row.get("url"))));
        story.put("industry", clip(row.get("industry")));

        Map<String, Object> idea = new LinkedHashMap<>();
        idea.put("title", title);
        idea.put("oneLiner", oneLiner);
        idea.put("forWhom", clip(nested(body, "customer", "who")));
        idea.put("price", clip(nested(body, "revenueModel", "price")));
        idea.put("whyNow", clip(body.get("whyNow")));
        idea.put("whyTheyPay", clip(body.get("whyTheyPay")));
        idea.put("effort", clip(body.get("buildEffort")));

        List<String> steps = new ArrayList<>();
        if (body.get("firstWeek") instanceof List<?> list) {
            for (Object step : list) {
                String s = clip(step);
                if (!s.isEmpty()) steps.add(s);
                if (steps.size() == 3) break;
            }
        }
        if (steps.isEmpty()) {
            String test = clip(nested(body, "validationTest", "action"));
            if (!test.isEmpty()) steps.add(test);
        }

        Map<String, Object> item = new LinkedHashMap<>();
        item.put("story", story);
        item.put("idea", idea);
        item.put("steps", steps);
        return item;
    }

    private static Object nested(Map<String, Object> body, String key, String inner) {
        return body.get(key) instanceof Map<?, ?> map ? map.get(inner) : null;
    }

    static String host(String url) {
        try {
            String h = URI.create(url).getHost();
            if (h == null) return "";
            return h.startsWith("www.") ? h.substring(4) : h;
        } catch (Exception ex) {
            return "";
        }
    }

    private static String text(Object value) {
        return value == null ? "" : String.valueOf(value).trim();
    }

    static String clip(Object value) {
        String s = text(value);
        if ("null".equalsIgnoreCase(s)) return "";
        s = s.replaceAll("\\s+", " ");
        return s.length() <= TEXT_MAX ? s : s.substring(0, TEXT_MAX - 1).trim() + "…";
    }
}

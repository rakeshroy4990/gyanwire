package com.gyanwire.plans;

import com.gyanwire.research.engine.DiscoverService;
import com.gyanwire.research.engine.HttpFetchClient;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class StoryBriefService {

    private static final String USER_AGENT = "GyanwireBot/1.0 (+local research tool)";
    private static final int PAGE_LIMIT = 4;

    private final DiscoverService discover;
    private final HttpFetchClient fetch;
    private final StoryBriefStore store;

    public StoryBriefService(DiscoverService discover, HttpFetchClient fetch, StoryBriefStore store) {
        this.discover = discover;
        this.fetch = fetch;
        this.store = store;
    }

    public Map<String, Object> open(UUID userId, UUID ideaId, String headline) {
        String title = headline == null ? "" : headline.trim().replaceAll("\\s+", " ");
        if (title.length() < 8) {
            return empty(title);
        }
        UUID idea = store.resolveIdea(userId, ideaId, title);
        List<StoryBriefLines.Line> saved = store.find(userId, idea, title);
        if (saved != null && !saved.isEmpty()) {
            return ready(title, saved);
        }
        List<StoryBriefLines.Page> pages = readPages(title);
        List<StoryBriefLines.Line> lines = StoryBriefExtract.fromPages(pages);
        if (lines.isEmpty()) {
            return empty(title);
        }
        store.save(userId, idea, title, lines);
        return ready(title, lines);
    }

    private List<StoryBriefLines.Page> readPages(String headline) {
        List<Map<String, String>> found;
        try {
            found = discover.discoverPages(headline, PAGE_LIMIT, List.of());
        } catch (Exception ex) {
            return List.of();
        }
        if (found == null || found.isEmpty()) {
            return List.of();
        }
        List<StoryBriefLines.Page> pages = new ArrayList<>();
        for (Map<String, String> hit : found) {
            if (pages.size() >= PAGE_LIMIT) {
                break;
            }
            String url = hit == null ? null : hit.get("url");
            if (StoryBriefLines.httpUrl(url) == null) {
                continue;
            }
            try {
                String html = fetch.get(url, USER_AGENT, 8_000);
                String text = StoryBriefExtract.articleText(html);
                if (text.length() > 12_000) {
                    text = text.substring(0, 12_000);
                }
                if (text.length() >= 40) {
                    pages.add(new StoryBriefLines.Page(url.trim(), text));
                }
            } catch (Exception ignored) {
                // Skip a page that cannot be read.
            }
        }
        return pages;
    }

    private static Map<String, Object> ready(String headline, List<StoryBriefLines.Line> lines) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("status", "ready");
        out.put("headline", headline);
        out.put("lines", rows(lines));
        return out;
    }

    private static Map<String, Object> empty(String headline) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("status", "empty");
        out.put("headline", headline);
        out.put("lines", List.of());
        return out;
    }

    private static List<Map<String, Object>> rows(List<StoryBriefLines.Line> lines) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (StoryBriefLines.Line line : lines) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("field", line.field());
            row.put("text", line.text());
            row.put("url", line.url());
            row.put("sentence", line.sentence());
            out.add(row);
        }
        return out;
    }
}

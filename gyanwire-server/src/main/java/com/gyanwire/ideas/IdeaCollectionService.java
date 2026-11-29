package com.gyanwire.ideas;

import com.gyanwire.actionplan.news.NewsBriefService;
import com.gyanwire.digests.DigestDeduper;
import com.gyanwire.research.ResearchException;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Service
public class IdeaCollectionService {

    private final IdeaCollectionStore store;

    public IdeaCollectionService(IdeaCollectionStore store) {
        this.store = store;
    }

    public Map<String, Object> list(UUID userId) {
        requireUser(userId);
        List<Map<String, Object>> rows = new ArrayList<>();
        for (Map<String, Object> row : store.list(userId)) {
            rows.add(decorate(row));
        }
        return Map.of("collections", rows);
    }

    public Map<String, Object> create(
            UUID userId,
            String url,
            String title,
            String industry,
            String signalType,
            String why,
            String source
    ) {
        requireUser(userId);
        String cleanUrl = clip(url, 2000);
        if (cleanUrl.length() < 8 || !(cleanUrl.startsWith("http://") || cleanUrl.startsWith("https://"))) {
            throw new ResearchException("Send a news url.", "VALIDATION_ERROR", 400);
        }
        String cleanTitle = clip(title, 300);
        if (cleanTitle.isBlank()) {
            cleanTitle = "Untitled story";
        }
        String signal = clip(signalType, 40).toLowerCase(Locale.ROOT);
        if (!signal.matches("[a-z0-9_-]*")) {
            signal = "";
        }
        IdeaCollectionStore.Saved saved = store.upsert(
                userId,
                cleanUrl,
                NewsBriefService.urlHash(cleanUrl),
                DigestDeduper.urlHash(cleanUrl),
                cleanTitle,
                clip(industry, 80),
                signal,
                clip(why, 500),
                clip(source, 120));
        Map<String, Object> summary = store.findSummary(userId, saved.id());
        if (summary == null) {
            throw new ResearchException("Could not save that collection.", "SAVE_FAILED", 500);
        }
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("created", saved.created());
        data.put("collection", decorate(summary));
        return data;
    }

    public Map<String, Object> get(UUID userId, UUID id) {
        requireUser(userId);
        Map<String, Object> summary = store.findSummary(userId, id);
        if (summary == null) {
            throw new ResearchException("Collection not found.", "NOT_FOUND", 404);
        }
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("collection", decorate(summary));
        data.put("ideas", store.listIdeas(userId, id));
        data.put("plans", store.listPlans(userId, id));
        return data;
    }

    public Map<String, Object> delete(UUID userId, UUID id) {
        requireUser(userId);
        if (!store.delete(userId, id)) {
            throw new ResearchException("Collection not found.", "NOT_FOUND", 404);
        }
        return Map.of("deleted", true, "id", id.toString());
    }

    private static Map<String, Object> decorate(Map<String, Object> row) {
        Map<String, Object> copy = new LinkedHashMap<>(row);
        int ideas = number(copy.get("ideaCount"));
        int plans = number(copy.get("planCount"));
        int done = number(copy.get("stepsDone"));
        int total = number(copy.get("stepsTotal"));
        copy.put("stage", CollectionShelf.stage(ideas, plans));
        copy.put("statusLine", CollectionShelf.line(ideas, plans, done, total));
        return copy;
    }

    private static void requireUser(UUID userId) {
        if (userId == null) {
            throw new ResearchException("Sign in to continue.", "AUTH_UNAUTHORIZED", 401);
        }
    }

    private static int number(Object value) {
        return value instanceof Number n ? n.intValue() : 0;
    }

    private static String clip(String value, int max) {
        if (value == null) {
            return "";
        }
        String trimmed = value.trim().replaceAll("\\s+", " ");
        if (trimmed.length() <= max) {
            return trimmed;
        }
        return trimmed.substring(0, max).trim();
    }
}

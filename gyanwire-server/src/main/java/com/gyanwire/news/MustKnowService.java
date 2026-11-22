package com.gyanwire.news;

import com.gyanwire.controller.dto.response.ResearchIndustryResponse;
import com.gyanwire.service.ResearchIndustryService;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Must-know page: the top stories per catalog category by impact, plus one hero
 * story (the strongest across all categories) shown first.
 */
@Service
public class MustKnowService {

    public static final int DEFAULT_PER_CATEGORY = 3;
    public static final int MAX_PER_CATEGORY = 10;
    /** Wider than browse's relevance cut so widely covered stories are not trimmed before impact ranking. */
    static final int POOL_TOP_N = 60;
    private static final String GITHUB = "GitHub";

    private final NewsQueryService news;
    private final ResearchIndustryService industries;
    private final NewsProperties properties;
    private final ConcurrentHashMap<String, Cached> cache = new ConcurrentHashMap<>();

    public MustKnowService(NewsQueryService news, ResearchIndustryService industries, NewsProperties properties) {
        this.news = news;
        this.industries = industries;
        this.properties = properties;
    }

    /** Catalog news categories, in catalog order. GitHub projects are not news and stay out. */
    public List<ResearchIndustryResponse> categories() {
        List<ResearchIndustryResponse> out = new ArrayList<>();
        for (ResearchIndustryResponse item : industries.listCatalog()) {
            if (item != null && item.getName() != null && !GITHUB.equalsIgnoreCase(item.getName())) {
                out.add(item);
            }
        }
        return out;
    }

    public Map<String, Object> mustKnow(
            int perCategory,
            String country,
            NewsViewer viewer,
            BrowseOptions options,
            List<String> categories
    ) {
        int take = Math.max(1, Math.min(perCategory, MAX_PER_CATEGORY));
        BrowseOptions opts = options == null ? BrowseOptions.withWindow(7) : options;
        NewsViewer who = viewer == null ? NewsViewer.of(null, null) : viewer;
        List<ResearchIndustryResponse> picked = pick(categories);
        List<String> names = picked.stream().map(ResearchIndustryResponse::getName).toList();
        String key = who.cacheKey() + "|" + take + "|" + (country == null ? "" : country) + "|" + opts.cacheKey()
                + "|" + String.join(",", names);
        Instant now = Instant.now();
        Cached cached = cache.get(key);
        if (cached != null && cached.expires().isAfter(now)) {
            return cached.body();
        }
        Map<String, List<NewsRow>> pools = news.gatedPools(names, who, now, POOL_TOP_N);
        List<Section> sections = new ArrayList<>();
        for (ResearchIndustryResponse category : picked) {
            List<NewsRow> pool = new ArrayList<>(pools.getOrDefault(category.getName(), List.of()));
            CountrySignals.assignMissing(pool);
            List<NewsRow> scoped = CountrySignals.matching(pool, country);
            List<NewsRow> scored = NewsQueryService.filterAndScore(scoped, opts, properties.getRank(), now);
            // One extra per section so the section still has `take` stories if it gives up the hero.
            List<NewsRow> ordered = NewsQueryService.impactOrder(scored, opts.sort(), take + 1);
            sections.add(new Section(category, ordered.subList(0, Math.min(take + 1, ordered.size())), ordered.size()));
        }
        Comparator<NewsRow> lead = NewsQueryService.sortOrder(opts.sort());
        sections.sort((a, b) -> {
            if (a.rows().isEmpty() || b.rows().isEmpty()) {
                return Boolean.compare(a.rows().isEmpty(), b.rows().isEmpty());
            }
            return lead.compare(a.rows().get(0), b.rows().get(0));
        });
        NewsRow hero = sections.isEmpty() || sections.get(0).rows().isEmpty() ? null : sections.get(0).rows().get(0);
        List<Map<String, Object>> sectionBodies = new ArrayList<>();
        for (Section section : sections) {
            List<Map<String, Object>> items = new ArrayList<>();
            int rank = 1;
            for (NewsRow row : section.rows()) {
                if (row == hero || items.size() >= take) {
                    continue;
                }
                items.add(NewsQueryService.item(row, rank++, now));
            }
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("category", section.category().getName());
            body.put("label", section.category().getLabel());
            body.put("subs", section.category().getSubs() == null ? List.of() : section.category().getSubs());
            body.put("total", section.total());
            body.put("topImpact", section.rows().isEmpty() ? 0 : section.rows().get(0).impact().total());
            body.put("items", items);
            sectionBodies.add(body);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("hero", hero == null ? null : NewsQueryService.item(hero, 1, now));
        out.put("sections", sectionBodies);
        out.put("sort", opts.sort());
        out.put("filters", opts.filtersMap());
        out.put("windowDays", opts.windowDays());
        out.put("freshness", FreshnessGate.labelForDays(opts.windowDays()));
        out.put("perCategory", take);
        out.put("country", country);
        out.put("countryName", CountrySignals.name(country));
        out.put("generatedAt", now.toString());
        cache.put(key, new Cached(out, now.plusSeconds(Math.max(properties.getRank().getCacheSeconds(), 1))));
        return out;
    }

    public void invalidateViewer(NewsViewer viewer) {
        if (viewer == null) {
            return;
        }
        String prefix = viewer.cacheKey() + "|";
        cache.keySet().removeIf(key -> key.startsWith(prefix));
    }

    /** Requested categories in catalog order. Throws when a name is not in the catalog. */
    List<ResearchIndustryResponse> pick(List<String> requested) {
        List<ResearchIndustryResponse> all = categories();
        if (requested == null || requested.isEmpty()) {
            return all;
        }
        List<ResearchIndustryResponse> out = new ArrayList<>();
        for (String raw : requested) {
            if (raw == null || raw.isBlank()) {
                continue;
            }
            ResearchIndustryResponse match = all.stream()
                    .filter(item -> item.getName().equalsIgnoreCase(raw.trim()))
                    .findFirst()
                    .orElseThrow(() -> new IllegalArgumentException("Unknown category: " + raw.trim() + "."));
            if (!out.contains(match)) {
                out.add(match);
            }
        }
        return out.isEmpty() ? all : out;
    }

    private record Section(ResearchIndustryResponse category, List<NewsRow> rows, int total) {
    }

    private record Cached(Map<String, Object> body, Instant expires) {
    }
}

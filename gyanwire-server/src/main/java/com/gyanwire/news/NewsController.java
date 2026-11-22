package com.gyanwire.news;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.actionplan.NewsIdeasService;
import com.gyanwire.actionplan.news.NewsBrief;
import com.gyanwire.actionplan.news.NewsBriefService;
import com.gyanwire.actionplan.research.VideoResearchPack;
import com.gyanwire.actionplan.research.VideoResearchService;
import com.gyanwire.auth.security.AuthUserPrincipal;
import com.gyanwire.controller.dto.StandardApiResponse;
import com.gyanwire.ideas.IdeaNdjson;
import com.gyanwire.research.ResearchException;
import com.gyanwire.service.ResearchIndustryService;
import com.gyanwire.usage.UsageService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
public class NewsController {

    private final NewsQueryService news;
    private final NewsStore store;
    private final ResearchIndustryService industries;
    private final ObjectMapper mapper;
    private final NewsIdeasService newsIdeas;
    private final VideoResearchService videoResearch;
    private final MustKnowService mustKnow;

    public NewsController(
            NewsQueryService news,
            NewsStore store,
            ResearchIndustryService industries,
            ObjectMapper mapper,
            NewsIdeasService newsIdeas,
            VideoResearchService videoResearch,
            MustKnowService mustKnow
    ) {
        this.news = news;
        this.store = store;
        this.industries = industries;
        this.mapper = mapper;
        this.newsIdeas = newsIdeas;
        this.videoResearch = videoResearch;
        this.mustKnow = mustKnow;
    }

    @GetMapping("/api/news/must-know")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> mustKnow(
            @RequestParam(value = "perCategory", defaultValue = "3") int perCategory,
            @RequestParam(value = "country", required = false) String country,
            @RequestParam(value = "sort", required = false) String sort,
            @RequestParam(value = "signal", required = false) List<String> signal,
            @RequestParam(value = "window", required = false) String window,
            @RequestParam(value = "businessOnly", required = false) Boolean businessOnly,
            @RequestParam(value = "minImpact", required = false) Integer minImpact,
            @RequestParam(value = "categories", required = false) List<String> categories,
            HttpServletRequest request
    ) {
        if (perCategory < 1 || perCategory > MustKnowService.MAX_PER_CATEGORY) {
            throw new ResearchException("perCategory must be between 1 and " + MustKnowService.MAX_PER_CATEGORY + ".",
                    "VALIDATION_ERROR", 400);
        }
        String code = countryCode(country);
        BrowseOptions options = browseOptions(sort, signal, window, businessOnly, minImpact, 7);
        List<String> names = splitCsv(categories);
        Map<String, Object> data;
        try {
            data = mustKnow.mustKnow(perCategory, code, viewer(request), options, names);
        } catch (IllegalArgumentException ex) {
            throw new ResearchException(ex.getMessage(), "UNKNOWN_CATEGORY", 400);
        }
        return ResponseEntity.ok(StandardApiResponse.success("Must-know news.", data));
    }

    @GetMapping(value = "/api/news/default", produces = {"application/json", "application/x-ndjson"})
    public void defaults(
            @RequestParam(value = "limit", defaultValue = "10") int limit,
            @RequestParam(value = "page", defaultValue = "1") int page,
            @RequestParam(value = "country", required = false) String country,
            @RequestParam(value = "sort", required = false) String sort,
            @RequestParam(value = "signal", required = false) List<String> signal,
            @RequestParam(value = "window", required = false) String window,
            @RequestParam(value = "businessOnly", required = false) Boolean businessOnly,
            @RequestParam(value = "minImpact", required = false) Integer minImpact,
            HttpServletRequest request,
            HttpServletResponse response
    ) throws IOException {
        String code = countryCode(country);
        BrowseOptions options = browseOptions(sort, signal, window, businessOnly, minImpact, 7);
        NewsViewer who = viewer(request);
        String accept = request.getHeader("Accept");
        boolean wantJson = accept != null && accept.contains("application/json") && !accept.contains("application/x-ndjson");
        if (wantJson || page > 1) {
            Map<String, Object> data = new LinkedHashMap<>(news.defaults(limit, code, who, page, options));
            data.put("intent", "products");
            data.put("engine", "gyanwire");
            data.put("usedLlm", false);
            response.setStatus(HttpServletResponse.SC_OK);
            response.setContentType("application/json");
            response.setCharacterEncoding(StandardCharsets.UTF_8.name());
            mapper.writeValue(response.getOutputStream(), StandardApiResponse.success(
                    "Latest " + data.get("label") + ".", data));
            return;
        }
        response.setStatus(HttpServletResponse.SC_OK);
        response.setContentType("application/x-ndjson");
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setBufferSize(64);
        response.setHeader("X-Accel-Buffering", "no");
        response.setHeader("Cache-Control", "no-cache, no-transform");
        response.setHeader("X-Content-Type-Options", "nosniff");
        NewsNdjson.writeDefault(response.getOutputStream(), mapper, () -> news.defaults(limit, code, who, page, options), () -> {
            try {
                response.flushBuffer();
            } catch (IOException ex) {
                throw new UncheckedIOException(ex);
            }
        });
    }

    @GetMapping(value = "/api/news/{industry}", produces = {"application/json", "application/x-ndjson"})
    public void industry(
            @PathVariable String industry,
            @RequestParam(value = "sub", required = false) String sub,
            @RequestParam(value = "limit", defaultValue = "10") int limit,
            @RequestParam(value = "page", defaultValue = "1") int page,
            @RequestParam(value = "intent", defaultValue = "products") String intent,
            @RequestParam(value = "window", required = false) String window,
            @RequestParam(value = "country", required = false) String country,
            @RequestParam(value = "sort", required = false) String sort,
            @RequestParam(value = "signal", required = false) List<String> signal,
            @RequestParam(value = "businessOnly", required = false) Boolean businessOnly,
            @RequestParam(value = "minImpact", required = false) Integer minImpact,
            HttpServletRequest request,
            HttpServletResponse response
    ) throws IOException {
        String decoded = URLDecoder.decode(industry, StandardCharsets.UTF_8);
        String canonical = industries.listCatalog().stream()
                .map(item -> item.getName())
                .filter(name -> name.equalsIgnoreCase(decoded))
                .findFirst()
                .orElse(null);
        if (canonical == null) {
            throw new ResearchException("Pick a valid research industry.", "UNKNOWN_INDUSTRY", 400);
        }
        List<String> subs = industries.listCatalog().stream()
                .filter(item -> item.getName().equals(canonical))
                .findFirst()
                .map(item -> item.getSubs())
                .orElse(List.of());
        String requestedSub = sub == null || sub.isBlank() ? null : sub.trim();
        final String subTrim;
        if (requestedSub == null) {
            subTrim = null;
        } else {
            String canonicalSub = subs.stream()
                    .filter(name -> name.equalsIgnoreCase(requestedSub))
                    .findFirst()
                    .orElse(null);
            if (canonicalSub == null) {
                throw new ResearchException("Pick a valid sub-combination for this industry.", "UNKNOWN_SUB", 400);
            }
            subTrim = canonicalSub;
        }
        if (page < 1) {
            throw new ResearchException("Pick a page of 1 or greater.", "VALIDATION_ERROR", 400);
        }
        BrowseOptions options = browseOptions(sort, signal, window, businessOnly, minImpact, 7);
        String code = countryCode(country);
        NewsViewer who = viewer(request);
        String accept = request.getHeader("Accept");
        boolean wantStream = page == 1 && accept != null && accept.contains("application/x-ndjson");
        if (!wantStream) {
            Map<String, Object> data = industryBody(canonical, subTrim, limit, page, intent, options, code, who, subs);
            response.setStatus(HttpServletResponse.SC_OK);
            response.setContentType("application/json");
            response.setCharacterEncoding(StandardCharsets.UTF_8.name());
            mapper.writeValue(response.getOutputStream(), StandardApiResponse.success(
                    "Latest " + data.get("label") + ".", data));
            return;
        }
        response.setStatus(HttpServletResponse.SC_OK);
        response.setContentType("application/x-ndjson");
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setBufferSize(64);
        response.setHeader("X-Accel-Buffering", "no");
        response.setHeader("Cache-Control", "no-cache, no-transform");
        response.setHeader("X-Content-Type-Options", "nosniff");
        List<String> subList = subs;
        NewsNdjson.writeDefault(response.getOutputStream(), mapper, () -> industryBody(
                canonical, subTrim, limit, page, intent, options, code, who, subList), () -> {
            try {
                response.flushBuffer();
            } catch (IOException ex) {
                throw new UncheckedIOException(ex);
            }
        });
    }

    private Map<String, Object> industryBody(
            String industry,
            String sub,
            int limit,
            int page,
            String intent,
            BrowseOptions options,
            String country,
            NewsViewer who,
            List<String> subs
    ) {
        Map<String, Object> data = new LinkedHashMap<>(
                news.industry(industry, sub, limit, intent, country, who, page, options));
        data.put("intent", intent);
        data.put("engine", "gyanwire");
        data.put("usedLlm", false);
        data.put("subs", subs);
        return data;
    }

    @PostMapping(value = "/api/news/{id}/ideas", produces = "application/x-ndjson")
    public void ideasFromNews(
            @PathVariable String id,
            HttpServletRequest request,
            HttpServletResponse response
    ) throws IOException {
        UUID newsId = parseItemId(id);
        if (newsId == null) {
            throw new ResearchException("Send a news item id.", "VALIDATION_ERROR", 400);
        }
        UUID userId = currentUser();
        if (userId == null) {
            throw new ResearchException("Sign in to get ideas.", "AUTH_REQUIRED", 401);
        }
        String ipHash = UsageService.hashIp(request.getRemoteAddr());
        response.setStatus(HttpServletResponse.SC_OK);
        response.setContentType("application/x-ndjson");
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setBufferSize(64);
        response.setHeader("X-Accel-Buffering", "no");
        response.setHeader("Cache-Control", "no-cache, no-transform");
        response.setHeader("X-Content-Type-Options", "nosniff");
        IdeaNdjson.write(
                response.getOutputStream(),
                mapper,
                sink -> newsIdeas.ideasFromNewsId(userId, ipHash, newsId, sink),
                () -> {
                    try {
                        response.flushBuffer();
                    } catch (IOException ex) {
                        throw new UncheckedIOException(ex);
                    }
                });
    }

    @GetMapping("/api/news/{id}/video-research")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> videoResearch(@PathVariable String id) {
        UUID newsId = parseItemId(id);
        if (newsId == null) {
            throw new ResearchException("Send a news item id.", "VALIDATION_ERROR", 400);
        }
        NewsRow row = store.findById(newsId);
        if (row == null) {
            throw new ResearchException("News item not found.", "NOT_FOUND", 404);
        }
        VideoResearchPack pack = videoResearch.find(row.url());
        if (pack == null) {
            pack = videoResearch.findByNewsId(newsId);
        }
        // Keep the request open briefly so Cloud Run CPU stays available while the job finishes.
        if (pack == null || pack.running()) {
            NewsBrief seed = NewsBrief.insufficient(row.title(), row.url());
            videoResearch.startIfNeeded(newsId, row.url(), seed, null);
            VideoResearchPack waited = videoResearch.awaitReady(row.url(), Duration.ofSeconds(12));
            if (waited != null) {
                pack = waited;
            } else {
                pack = videoResearch.find(row.url());
                if (pack == null) {
                    pack = videoResearch.findByNewsId(newsId);
                }
            }
        }
        if (pack == null) {
            Map<String, Object> empty = new LinkedHashMap<>();
            empty.put("status", VideoResearchPack.STATUS_RUNNING);
            empty.put("summary", null);
            empty.put("urlHash", NewsBriefService.urlHash(row.url()));
            return ResponseEntity.ok(StandardApiResponse.success("Research not started yet.", empty));
        }
        Map<String, Object> data = new LinkedHashMap<>(pack.toApiMap());
        data.put("urlHash", pack.urlHash());
        return ResponseEntity.ok(StandardApiResponse.success("OK", data));
    }

    @PostMapping("/api/news/feedback")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> feedback(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request
    ) {
        int vote = body.get("vote") instanceof Number n ? n.intValue() : 0;
        if (vote != 1 && vote != -1) {
            throw new ResearchException("Send a vote of 1 or -1.", "VALIDATION_ERROR", 400);
        }
        String reason = body.get("reason") == null ? null : String.valueOf(body.get("reason"));
        if (reason != null && reason.isBlank()) {
            reason = null;
        }
        if (reason != null && !"not_relevant".equals(reason)) {
            throw new ResearchException("Reason must be not_relevant.", "VALIDATION_ERROR", 400);
        }
        UUID userId = currentUser();
        if (userId == null) {
            throw new ResearchException("Sign in to send feedback.", "AUTH_REQUIRED", 401);
        }
        UUID itemId = parseItemId(body.get("itemId"));
        String industry = text(body.get("industry"));
        String signal = text(body.get("signalType"));
        store.saveFeedback(itemId, userId, null, vote, reason, industry, signal);
        return ResponseEntity.ok(StandardApiResponse.success("Thanks.", Map.of("vote", vote)));
    }

    @PostMapping("/api/news/dismiss")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> dismiss(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request
    ) {
        UUID userId = currentUser();
        if (userId == null) {
            throw new ResearchException("Sign in to remove a story.", "AUTH_REQUIRED", 401);
        }
        UUID itemId = parseItemId(body.get("itemId"));
        String url = text(body.get("url"));
        if (itemId == null && url == null) {
            throw new ResearchException("Send a news item id or url.", "VALIDATION_ERROR", 400);
        }
        String industry = text(body.get("industry"));
        NewsViewer who = viewer(request);
        store.saveDismissal(itemId, url, who.userId(), who.anonHash(), industry);
        news.invalidateViewer(who);
        mustKnow.invalidateViewer(who);
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("dismissed", true);
        if (itemId != null) {
            data.put("itemId", itemId.toString());
        }
        if (url != null) {
            data.put("url", url);
        }
        return ResponseEntity.ok(StandardApiResponse.success("Removed.", data));
    }

    @PostMapping("/api/news/hide-source")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> hideSource(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request
    ) {
        UUID userId = currentUser();
        if (userId == null) {
            throw new ResearchException("Sign in to hide a source.", "AUTH_REQUIRED", 401);
        }
        UUID sourceId = parseUuid(body.get("sourceId"));
        UUID itemId = parseItemId(body.get("itemId"));
        if (sourceId == null && itemId != null) {
            sourceId = store.findSourceIdForItem(itemId);
        }
        if (sourceId == null) {
            throw new ResearchException("Send a sourceId or itemId.", "VALIDATION_ERROR", 400);
        }
        store.hideSource(userId, sourceId);
        NewsViewer who = viewer(request);
        news.invalidateViewer(who);
        mustKnow.invalidateViewer(who);
        return ResponseEntity.ok(StandardApiResponse.success("Source hidden.", Map.of(
                "hidden", true,
                "sourceId", sourceId.toString())));
    }

    private static UUID parseUuid(Object raw) {
        String text = text(raw);
        if (text == null) {
            return null;
        }
        try {
            return UUID.fromString(text);
        } catch (IllegalArgumentException ex) {
            throw new ResearchException("Send a valid id.", "VALIDATION_ERROR", 400);
        }
    }

    private NewsViewer viewer(HttpServletRequest request) {
        UUID userId = currentUser();
        String anon = userId == null ? UsageService.hashIp(request.getRemoteAddr()) : null;
        return NewsViewer.of(userId, anon);
    }

    private static UUID parseItemId(Object raw) {
        String rawId = String.valueOf(raw == null ? "" : raw).trim();
        if (rawId.isBlank() || rawId.startsWith("n-")) {
            return null;
        }
        try {
            return UUID.fromString(rawId);
        } catch (IllegalArgumentException ex) {
            throw new ResearchException("Send a news item id.", "VALIDATION_ERROR", 400);
        }
    }

    private static List<String> splitCsv(List<String> raw) {
        List<String> out = new java.util.ArrayList<>();
        if (raw == null) {
            return out;
        }
        for (String value : raw) {
            if (value == null) {
                continue;
            }
            for (String part : value.split(",")) {
                if (!part.isBlank()) {
                    out.add(part.trim());
                }
            }
        }
        return out;
    }

    private static BrowseOptions browseOptions(
            String sort,
            List<String> signals,
            String window,
            Boolean businessOnly,
            Integer minImpact,
            int defaultWindowDays
    ) {
        try {
            return BrowseOptions.parse(sort, signals, window, businessOnly, minImpact, defaultWindowDays);
        } catch (IllegalArgumentException ex) {
            throw new ResearchException(ex.getMessage(), "VALIDATION_ERROR", 400);
        }
    }

    private static String countryCode(String country) {
        try {
            return CountrySignals.normalize(country);
        } catch (IllegalArgumentException ex) {
            throw new ResearchException("Pick a country from the list.", "UNKNOWN_COUNTRY", 400);
        }
    }

    private static String text(Object value) {
        if (value == null) {
            return null;
        }
        String text = String.valueOf(value).trim();
        return text.isBlank() ? null : text;
    }

    private static UUID currentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof AuthUserPrincipal principal) {
            return principal.id();
        }
        return null;
    }
}

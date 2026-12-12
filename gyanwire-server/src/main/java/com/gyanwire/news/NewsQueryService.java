package com.gyanwire.news;

import com.gyanwire.news.github.GitHubRepoMapper;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@Service
public class NewsQueryService {

    /** Browse always covers the last month and pages newest-first. */
    static final int BROWSE_LOOKBACK_DAYS = 30;
    private static final int MAX_POOL = 500;
    private static final int DEFAULT_PAGE_SIZE = 10;
    private static final int MAX_PAGE_SIZE = 50;

    private final NewsStore store;
    private final NewsFetchCoordinator coordinator;
    private final NewsSeedLoader seed;
    private final NewsProperties properties;
    private final Environment environment;
    private final NewsRelevanceService relevance;
    private final NewsClassifier classifier;
    private final ExecutorService browsePools;
    private final ExecutorService classifyBackfill;
    private final AtomicBoolean backfillRunning = new AtomicBoolean(false);
    private final Set<UUID> backfillAttempted = ConcurrentHashMap.newKeySet();
    private final ConcurrentHashMap<String, Cached> cache = new ConcurrentHashMap<>();
    private static final List<String[]> DEFAULT_POOLS = List.of(
            new String[]{"AI", null},
            new String[]{"Share Market", "IT"},
            new String[]{"Share Market", "EV"},
            new String[]{"Medical", "Cardiology"},
            new String[]{"IT", null},
            new String[]{"Education", null},
            new String[]{"Real Estate", null},
            new String[]{"Social Media", null},
            new String[]{"Space", null},
            new String[]{"Gaming", null}
    );

    public NewsQueryService(
            NewsStore store,
            NewsFetchCoordinator coordinator,
            NewsSeedLoader seed,
            NewsProperties properties,
            Environment environment,
            NewsRelevanceService relevance,
            NewsClassifier classifier
    ) {
        this.store = store;
        this.coordinator = coordinator;
        this.seed = seed;
        this.properties = properties;
        this.environment = environment;
        this.relevance = relevance;
        this.classifier = classifier;
        this.browsePools = Executors.newFixedThreadPool(Math.min(8, DEFAULT_POOLS.size()), runnable -> {
            Thread thread = new Thread(runnable, "news-browse");
            thread.setDaemon(true);
            return thread;
        });
        this.classifyBackfill = Executors.newSingleThreadExecutor(runnable -> {
            Thread thread = new Thread(runnable, "news-classify-backfill");
            thread.setDaemon(true);
            return thread;
        });
    }

    public Map<String, Object> industry(
            String industry,
            String sub,
            int limit,
            String intent,
            String country,
            NewsViewer viewer,
            int page,
            BrowseOptions options
    ) {
        int pageSize = clampPageSize(limit);
        int pageNo = Math.max(1, page);
        BrowseOptions opts = options == null ? BrowseOptions.defaults() : options;
        // Browse always reads the month from the store; the window filter and
        // the 1d → 7d → 30d first-page widening happen in memory.
        int lookback = BROWSE_LOOKBACK_DAYS;
        String code = resolveBrowseCountry(industry, country);
        NewsViewer who = viewer == null ? NewsViewer.of(null, null) : viewer;
        String key = who.cacheKey() + "|" + industry + "|" + (sub == null ? "" : sub) + "|" + pageSize + "|" + pageNo
                + "|" + intent + "|" + lookback + "|" + (code == null ? "" : code) + "|" + opts.cacheKey();
        Cached cached = cache.get(key);
        if (cached != null && cached.expires().isAfter(Instant.now())) {
            return cached.body();
        }
        Instant now = Instant.now();
        Instant since = now.minus(Duration.ofDays(lookback));
        NewsStore.Dismissals dismissals = store.loadDismissals(who);
        Set<UUID> hidden = who.userId() == null ? Set.of() : store.loadHiddenSources(who.userId());
        // warming_up only when the industry itself has nothing stored yet.
        // An empty lab chip (e.g. AI → Anthropic) after industry stock exists is a real empty, not fetching.
        boolean industryStocked = store.hasRealRows(industry);
        List<NewsRow> rows = withoutDismissed(
                labRows(industry, sub, store.eligible(industry, sub, since, false)),
                dismissals);
        if (pageNo == 1 && properties.getIngest().isEnabled()) {
            coordinator.refreshInBackground(industry, sub);
            if (rows.isEmpty()) {
                boolean prod = environment.acceptsProfiles(Profiles.of("prod"));
                seed.load(industry, prod, true);
                industryStocked = industryStocked || store.hasRealRows(industry);
                List<NewsRow> samples = store.eligible(industry, sub, since, true);
                if (!samples.isEmpty()) {
                    industryStocked = true;
                }
                rows = withoutDismissed(labRows(industry, sub, samples), dismissals);
            }
        }
        refreshRulesScores(rows, now);
        // Gate the full month pool BEFORE BrowseOptions filtering (window, signal, country,
        // businessOnly, minImpact) so filters and pagination are never starved by a premature cap.
        rows = relevance.gate(industry, rows, now, hidden, MAX_POOL);
        Prepared prepared = prepareBrowse(rows, pageNo, pageSize, now, code, !industryStocked, industry, opts);
        String freshness = prepared.freshness();
        Map<String, Object> body = payload(
                industry,
                sub,
                pageSize,
                pageNo,
                prepared.total(),
                prepared.windowDays(),
                freshness,
                prepared.ranked(),
                now,
                code,
                prepared.countries(),
                opts);
        if (prepared.paintFirst() > 0) {
            body.put("paintFirst", prepared.paintFirst());
        }
        if (!"warming_up".equals(freshness) && !prepared.ranked().items().isEmpty()) {
            cache.put(key, new Cached(body, now.plusSeconds(Math.max(properties.getRank().getCacheSeconds(), 1))));
            scheduleRuleBackfill(prepared.ranked().items(), now);
        }
        return body;
    }

    public Map<String, Object> defaults(int limit, String country, NewsViewer viewer) {
        return defaults(limit, country, viewer, 1, BrowseOptions.defaults());
    }

    public Map<String, Object> defaults(int limit, String country, NewsViewer viewer, int page, BrowseOptions options) {
        Instant now = Instant.now();
        int pageSize = clampPageSize(limit);
        int pageNo = Math.max(1, page);
        BrowseOptions opts = options == null ? BrowseOptions.defaults() : options;
        String code = country == null || country.isBlank() ? null : country;
        NewsViewer who = viewer == null ? NewsViewer.of(null, null) : viewer;
        String key = who.cacheKey() + "|default|" + pageSize + "|" + pageNo
                + "|" + (code == null ? "" : code) + "|" + opts.cacheKey();
        Cached cached = cache.get(key);
        if (cached != null && cached.expires().isAfter(now)) {
            return cached.body();
        }
        NewsStore.Dismissals dismissals = store.loadDismissals(who);
        Set<UUID> hidden = who.userId() == null ? Set.of() : store.loadHiddenSources(who.userId());
        Instant since = now.minus(Duration.ofDays(BROWSE_LOOKBACK_DAYS));
        List<CompletableFuture<List<NewsRow>>> pending = new ArrayList<>();
        for (String[] pool : DEFAULT_POOLS) {
            pending.add(CompletableFuture.supplyAsync(
                    () -> gateIndustry(pool[0], pool[1], since, dismissals, hidden, now),
                    browsePools));
        }
        List<NewsRow> pooled = new ArrayList<>();
        for (CompletableFuture<List<NewsRow>> job : pending) {
            pooled.addAll(awaitPool(job));
        }
        if (pageNo == 1 && properties.getIngest().isEnabled()) {
            coordinator.refreshInBackground("AI", null);
        }
        if (pooled.isEmpty()) {
            Map<String, Object> filled = new LinkedHashMap<>(
                    industry("AI", null, pageSize, "products", code, who, pageNo, opts));
            filled.put("category", "Default");
            filled.put("label", "Top searched product news");
            filled.put("isDefaultNews", true);
            return filled;
        }
        Prepared prepared = prepareBrowse(pooled, pageNo, pageSize, now, code, true, "Default", opts);
        Map<String, Object> body = payload(
                "Default",
                null,
                pageSize,
                pageNo,
                prepared.total(),
                prepared.windowDays(),
                prepared.freshness(),
                prepared.ranked(),
                now,
                code,
                prepared.countries(),
                opts);
        if (prepared.paintFirst() > 0) {
            body.put("paintFirst", prepared.paintFirst());
        }
        body.put("label", "Top searched product news");
        body.put("isDefaultNews", true);
        if (!"warming_up".equals(prepared.freshness()) && !prepared.ranked().items().isEmpty()) {
            cache.put(key, new Cached(body, now.plusSeconds(Math.max(properties.getRank().getCacheSeconds(), 1))));
            scheduleRuleBackfill(prepared.ranked().items(), now);
        }
        return body;
    }

    /**
     * Relevance-gated month pools per industry for one viewer (dismissals and hidden
     * sources removed). Reads stored rows only; never starts an ingest.
     */
    public Map<String, List<NewsRow>> gatedPools(List<String> industries, NewsViewer viewer, Instant now, int topN) {
        NewsViewer who = viewer == null ? NewsViewer.of(null, null) : viewer;
        Instant when = now == null ? Instant.now() : now;
        NewsStore.Dismissals dismissals = store.loadDismissals(who);
        Set<UUID> hidden = who.userId() == null ? Set.of() : store.loadHiddenSources(who.userId());
        Instant since = when.minus(Duration.ofDays(BROWSE_LOOKBACK_DAYS));
        Map<String, List<NewsRow>> out = new LinkedHashMap<>();
        for (String industry : industries == null ? List.<String>of() : industries) {
            List<NewsRow> rows = withoutDismissed(store.eligible(industry, null, since, false), dismissals);
            refreshRulesScores(rows, when);
            out.put(industry, relevance.gate(industry, rows, when, hidden, topN));
        }
        return out;
    }

    public void invalidateViewer(NewsViewer viewer) {
        if (viewer == null) {
            return;
        }
        String prefix = viewer.cacheKey() + "|";
        cache.keySet().removeIf(key -> key.startsWith(prefix));
    }

    /**
     * Asynchronously runs the cheap batch LIGHT NewsClassifier on up to 20 rule-scored rows
     * currently shown on the feed so legacy rows get upfront opportunity screening without adding latency.
     */
    private void scheduleRuleBackfill(List<NewsRow> visible, Instant now) {
        if (classifier == null || !classifier.isLlmEnabled() || visible == null || visible.isEmpty()) {
            return;
        }
        List<NewsRow> candidates = new ArrayList<>();
        Map<UUID, String> snippets = new LinkedHashMap<>();
        for (NewsRow row : visible) {
            if (row == null || row.id() == null) {
                continue;
            }
            String scored = row.scoredBy() == null ? "" : row.scoredBy();
            if ("llm".equals(scored) || "github".equals(scored) || "gate_rejected".equals(scored)) {
                continue;
            }
            if (!worthIdea(row) || !backfillAttempted.add(row.id())) {
                continue;
            }
            candidates.add(row);
            snippets.put(row.id(), row.summary() == null ? "" : row.summary());
            if (candidates.size() >= 20) {
                break;
            }
        }
        if (candidates.isEmpty() || !backfillRunning.compareAndSet(false, true)) {
            return;
        }
        if (backfillAttempted.size() > 2_000) {
            backfillAttempted.clear();
        }
        classifyBackfill.execute(() -> {
            try {
                classifier.enrich(candidates, snippets, now);
                boolean updated = false;
                for (NewsRow row : candidates) {
                    if ("llm".equals(row.scoredBy())) {
                        store.updateScore(row);
                        updated = true;
                    }
                }
                if (updated) {
                    cache.clear();
                }
            } catch (Exception ignored) {
                // Best-effort background backfill; never affect live browse traffic.
            } finally {
                backfillRunning.set(false);
            }
        });
    }

    /**
     * Re-applies the current rules cap to stored rule scores so a config change
     * (e.g. rules-cap 55 → 100) shows up without re-ingest. LLM and gate-rejected scores stay as stored.
     */
    static void refreshRulesScores(List<NewsRow> rows, NewsProperties.Rank rank, Instant now) {
        if (rows == null || rows.isEmpty() || rank == null) {
            return;
        }
        for (NewsRow row : rows) {
            if (row == null || "llm".equals(row.scoredBy()) || "github".equals(row.scoredBy())
                    || "gate_rejected".equals(row.scoredBy())) {
                continue;
            }
            String detected = SignalRules.detect(row.title());
            if (SignalRules.isFyi(detected) || "other".equals(row.signalType()) || row.signalType() == null) {
                row.signalType(detected);
                if (SignalRules.isFyi(detected)) {
                    row.whyIdea(SignalRules.whyIdea(detected, row.industry(), row.title()));
                }
            } else {
                row.signalType(NewsRelevanceService.normalizeSignal(row.signalType()));
            }
            OpportunityScorer.Parts parts = OpportunityScorer.score(
                    rank,
                    row.signalType(),
                    row.specificity(),
                    row.indiaRelevance(),
                    SignalRules.actionability(row.signalType()),
                    row.publishedAt(),
                    now,
                    true);
            row.opportunityScore(parts.total());
        }
    }

    /**
     * A sub chip should show that specialty's news. Parent industry rows are often
     * stored without a sub, so they would otherwise fill every chip with generic news.
     */
    static List<NewsRow> labRows(String industry, String sub, List<NewsRow> rows) {
        if (sub == null || sub.isBlank() || rows == null || rows.isEmpty()) {
            return rows == null ? List.of() : rows;
        }
        return rows.stream().filter(row -> NewsSubMatcher.matches(industry, sub, row)).toList();
    }

    static List<NewsRow> withoutDismissed(List<NewsRow> rows, NewsStore.Dismissals dismissals) {
        if (rows == null || rows.isEmpty()) {
            return rows == null ? List.of() : rows;
        }
        if (dismissals == null) {
            return rows;
        }
        Set<UUID> ids = dismissals.itemIds() == null ? Set.of() : dismissals.itemIds();
        Set<String> urls = dismissals.urls() == null ? Set.of() : dismissals.urls();
        if (ids.isEmpty() && urls.isEmpty()) {
            return rows;
        }
        List<NewsRow> out = new ArrayList<>();
        for (NewsRow row : rows) {
            if (row == null) {
                continue;
            }
            if (row.id() != null && ids.contains(row.id())) {
                continue;
            }
            if (row.url() != null && urls.contains(row.url())) {
                continue;
            }
            out.add(row);
        }
        return out;
    }

    /** Newest first within the lookback; estimated dates stay out of the browse list. */
    static List<NewsRow> chronological(List<NewsRow> rows) {
        if (rows == null || rows.isEmpty()) {
            return List.of();
        }
        List<NewsRow> dated = new ArrayList<>();
        for (NewsRow row : rows) {
            if (row == null || row.dateEstimated() || row.publishedAt() == null) {
                continue;
            }
            dated.add(row);
        }
        dated.sort(Comparator.comparing(NewsRow::publishedAt, Comparator.nullsLast(Comparator.reverseOrder())));
        if (dated.size() > MAX_POOL) {
            return new ArrayList<>(dated.subList(0, MAX_POOL));
        }
        return dated;
    }

    /**
     * GitHub projects: rotate the chronological list every 3 hours and spread
     * owners so page 1 is not locked to the same facebook/microsoft megarepos.
     */
    static List<NewsRow> githubBrowseOrder(List<NewsRow> rows, Instant now) {
        List<NewsRow> dated = chronological(rows);
        if (dated.size() < 2) {
            return dated;
        }
        Instant when = now == null ? Instant.now() : now;
        long slot = Math.max(0, when.getEpochSecond()) / 10_800L;
        int offset = (int) Math.floorMod(slot, dated.size());
        List<NewsRow> rotated = new ArrayList<>(dated.size());
        rotated.addAll(dated.subList(offset, dated.size()));
        rotated.addAll(dated.subList(0, offset));
        return diversifyGithubOwners(rotated);
    }

    static List<NewsRow> diversifyGithubOwners(List<NewsRow> ordered) {
        if (ordered == null || ordered.isEmpty()) {
            return List.of();
        }
        List<NewsRow> first = new ArrayList<>();
        List<NewsRow> rest = new ArrayList<>();
        Set<String> owners = new HashSet<>();
        for (NewsRow row : ordered) {
            String owner = githubOwner(row == null ? null : row.title());
            if (!owner.isEmpty() && owners.contains(owner)) {
                rest.add(row);
                continue;
            }
            if (!owner.isEmpty()) {
                owners.add(owner);
            }
            first.add(row);
        }
        first.addAll(rest);
        return first;
    }

    static String githubOwner(String title) {
        if (title == null || title.isBlank()) {
            return "";
        }
        String name = title.trim();
        int slash = name.indexOf('/');
        if (slash <= 0) {
            return name.toLowerCase(Locale.ROOT);
        }
        return name.substring(0, slash).toLowerCase(Locale.ROOT);
    }

    static PageSlice slice(List<NewsRow> ordered, int page, int pageSize) {
        int size = Math.max(1, pageSize);
        int pageNo = Math.max(1, page);
        int total = ordered == null ? 0 : ordered.size();
        if (total == 0) {
            return new PageSlice(List.of(), 0, pageNo, size, 0, false);
        }
        int totalPages = (total + size - 1) / size;
        if (pageNo > totalPages) {
            pageNo = totalPages;
        }
        int from = (pageNo - 1) * size;
        int to = Math.min(from + size, total);
        return new PageSlice(ordered.subList(from, to), total, pageNo, size, totalPages, pageNo < totalPages);
    }

    static int clampPageSize(int limit) {
        if (limit <= 0) {
            return DEFAULT_PAGE_SIZE;
        }
        return Math.min(Math.max(limit, 1), MAX_PAGE_SIZE);
    }

    /** GitHub projects are worldwide — never scope them to India or any country. */
    static String resolveBrowseCountry(String industry, String country) {
        if ("GitHub".equals(industry) || country == null || country.isBlank()) {
            return null;
        }
        return country;
    }

    /**
     * Progressive browse windows: 1 day → 7 days → 30 days, capped by the request.
     */
    static int[] windowsFor(int requested) {
        int cap = requested <= 0 ? BROWSE_LOOKBACK_DAYS : Math.min(requested, BROWSE_LOOKBACK_DAYS);
        int[] all = {1, 7, 30};
        List<Integer> steps = new ArrayList<>();
        for (int day : all) {
            if (day < cap) {
                steps.add(day);
            }
        }
        steps.add(cap);
        return steps.stream().mapToInt(Integer::intValue).toArray();
    }

    /**
     * Page 1 paints the narrowest non-empty window first, then fills from the month.
     * Returns empty with warming_up only when nothing is stored for the industry yet.
     */
    static FirstPage firstPage(List<NewsRow> ordered, int pageSize, Instant now) {
        return firstPage(ordered, pageSize, now, true);
    }

    static FirstPage firstPage(List<NewsRow> ordered, int pageSize, Instant now, boolean warmingAllowed) {
        int size = Math.max(1, pageSize);
        Instant when = now == null ? Instant.now() : now;
        int usedDays = BROWSE_LOOKBACK_DAYS;
        List<NewsRow> firstSlice = List.of();
        for (int days : new int[]{1, 7, 30}) {
            List<NewsRow> slice = withinDays(ordered, days, when);
            if (!slice.isEmpty()) {
                firstSlice = slice;
                usedDays = days;
                break;
            }
        }
        List<NewsRow> page = new ArrayList<>();
        for (NewsRow row : firstSlice) {
            if (page.size() >= size) {
                break;
            }
            page.add(row);
        }
        int paintFirst = page.size();
        if (page.size() < size && ordered != null) {
            for (NewsRow row : ordered) {
                if (page.size() >= size) {
                    break;
                }
                if (page.contains(row)) {
                    continue;
                }
                page.add(row);
            }
        }
        if (page.isEmpty()) {
            String freshness = warmingAllowed
                    ? "warming_up"
                    : FreshnessGate.labelForDays(BROWSE_LOOKBACK_DAYS);
            return new FirstPage(List.of(), 0, BROWSE_LOOKBACK_DAYS, freshness);
        }
        return new FirstPage(page, paintFirst, usedDays, FreshnessGate.labelForDays(usedDays));
    }

    /**
     * GitHub page 1 must keep the rotated/diversified order. The news 1d→7d window
     * would collapse back to today's inserts and re-clump same-owner repos that
     * diversifyGithubOwners had already spread apart.
     */
    static FirstPage githubFirstPage(List<NewsRow> ordered, int pageSize, boolean warmingAllowed) {
        int size = Math.max(1, pageSize);
        if (ordered == null || ordered.isEmpty()) {
            String freshness = warmingAllowed
                    ? "warming_up"
                    : FreshnessGate.labelForDays(BROWSE_LOOKBACK_DAYS);
            return new FirstPage(List.of(), 0, BROWSE_LOOKBACK_DAYS, freshness);
        }
        int to = Math.min(size, ordered.size());
        List<NewsRow> page = new ArrayList<>(ordered.subList(0, to));
        return new FirstPage(page, page.size(), BROWSE_LOOKBACK_DAYS,
                FreshnessGate.labelForDays(BROWSE_LOOKBACK_DAYS));
    }

    static List<NewsRow> withinDays(List<NewsRow> rows, int days, Instant now) {
        if (rows == null || rows.isEmpty()) {
            return List.of();
        }
        Instant cutoff = now.minus(Duration.ofDays(Math.max(days, 1)));
        List<NewsRow> out = new ArrayList<>();
        for (NewsRow row : rows) {
            if (row == null || row.publishedAt() == null) {
                continue;
            }
            if (!row.publishedAt().isBefore(cutoff)) {
                out.add(row);
            }
        }
        return out;
    }

    private static List<NewsRow> awaitPool(CompletableFuture<List<NewsRow>> job) {
        try {
            return job.join();
        } catch (CompletionException ex) {
            Throwable cause = ex.getCause() == null ? ex : ex.getCause();
            if (cause instanceof RuntimeException runtime) {
                throw runtime;
            }
            if (cause instanceof Error error) {
                throw error;
            }
            throw ex;
        }
    }

    private List<NewsRow> gateIndustry(
            String industry,
            String sub,
            Instant since,
            NewsStore.Dismissals dismissals,
            Set<UUID> hidden,
            Instant now
    ) {
        List<NewsRow> rows = withoutDismissed(store.eligible(industry, sub, since, false), dismissals);
        refreshRulesScores(rows, now);
        return relevance.gate(industry, rows, now, hidden, NewsRelevanceService.DEFAULT_TOP_N);
    }

    private void refreshRulesScores(List<NewsRow> rows, Instant now) {
        refreshRulesScores(rows, properties.getRank(), now);
    }

    /** True when the story names a buyer a small team can serve; GitHub projects always do. */
    static boolean worthIdea(NewsRow row) {
        if (row == null) {
            return false;
        }
        boolean github = "github.com".equalsIgnoreCase(row.domain() == null ? "" : row.domain().trim());
        if (github) {
            return true;
        }
        if ("gate_rejected".equalsIgnoreCase(row.scoredBy())) {
            return false;
        }
        if (row.weakSignal()) {
            return false;
        }
        if (row.opportunityScore() > 0 && row.opportunityScore() < 25) {
            return false;
        }
        return SignalRules.worthIdea(NewsRelevanceService.buyerSignal(row, row.signals()));
    }

    /** Scores every row and drops the ones outside the window, signal, business, or impact filters. */
    static List<NewsRow> filterAndScore(List<NewsRow> rows, BrowseOptions options, NewsProperties.Rank rank, Instant now) {
        if (rows == null || rows.isEmpty()) {
            return List.of();
        }
        Instant when = now == null ? Instant.now() : now;
        Instant cutoff = when.minus(Duration.ofDays(Math.max(1, options.windowDays())));
        List<NewsRow> out = new ArrayList<>();
        for (NewsRow row : rows) {
            if (row == null) {
                continue;
            }
            if (options.windowDays() < BROWSE_LOOKBACK_DAYS
                    && (row.publishedAt() == null || row.publishedAt().isBefore(cutoff))) {
                continue;
            }
            String signal = NewsRelevanceService.normalizeSignal(row.signalType());
            if (!options.signals().isEmpty() && !options.signals().contains(signal)) {
                continue;
            }
            boolean worth = worthIdea(row);
            if (options.businessOnly() && !worth) {
                continue;
            }
            ImpactScorer.Result impact = ImpactScorer.score(row, worth, rank, when);
            if (impact.total() < options.minImpact()) {
                continue;
            }
            row.impact(impact);
            out.add(row);
        }
        return out;
    }

    /**
     * Orders by the chosen sort, newest first on ties. {@code top} spreads page 1
     * so one outlet or signal type cannot fill it.
     */
    static List<NewsRow> impactOrder(List<NewsRow> rows, String sort, int pageSize) {
        List<NewsRow> dated = new ArrayList<>();
        for (NewsRow row : rows == null ? List.<NewsRow>of() : rows) {
            if (row != null && !row.dateEstimated() && row.publishedAt() != null && row.impact() != null) {
                dated.add(row);
            }
        }
        dated.sort(sortOrder(sort));
        if (dated.size() > MAX_POOL) {
            dated = new ArrayList<>(dated.subList(0, MAX_POOL));
        }
        if (!BrowseOptions.SORT_TOP.equals(sort) || dated.size() <= pageSize) {
            return dated;
        }
        List<NewsRow> first = NewsRanker.diversify(dated, Math.max(1, pageSize));
        List<NewsRow> ordered = new ArrayList<>(first);
        for (NewsRow row : dated) {
            if (!first.contains(row)) {
                ordered.add(row);
            }
        }
        return ordered;
    }

    /** Scored rows only (impact set, publishedAt present). Ties go newest first. */
    static Comparator<NewsRow> sortOrder(String sort) {
        Comparator<NewsRow> byTotal = Comparator.comparingInt((NewsRow r) -> r.impact().total()).reversed();
        Comparator<NewsRow> primary = switch (sort == null ? BrowseOptions.SORT_TOP : sort) {
            case BrowseOptions.SORT_POPULAR -> Comparator.comparingInt((NewsRow r) -> r.impact().coverageCount())
                    .reversed().thenComparing(byTotal);
            case BrowseOptions.SORT_BUSINESS -> Comparator.comparingInt((NewsRow r) -> r.impact().business())
                    .reversed().thenComparing(byTotal);
            case BrowseOptions.SORT_NEWEST -> Comparator.comparing(NewsRow::publishedAt, Comparator.reverseOrder());
            default -> byTotal;
        };
        return primary.thenComparing(NewsRow::publishedAt, Comparator.reverseOrder());
    }

    private Prepared prepareBrowse(
            List<NewsRow> rows,
            int page,
            int pageSize,
            Instant now,
            String country,
            boolean warmingAllowed,
            String industry,
            BrowseOptions options
    ) {
        CountrySignals.assignMissing(rows);
        boolean github = "GitHub".equals(industry);
        List<Map<String, Object>> countries = github
                ? List.of()
                : new ArrayList<>(CountrySignals.options(rows));
        if (!github) {
            CountrySignals.ensureOption(countries, country);
        }
        List<NewsRow> scoped = filterAndScore(
                github ? rows : CountrySignals.matching(rows, country), options, properties.getRank(), now);
        int pageNo = Math.max(1, page);
        if (!options.newest()) {
            List<NewsRow> ordered = impactOrder(scoped, options.sort(), pageSize);
            PageSlice pageSlice = slice(ordered, pageNo, pageSize);
            String freshness = ordered.isEmpty() && warmingAllowed
                    ? "warming_up"
                    : FreshnessGate.labelForDays(options.windowDays());
            return new Prepared(
                    new NewsRanker.Ranked(pageSlice.items(), browseMessage(pageSlice.total(), industry)),
                    countries,
                    pageSlice.total(),
                    pageSlice.page(),
                    pageSlice.pageSize(),
                    pageSlice.totalPages(),
                    pageSlice.hasMore(),
                    options.windowDays(),
                    freshness,
                    0);
        }
        List<NewsRow> ordered = github ? githubBrowseOrder(scoped, now) : chronological(scoped);
        if (pageNo == 1) {
            FirstPage first = github
                    ? githubFirstPage(ordered, pageSize, warmingAllowed)
                    : firstPage(ordered, pageSize, now, warmingAllowed);
            String message = browseMessage(ordered.size(), industry);
            return new Prepared(
                    new NewsRanker.Ranked(first.items(), message),
                    countries,
                    ordered.size(),
                    1,
                    pageSize,
                    ordered.isEmpty() ? 0 : (ordered.size() + pageSize - 1) / pageSize,
                    ordered.size() > first.items().size(),
                    first.windowDays(),
                    first.freshness(),
                    first.paintFirst());
        }
        PageSlice pageSlice = slice(ordered, pageNo, pageSize);
        return new Prepared(
                new NewsRanker.Ranked(pageSlice.items(), browseMessage(pageSlice.total(), industry)),
                countries,
                pageSlice.total(),
                pageSlice.page(),
                pageSlice.pageSize(),
                pageSlice.totalPages(),
                pageSlice.hasMore(),
                BROWSE_LOOKBACK_DAYS,
                FreshnessGate.labelForDays(BROWSE_LOOKBACK_DAYS),
                0);
    }

    private static String browseMessage(int total) {
        return browseMessage(total, null);
    }

    private static String browseMessage(int total, String industry) {
        if (total == 0) {
            return "GitHub".equals(industry)
                    ? "No famous GitHub projects fetched yet — try again in a minute."
                    : "No business-relevant news from pack sources yet.";
        }
        if (total < 3) {
            return "Fewer than 3 relevant items right now — we do not pad with junk.";
        }
        return "";
    }

    private Map<String, Object> payload(
            String industry,
            String sub,
            int pageSize,
            int page,
            int total,
            int windowDays,
            String freshness,
            NewsRanker.Ranked ranked,
            Instant now,
            String country,
            List<Map<String, Object>> countries,
            BrowseOptions options
    ) {
        int totalPages = total <= 0 ? 0 : (total + pageSize - 1) / pageSize;
        int pageNo = totalPages == 0 ? 1 : Math.min(Math.max(page, 1), Math.max(totalPages, 1));
        List<Map<String, Object>> items = new ArrayList<>();
        int index = (pageNo - 1) * pageSize + 1;
        for (NewsRow row : ranked.items()) {
            items.add(item(row, index, now));
            index++;
        }
        String scope = sub == null || sub.isBlank() ? industry : sub;
        String label = "GitHub".equals(industry) ? scope + " projects" : scope + " products";
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("results", items);
        body.put("items", items);
        body.put("freshness", freshness);
        body.put("requested", pageSize);
        body.put("returned", items.size());
        body.put("page", pageNo);
        body.put("pageSize", pageSize);
        body.put("total", total);
        body.put("totalPages", totalPages);
        body.put("hasMore", pageNo < totalPages);
        body.put("message", ranked.message());
        body.put("category", industry);
        body.put("sub", sub);
        body.put("label", label);
        body.put("query", industry);
        body.put("regionPreference", "Worldwide, India prioritized");
        body.put("country", country);
        body.put("countryName", CountrySignals.name(country));
        body.put("countries", countries == null ? List.of() : countries);
        body.put("isDefaultNews", false);
        body.put("sort", options.sort());
        body.put("filters", options.filtersMap());
        body.put("windowDays", Math.max(1, windowDays));
        if (country != null && items.isEmpty()) {
            body.put("message", "No findings for " + CountrySignals.name(country) + " right now.");
        }
        return body;
    }

    /** One news card as the API returns it. */
    static Map<String, Object> item(NewsRow row, int rank, Instant now) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("id", row.id() == null ? "n-" + rank : row.id().toString());
        item.put("rank", rank);
        item.put("title", row.title());
        item.put("url", row.url());
        item.put("source", row.sourceName() == null || row.sourceName().isBlank() ? row.domain() : row.sourceName());
        item.put("domain", row.domain());
        item.put("host", row.domain());
        item.put("publishedAt", row.publishedAt() == null ? null : row.publishedAt().toString());
        item.put("ageLabel", NewsTexts.ageLabel(row.publishedAt(), now));
        String signal = NewsRelevanceService.normalizeSignal(row.signalType());
        item.put("signalType", signal);
        boolean github = "github.com".equalsIgnoreCase(row.domain() == null ? "" : row.domain().trim());
        String detail = github ? GitHubRepoMapper.projectDetail(row.summary()) : "";
        String buyerShift = github ? "" : resolveBuyerShift(row);
        item.put("why", buyerShift);
        item.put("buyerShift", buyerShift);
        item.put("worthIdea", worthIdea(row));
        item.put("description", !detail.isBlank() ? detail : row.summary());
        ImpactScorer.Result impact = row.impact();
        item.put("opportunityScore", impact == null ? row.opportunityScore() : impact.total());
        item.put("impactBusiness", impact == null ? row.opportunityScore() : impact.business());
        item.put("badges", impact == null ? List.of() : impact.badges());
        item.put("coverageCount", impact == null ? ImpactScorer.coverageCount(row) : impact.coverageCount());
        item.put("weakSignal", row.weakSignal());
        item.put("scoredBy", row.scoredBy());
        item.put("sample", row.sample());
        item.put("industry", row.industry());
        item.put("sub", row.sub());
        item.put("country", github ? null : row.country());
        item.put("countryName", github ? null : CountrySignals.name(row.country()));
        item.put("sourceId", row.sourceId() == null ? null : row.sourceId().toString());
        return item;
    }

    /** Real buyer-shift micro-line: prefers non-template whyIdea, then clean excerpt first sentence. */
    static String resolveBuyerShift(NewsRow row) {
        if (row == null) {
            return "";
        }
        String storedWhy = row.whyIdea() == null ? "" : row.whyIdea().trim();
        if (!storedWhy.isBlank() && !SignalRules.isTemplateWhy(storedWhy)) {
            return truncateLine(storedWhy, 130);
        }
        String summary = row.summary() == null ? "" : row.summary().trim();
        if (!summary.isBlank() && !isOwnSummaryFiller(summary)) {
            String first = firstSentence(summary);
            if (first.length() >= 24 && !first.equalsIgnoreCase(row.title() == null ? "" : row.title().trim())) {
                return truncateLine(first, 130);
            }
        }
        return "";
    }

    private static boolean isOwnSummaryFiller(String summary) {
        String lower = summary.toLowerCase(Locale.ROOT);
        return (lower.startsWith("a ") || lower.startsWith("an ")) && lower.contains(" from ") && lower.endsWith(".");
    }

    private static String firstSentence(String text) {
        String clean = text.replaceAll("\\s+", " ").trim();
        int idx = clean.indexOf(". ");
        if (idx > 20 && idx < 130) {
            return clean.substring(0, idx + 1).trim();
        }
        return clean;
    }

    private static String truncateLine(String text, int max) {
        String clean = text.replaceAll("\\s+", " ").trim();
        if (clean.length() <= max) {
            return clean;
        }
        int cut = clean.lastIndexOf(' ', max - 3);
        return (cut > 30 ? clean.substring(0, cut) : clean.substring(0, max - 3)).trim() + "...";
    }

    private record Prepared(
            NewsRanker.Ranked ranked,
            List<Map<String, Object>> countries,
            int total,
            int page,
            int pageSize,
            int totalPages,
            boolean hasMore,
            int windowDays,
            String freshness,
            int paintFirst
    ) {
    }

    record FirstPage(List<NewsRow> items, int paintFirst, int windowDays, String freshness) {
    }

    record PageSlice(List<NewsRow> items, int total, int page, int pageSize, int totalPages, boolean hasMore) {
    }

    private record Cached(Map<String, Object> body, Instant expires) {
    }
}

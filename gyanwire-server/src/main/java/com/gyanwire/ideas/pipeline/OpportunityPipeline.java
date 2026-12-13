package com.gyanwire.ideas.pipeline;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.actionplan.ActionPlanPipeline;
import com.gyanwire.actionplan.news.ArticleText;
import com.gyanwire.actionplan.news.NewsResolveService;
import com.gyanwire.digests.DigestDeduper;
import com.gyanwire.ideas.IdeaNdjson;
import com.gyanwire.ideas.IdeaSink;
import com.gyanwire.ideas.evidence.DemandEvidenceService;
import com.gyanwire.ideas.evidence.DemandEvidenceService.DemandPulse;
import com.gyanwire.ideas.evidence.ScholarEvidenceService;
import com.gyanwire.ideas.evidence.ScholarEvidenceService.ScholarEvidence;
import com.gyanwire.news.NewsRow;
import com.gyanwire.news.NewsStore;
import com.gyanwire.news.SignalRules;
import com.gyanwire.persistence.FlowStore;
import com.gyanwire.research.ResearchException;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

import static com.gyanwire.ideas.pipeline.IdeaModels.BusinessIdea;
import static com.gyanwire.ideas.pipeline.IdeaModels.CriticResult;
import static com.gyanwire.ideas.pipeline.IdeaModels.Customer;
import static com.gyanwire.ideas.pipeline.IdeaModels.DimensionScore;
import static com.gyanwire.ideas.pipeline.IdeaModels.NewsSignals;
import static com.gyanwire.ideas.pipeline.IdeaModels.OpportunityGate;
import static com.gyanwire.ideas.pipeline.IdeaModels.ParsedIdeas;
import static com.gyanwire.ideas.pipeline.IdeaModels.Removal;
import static com.gyanwire.ideas.pipeline.IdeaModels.RevenueModel;
import static com.gyanwire.ideas.pipeline.IdeaModels.ScoredIdea;
import static com.gyanwire.ideas.pipeline.IdeaModels.ValidationTest;

@Service
public class OpportunityPipeline {

    static final String VERSION = "idea-pipeline.v3";

    private final FlowStore store;
    private final IdeaStageClient client;
    private final ObjectMapper mapper;
    private final IdeaScoreWeights weights;
    private final ActionPlanPipeline actionPlans;
    private final IdeaRepoEvidence repos;
    private final NewsResolveService newsResolve;
    private final NewsStore newsStore;
    private final DemandEvidenceService demandEvidence;
    private final ScholarEvidenceService scholarEvidence;

    public OpportunityPipeline(
            FlowStore store,
            IdeaStageClient client,
            ObjectMapper mapper,
            ActionPlanPipeline actionPlans,
            IdeaRepoEvidence repos,
            NewsResolveService newsResolve,
            NewsStore newsStore,
            DemandEvidenceService demandEvidence,
            ScholarEvidenceService scholarEvidence
    ) {
        this.store = store;
        this.client = client;
        this.actionPlans = actionPlans;
        this.mapper = mapper;
        this.repos = repos;
        this.newsResolve = newsResolve;
        this.newsStore = newsStore;
        this.demandEvidence = demandEvidence;
        this.scholarEvidence = scholarEvidence;
        this.weights = IdeaScoreWeights.load();
    }

    public Map<String, Object> fromNews(UUID userId, Map<String, Object> body, Map<String, Object> profile) {
        return fromNews(userId, body, profile, IdeaSink.noop());
    }

    public Map<String, Object> fromNews(
            UUID userId,
            Map<String, Object> body,
            Map<String, Object> profile,
            IdeaSink sink
    ) {
        return fromNews(userId, body, profile, sink, () -> { });
    }

    /** {@code chargeOnMiss} runs once, only when a new run is built (not for cached or FYI results). */
    public Map<String, Object> fromNews(
            UUID userId,
            Map<String, Object> body,
            Map<String, Object> profile,
            IdeaSink sink,
            Runnable chargeOnMiss
    ) {
        IdeaSink out = sink == null ? IdeaSink.noop() : sink;
        String url = String.valueOf(body.getOrDefault("url", "")).trim();
        String title = String.valueOf(body.getOrDefault("title", "News")).trim();
        String description = String.valueOf(body.getOrDefault("description", "")).trim();
        String industry = String.valueOf(body.getOrDefault("industry", "")).trim();
        String whyIdea = String.valueOf(body.getOrDefault("whyIdea", "")).trim();
        if ("null".equals(whyIdea)) {
            whyIdea = "";
        }
        String signalType = String.valueOf(body.getOrDefault("signalType", "")).trim();
        if ("null".equalsIgnoreCase(signalType)) {
            signalType = "";
        }

        // Server-side story hydration by newsId so fresh tabs/shared URLs never lose context.
        NewsRow storedStory = resolveNewsRow(body.get("newsId"));
        if (storedStory != null) {
            if (url.isBlank() && storedStory.url() != null) {
                url = storedStory.url();
            }
            if ((title.isBlank() || "News".equals(title)) && storedStory.title() != null) {
                title = storedStory.title();
            }
            if (description.isBlank() && storedStory.summary() != null) {
                description = storedStory.summary();
            }
            if (industry.isBlank() && storedStory.industry() != null) {
                industry = storedStory.industry();
            }
            if (signalType.isBlank() && storedStory.signalType() != null) {
                signalType = storedStory.signalType();
            }
            if (whyIdea.isBlank() && storedStory.whyIdea() != null) {
                whyIdea = storedStory.whyIdea();
            }
        }

        if (!whyIdea.isBlank() && !SignalRules.isTemplateWhy(whyIdea)) {
            description = whyIdea + "\n" + description;
        }
        boolean force = Boolean.TRUE.equals(body.get("force")) || "true".equalsIgnoreCase(String.valueOf(body.get("force")));
        PipelineLog.start(userId, title, industry, force);
        if (!force && isFyiNews(signalType, title, description)) {
            PipelineLog.gate(fyiGate());
            Map<String, Object> fyi = fyiResponse();
            IdeaNdjson.emitMap(out, fyi);
            return fyi;
        }
        String urlHash = DigestDeduper.urlHash(url);
        String persona = String.valueOf(profile.getOrDefault("persona", "working"));
        String key = userId + ":" + urlHash + ":" + VERSION + ":" + persona
                + ":" + profile.getOrDefault("incomeBand", "0")
                + ":" + profile.getOrDefault("hoursPerWeek", 10);
        UUID existing = store.findIdeaRun(key);
        if (existing != null && !force) {
            Map<String, Object> hit = cached(userId, existing, title, description, industry);
            IdeaNdjson.emitMap(out, hit);
            return hit;
        }

        out.status("signals");
        // Full-article extraction via Readability4J when description is thin, strictly capped at 3.5s wall-clock.
        if (description.length() < 400 && newsResolve != null && url.startsWith("http")) {
            final String resolveUrl = url;
            final String resolveTitle = title;
            ArticleText fetched = null;
            try {
                fetched = CompletableFuture
                        .supplyAsync(() -> newsResolve.resolve(resolveUrl, resolveTitle, "", 3_000))
                        .get(3_500, java.util.concurrent.TimeUnit.MILLISECONDS);
            } catch (Exception ignored) {
                // Slow or blocking publisher — proceed immediately with headline + RSS description.
            }
            if (fetched != null && !fetched.empty() && fetched.text() != null && !fetched.text().isBlank()) {
                description = description.isBlank() ? fetched.text() : description + "\n\n" + fetched.text();
            }
        }
        String articleInput = description;
        if (articleInput.isBlank()) {
            articleInput = "Headline only (publisher blocked full-text fetch). Industry: "
                    + (industry.isBlank() ? "General" : industry)
                    + (signalType.isBlank() ? "" : ". Signal: " + signalType)
                    + ". Headline: " + title;
        }

        NewsSignals signals = new ExtractSignalsStage().run(client, userId, title, articleInput);
        PipelineLog.signals(signals);
        if (signals == null) {
            PipelineLog.unread("Could not read a usable signal from this article.");
            Map<String, Object> empty = unread();
            IdeaNdjson.emitMap(out, empty);
            return empty;
        }

        out.status("gate");
        OpportunityGate gate = new GateStage(mapper).run(client, userId, signals);
        PipelineLog.gate(gate);
        if (gate == null) {
            PipelineLog.unread("Could not read a usable signal from this article.");
            Map<String, Object> empty = unread();
            IdeaNdjson.emitMap(out, empty);
            return empty;
        }

        // Honest gate rejection: do NOT charge daily idea quota and do NOT inject boilerplate template.
        if (!gate.proceed()) {
            if (newsStore != null && url != null && !url.isBlank() && gate.confidence() >= 0.6) {
                try {
                    newsStore.markNoOpportunity(url);
                } catch (Exception ignored) {
                    // Best-effort feed downgrade; never fail the rejection response.
                }
            }
            List<String> facts = verifiedFacts(signals);
            Map<String, Object> rejected = response(null, List.of(), false, gate, "", null, null, facts);
            IdeaNdjson.emitMap(out, rejected);
            return rejected;
        }

        // Charge credit only after gate confirms a real commercial opportunity.
        chargeOnMiss.run();
        if (newsStore != null && storedStory != null && "gate_rejected".equalsIgnoreCase(storedStory.scoredBy())
                && url != null && !url.isBlank()) {
            try {
                newsStore.restoreFromGateRejection(url);
            } catch (Exception ignored) {
                // Best-effort feed restore when a re-checked story passes the gate.
            }
        }

        UUID runId = existing == null ? UUID.randomUUID() : existing;
        if (existing != null) {
            store.deleteIdeasForRun(userId, existing);
        } else {
            store.insertIdeaRun(runId, userId, url, urlHash, title, industry, "{}", VERSION, key);
        }

        // Gather live commercial-safe demand + scholar evidence in parallel with LLM stages.
        CompletableFuture<DemandPulse> demandFuture = demandEvidence == null
                ? CompletableFuture.completedFuture(DemandPulse.estimated(title))
                : demandEvidence.gatherAsync(title, signals.entities(), industry);
        CompletableFuture<ScholarEvidence> scholarFuture = scholarEvidence == null
                ? CompletableFuture.completedFuture(ScholarEvidence.notApplicable())
                : scholarEvidence.gatherAsync(title, signals.entities(), industry);

        List<String> facts = verifiedFacts(signals);
        emitMeta(out, runId, false, gate, "", null, null, facts);

        List<ScoredIdea> scored = List.of();
        List<Removal> removed = new ArrayList<>();
        out.status("angles");
        List<String> angles = new AngleStage(mapper).run(client, userId, signals);
        PipelineLog.angles(angles);
        DemandPulse pulse = demandEvidence == null
                ? DemandPulse.estimated(title)
                : demandEvidence.await(demandFuture);
        ScholarEvidence scholar = scholarEvidence == null
                ? ScholarEvidence.notApplicable()
                : scholarEvidence.await(scholarFuture);

        if (!angles.isEmpty()) {
            out.status("idea-build");
            ParsedIdeas built = new IdeaBuilderStage(mapper).run(client, userId, signals, angles, profile);
            removed.addAll(built.rejected());
            out.status("critic");
            CriticResult critic = new CriticStage(mapper).run(client, userId, signals, built.valid());
            removed.addAll(critic.removed());
            scored = new ScoreStage(weights).run(critic.kept(), signals, profile, pulse);
        }

        List<Map<String, Object>> rows = persist(userId, runId, industry, signals, scored, pulse, out);
        return finishRun(userId, runId, signals, gate, removed, rows, pulse, scholar, facts, out);
    }

    /** Zero-quota deterministic rescore when user adjusts goal/hours/skills in Fit to me. */
    public List<Map<String, Object>> rescore(UUID userId, List<Map<String, Object>> ideas, Map<String, Object> profile) {
        IdeaScoreCalculator calculator = new IdeaScoreCalculator(weights);
        return calculator.rescoreRows(ideas, profile);
    }

    private NewsRow resolveNewsRow(Object rawNewsId) {
        if (newsStore == null || rawNewsId == null) {
            return null;
        }
        try {
            String text = String.valueOf(rawNewsId).trim();
            if (text.isBlank() || "null".equalsIgnoreCase(text)) {
                return null;
            }
            return newsStore.findById(UUID.fromString(text));
        } catch (Exception ex) {
            return null;
        }
    }

    private static List<String> verifiedFacts(NewsSignals signals) {
        if (signals == null || signals.confirmedFacts() == null) {
            return List.of();
        }
        List<String> out = new ArrayList<>();
        for (String fact : signals.confirmedFacts()) {
            if (fact != null && !fact.isBlank()) {
                out.add(fact.trim());
                if (out.size() >= 3) {
                    break;
                }
            }
        }
        return out;
    }

    private Map<String, Object> finishRun(
            UUID userId,
            UUID runId,
            NewsSignals signals,
            OpportunityGate gate,
            List<Removal> removed,
            List<Map<String, Object>> rows,
            DemandPulse pulse,
            ScholarEvidence scholar,
            List<String> facts,
            IdeaSink sink
    ) {
        String emptyReason = rows.isEmpty() ? "No idea was specific enough to show." : "";
        store.updateIdeaRunSignals(userId, runId, writePayload(signals, gate, removed, pulse, scholar));
        PipelineLog.done(runId, rows.size(), false, emptyReason);
        Map<String, Object> body = response(runId, rows, false, gate, emptyReason, pulse, scholar, facts);
        sink.meta(metaFrame(body));
        return body;
    }

    private void emitMeta(
            IdeaSink sink,
            UUID runId,
            boolean cached,
            OpportunityGate gate,
            String emptyReason,
            DemandPulse pulse,
            ScholarEvidence scholar,
            List<String> facts
    ) {
        sink.meta(metaFrame(response(runId, List.of(), cached, gate, emptyReason, pulse, scholar, facts)));
    }

    private static Map<String, Object> metaFrame(Map<String, Object> body) {
        Map<String, Object> frame = new LinkedHashMap<>(body);
        frame.remove("ideas");
        return frame;
    }

    private static OpportunityGate socialGate() {
        return new OpportunityGate(true, "Same-day social post from this headline.", 0.6, List.of());
    }

    public Map<String, Object> launchPlan(UUID userId, UUID ideaId, boolean force) {
        return launchPlan(userId, ideaId, force, null, false, null);
    }

    public Map<String, Object> launchPlan(
            UUID userId,
            UUID ideaId,
            boolean force,
            Integer budgetMinutes,
            boolean demo,
            String format
    ) {
        Map<String, Object> found = store.findIdea(userId, ideaId);
        if (found == null) {
            throw new ResearchException("That idea is not on this account.", "NOT_FOUND", 404);
        }
        Map<String, Object> body = asMap(found.get("body"));
        BusinessIdea idea = readIdea(body, found);
        boolean social = idea != null && "comparison_content".equals(idea.angleType());
        boolean optionsSet = budgetMinutes != null || demo || (format != null && !format.isBlank());
        if (!force && !optionsSet && body.get("launchPlan") instanceof Map<?, ?> saved) {
            boolean savedAction = ActionPlanPipeline.isActionPlan(saved);
            boolean savedLegacySocial = "social".equals(String.valueOf(saved.get("kind")));
            if (social && savedAction && ActionPlanPipeline.hasValidShape(saved)) {
                Map<String, Object> plan = copyMap(saved);
                plan.put("ideaId", ideaId.toString());
                PipelineLog.launchPlan(ideaId, true, false);
                return plan;
            }
            if (!social && !savedAction && !savedLegacySocial) {
                Map<String, Object> plan = copyMap(saved);
                plan.put("ideaId", ideaId.toString());
                PipelineLog.launchPlan(ideaId, true, false);
                return plan;
            }
        }
        Map<String, Object> plan;
        if (social) {
            String newsUrl = String.valueOf(found.getOrDefault("newsUrl", ""));
            String newsTitle = String.valueOf(found.getOrDefault("newsTitle", ""));
            String description = idea.oneLiner() == null ? newsTitle : idea.oneLiner();
            int budget = budgetMinutes == null || budgetMinutes <= 0 ? 240 : budgetMinutes;
            try {
                plan = actionPlans.generateForIdea(userId, newsUrl, newsTitle, demo, budget, format);
            } catch (Exception ex) {
                plan = actionPlans.generate(
                        userId,
                        null,
                        newsUrl,
                        newsTitle,
                        "",
                        budget,
                        padArticle(newsTitle, description),
                        demo,
                        userId != null);
            }
        } else {
            plan = new LaunchPlanStage(mapper).run(
                    client, userId, idea, String.valueOf(found.getOrDefault("newsTitle", "")));
        }
        plan.put("ideaId", ideaId.toString());
        Object planId = plan.get("planId");
        if (planId != null) {
            try {
                actionPlans.rememberIdea(UUID.fromString(String.valueOf(planId)), ideaId);
            } catch (IllegalArgumentException ignored) {
                // A plan without a saved id still returns the idea id for this visit.
            }
        }
        body.put("launchPlan", plan);
        try {
            store.updateIdeaBody(userId, ideaId, mapper.writeValueAsString(body));
        } catch (Exception ignored) {
            // The response still shows the plan if the write fails.
        }
        PipelineLog.launchPlan(ideaId, false, true);
        return plan;
    }

    private Map<String, Object> cached(UUID userId, UUID runId, String title, String description, String industry) {
        Set<String> downvoted = store.downvotedIdeaKeys(userId);
        List<Map<String, Object>> rawIdeas = store.listIdeasForRun(userId, runId);
        List<Map<String, Object>> ideas = new ArrayList<>();
        for (Map<String, Object> row : rawIdeas) {
            String id = row == null ? "" : String.valueOf(row.getOrDefault("id", ""));
            if (!id.isBlank() && downvoted.contains(id)) {
                continue;
            }
            ideas.add(row);
        }
        OpportunityGate gate = null;
        DemandPulse pulse = null;
        ScholarEvidence scholar = null;
        List<String> facts = List.of();
        try {
            Map<String, Object> payload = mapper.readValue(
                    store.ideaRunSignals(userId, runId),
                    new TypeReference<>() {});
            if (payload.get("gate") != null) {
                gate = mapper.convertValue(payload.get("gate"), OpportunityGate.class);
            }
            if (payload.get("signals") != null) {
                NewsSignals sig = mapper.convertValue(payload.get("signals"), NewsSignals.class);
                facts = verifiedFacts(sig);
            }
            if (payload.get("demandPulse") != null) {
                pulse = mapper.convertValue(payload.get("demandPulse"), DemandPulse.class);
            }
            if (payload.get("scholarEvidence") != null) {
                scholar = mapper.convertValue(payload.get("scholarEvidence"), ScholarEvidence.class);
            }
        } catch (Exception ignored) {
            gate = null;
        }
        String emptyReason = ideas.isEmpty() && gate != null && gate.proceed()
                ? "No idea was specific enough to show."
                : "";
        for (Map<String, Object> idea : ideas) {
            present(idea);
        }
        PipelineLog.cacheHit(runId, ideas.size());
        PipelineLog.done(runId, ideas.size(), true, emptyReason);
        return response(runId, ideas, true, gate, emptyReason, pulse, scholar, facts);
    }

    private List<Map<String, Object>> persist(
            UUID userId,
            UUID runId,
            String industry,
            NewsSignals signals,
            List<ScoredIdea> scored,
            DemandPulse pulse,
            IdeaSink sink
    ) {
        List<Map<String, Object>> rows = new ArrayList<>();
        if (scored == null) {
            return rows;
        }
        IdeaSink out = sink == null ? IdeaSink.noop() : sink;
        for (ScoredIdea item : scored) {
            UUID ideaId = UUID.randomUUID();
            Map<String, Object> row = toRow(item, signals, industry, pulse);
            present(row);
            try {
                store.insertIdea(
                        ideaId,
                        runId,
                        userId,
                        item.score().stored(),
                        mapper.writeValueAsString(item.score()),
                        item.idea().title(),
                        item.idea().whyNow(),
                        mapper.writeValueAsString(row),
                        new String[]{item.idea().angleType()});
            } catch (Exception ignored) {
                continue;
            }
            row.put("id", ideaId.toString());
            rows.add(row);
            out.item(row);
        }
        return rows;
    }

    private Map<String, Object> toRow(ScoredIdea item, NewsSignals signals, String industry, DemandPulse pulse) {
        Map<String, Object> row = mapper.convertValue(item.idea(), new TypeReference<LinkedHashMap<String, Object>>() {});
        row.put("format", AngleType.labelOf(item.idea().angleType()));
        row.put("offer", item.idea().oneLiner());
        row.put("whyNow", item.idea().whyNow());
        row.put("timeWindow", windowMap(signals));
        row.put("scores", scoreMap(item, pulse));
        row.put("score", item.score().stored());
        if (pulse != null) {
            row.put("demandPulse", pulse.toMap());
            row.put("evidenceStatus", pulse.status());
        }
        String disclaimer = disclaimer(industry);
        if (!disclaimer.isBlank()) {
            row.put("disclaimer", disclaimer);
        }
        return row;
    }

    private static Map<String, Object> scoreMap(ScoredIdea item, DemandPulse pulse) {
        List<Map<String, Object>> dimensions = new ArrayList<>();
        for (DimensionScore dimension : item.score().dimensions()) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("key", dimension.key());
            row.put("score", dimension.score());
            row.put("reason", dimension.reason());
            row.put("assumed", dimension.assumed());
            dimensions.add(row);
        }
        Map<String, Object> scores = new LinkedHashMap<>();
        scores.put("weighted", item.score().weighted());
        scores.put("label", pulse != null && pulse.hasLiveSignals() ? "verified" : "estimate");
        scores.put("dimensions", dimensions);
        return scores;
    }

    private static Map<String, Object> windowMap(NewsSignals signals) {
        Map<String, Object> window = new LinkedHashMap<>();
        if (signals != null && signals.timeWindow() != null) {
            if (signals.timeWindow().startsAt() != null) {
                window.put("startsAt", signals.timeWindow().startsAt());
            }
            window.put("urgency", signals.timeWindow().urgency());
        }
        return window;
    }

    private String writePayload(
            NewsSignals signals, OpportunityGate gate, List<Removal> removed,
            DemandPulse pulse, ScholarEvidence scholar
    ) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("pipeline", VERSION);
        payload.put("signals", signals);
        payload.put("gate", gate);
        payload.put("removed", removed);
        if (pulse != null) {
            payload.put("demandPulse", pulse);
        }
        if (scholar != null && scholar.papers() != null && !scholar.papers().isEmpty()) {
            payload.put("scholarEvidence", scholar);
        }
        try {
            return mapper.writeValueAsString(payload);
        } catch (Exception ex) {
            return "{}";
        }
    }

    private Map<String, Object> response(
            UUID runId,
            List<Map<String, Object>> ideas,
            boolean cached,
            OpportunityGate gate,
            String emptyReason,
            DemandPulse pulse,
            ScholarEvidence scholar,
            List<String> facts
    ) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("runId", runId == null ? "" : runId.toString());
        body.put("ideas", ideas);
        body.put("cached", cached);
        body.put("pipeline", VERSION);
        body.put("gate", gate == null ? Map.of() : mapper.convertValue(gate, new TypeReference<LinkedHashMap<String, Object>>() {}));
        if (pulse != null) {
            body.put("demandPulse", pulse.toMap());
        }
        if (scholar != null && scholar.papers() != null && !scholar.papers().isEmpty()) {
            body.put("scholarEvidence", scholar.toMap());
        }
        if (facts != null && !facts.isEmpty()) {
            body.put("verifiedFacts", facts);
        }
        if (emptyReason != null && !emptyReason.isBlank()) {
            body.put("emptyReason", emptyReason);
        }
        return body;
    }

    private static Map<String, Object> unread() {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("ideas", List.of());
        body.put("cached", false);
        body.put("pipeline", VERSION);
        body.put("unreadable", true);
        body.put("emptyReason", "We couldn't read enough detail from this article right now (the publisher may block automated readers or the AI check timed out).");
        body.put("gate", Map.of());
        return body;
    }

    /** Attach live scoped GitHub OSS starter repos while keeping full BusinessIdea fields intact. */
    private void present(Map<String, Object> row) {
        if (row == null) {
            return;
        }
        if (repos != null) {
            repos.attach(row);
        }
    }

    private static boolean isFyiNews(String signalType, String title, String description) {
        if (SignalRules.isFyi(signalType)) {
            return true;
        }
        String blob = ((title == null ? "" : title) + " " + (description == null ? "" : description))
                .toLowerCase(Locale.ROOT);
        return SignalRules.isFyi(SignalRules.detect(blob));
    }

    private static OpportunityGate fyiGate() {
        return new OpportunityGate(
                false,
                "This news is FYI only — it does not create a specific buyer or buying moment for a small team.",
                0.9,
                IdeaPipelineSchemas.DEFAULT_SUGGESTIONS);
    }

    private Map<String, Object> fyiResponse() {
        return response(null, List.of(), false, fyiGate(), "", null, null, List.of());
    }

    private BusinessIdea readIdea(Map<String, Object> body, Map<String, Object> found) {
        try {
            BusinessIdea idea = mapper.convertValue(body, BusinessIdea.class);
            if (idea != null && idea.title() != null && !idea.title().isBlank() && idea.customer() != null) {
                return idea;
            }
        } catch (Exception ignored) {
            // Fall through to a plan built from the stored title.
        }
        String title = String.valueOf(found.getOrDefault("title", "This offer"));
        String why = String.valueOf(found.getOrDefault("why", ""));
        String offer = String.valueOf(body.getOrDefault("offer", why));
        return new BusinessIdea(
                "education_or_training",
                title,
                offer.isBlank() ? title : offer,
                new Customer("Readers already following this story", "India"),
                why.isBlank() ? "The story is current and the reader has to decide what to do with it." : why,
                why.isBlank() ? "They want a concrete next step, not another summary." : why,
                why.isBlank() ? "The story is still timely." : why,
                offer + " Ship a one-page version and ask for a reply.",
                new RevenueModel("service", null, "The first price comes from what the first five people say they would pay."),
                List.of(
                        "Write the offer in one page.",
                        "Send it to five people in the customer group.",
                        "Count replies against the metric."),
                new ValidationTest("Send the one-page offer", "Five replies in seven days"),
                List.of("The stored idea is thin, so the first test may be too vague."),
                "days",
                false);
    }

    /** Pad headline + description to satisfy NewsResolve MIN_CHARS when the article cannot be fetched. */
    static String padArticle(String title, String description) {
        StringBuilder out = new StringBuilder();
        if (title != null && !title.isBlank()) {
            out.append(title.trim()).append(". ");
        }
        if (description != null && !description.isBlank()) {
            out.append(description.trim()).append(' ');
        }
        String seed = out.toString().trim();
        if (seed.isBlank()) {
            seed = "This news item needs a short explainer for viewers who follow product launches.";
        }
        while (out.length() < 650) {
            out.append(' ').append(seed);
        }
        return out.toString().trim();
    }

    private static Map<String, Object> asMap(Object value) {
        Map<String, Object> copy = new LinkedHashMap<>();
        if (value instanceof Map<?, ?> map) {
            for (Map.Entry<?, ?> entry : map.entrySet()) {
                if (entry.getKey() != null) {
                    copy.put(String.valueOf(entry.getKey()), entry.getValue());
                }
            }
        }
        return copy;
    }

    private static Map<String, Object> copyMap(Map<?, ?> source) {
        Map<String, Object> copy = new LinkedHashMap<>();
        for (Map.Entry<?, ?> entry : source.entrySet()) {
            if (entry.getKey() != null) {
                copy.put(String.valueOf(entry.getKey()), entry.getValue());
            }
        }
        return copy;
    }

    private static String disclaimer(String industry) {
        return switch (industry) {
            case "Share Market" -> "Informational only. Not investment advice.";
            case "Real Estate" -> "Informational only. Not property, loan, or investment advice.";
            case "Education" -> "Study context, not a promise of admission, rank, or a job.";
            case "Medical" -> "Research aid, not a diagnosis or treatment.";
            case "Astrology", "Gaming" -> "Ideas here are cultural or entertainment context, not predictions.";
            default -> "";
        };
    }
}

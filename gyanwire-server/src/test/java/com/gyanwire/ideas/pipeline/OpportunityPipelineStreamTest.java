package com.gyanwire.ideas.pipeline;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.actionplan.ActionPlanPipeline;
import com.gyanwire.actionplan.news.ArticleText;
import com.gyanwire.actionplan.news.NewsResolveService;
import com.gyanwire.ideas.IdeaSink;
import com.gyanwire.ideas.evidence.DemandEvidenceService;
import com.gyanwire.ideas.evidence.ScholarEvidenceService;
import com.gyanwire.ideas.evidence.DemandEvidenceService.DemandPulse;
import com.gyanwire.news.NewsStore;
import com.gyanwire.persistence.FlowStore;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class OpportunityPipelineStreamTest {

    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    void gateRejectionDoesNotChargeQuotaOrInjectBoilerplateTemplate() throws Exception {
        FlowStore store = mock(FlowStore.class);
        ActionPlanPipeline actionPlans = mock(ActionPlanPipeline.class);
        NewsResolveService newsResolve = mock(NewsResolveService.class);
        when(newsResolve.resolve(anyString(), anyString(), anyString(), anyInt()))
                .thenReturn(ArticleText.empty("skip"));
        DemandEvidenceService demand = mock(DemandEvidenceService.class);
        when(store.findIdeaRun(anyString())).thenReturn(null);

        List<String> clientFeatures = new ArrayList<>();
        List<Map<String, Object>> emitted = new ArrayList<>();
        IdeaSink sink = new IdeaSink() {
            @Override public void status(String stage) { }
            @Override public void meta(Map<String, Object> frame) { }
            @Override public void item(Map<String, Object> row) { emitted.add(row); }
        };

        IdeaStageClient client = (userId, promptVersion, feature, system, user, tier) -> {
            clientFeatures.add(feature);
            try {
                return jsonFor(feature, false);
            } catch (Exception ex) {
                throw new IllegalStateException(ex);
            }
        };

        NewsStore newsStore = mock(NewsStore.class);
        OpportunityPipeline pipeline = new OpportunityPipeline(
                store, client, mapper, actionPlans, mock(IdeaRepoEvidence.class), newsResolve, newsStore,
                demand, mock(ScholarEvidenceService.class));
        AtomicInteger charged = new AtomicInteger();

        Map<String, Object> result = pipeline.fromNews(
                UUID.randomUUID(),
                Map.of(
                        "url", "https://news.example/prepaid-fuel",
                        "title", "HPCL launches a prepaid fuel card for truck fleets",
                        "description", "Fleet owners can load the card today in India.",
                        "industry", "AI"),
                Map.of("persona", "working", "incomeBand", "0", "hoursPerWeek", 10),
                sink,
                charged::incrementAndGet);

        assertThat(charged.get()).as("rejected gate must not charge quota").isZero();
        assertThat(emitted).isEmpty();
        assertThat(clientFeatures).containsExactly("idea-signals", "idea-gate");
        assertThat(result.get("ideas")).asList().isEmpty();
        @SuppressWarnings("unchecked")
        Map<String, Object> gate = (Map<String, Object>) result.get("gate");
        assertThat(gate.get("proceed")).isEqualTo(false);
        verify(newsStore).markNoOpportunity("https://news.example/prepaid-fuel");
        verify(store, never()).insertIdeaRun(any(), any(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString());
    }

    @Test
    void forceRecheckBypassesPriorFyiShortCircuitAndRestoresGateRejectedRow() throws Exception {
        FlowStore store = mock(FlowStore.class);
        ActionPlanPipeline actionPlans = mock(ActionPlanPipeline.class);
        NewsResolveService newsResolve = mock(NewsResolveService.class);
        when(newsResolve.resolve(anyString(), anyString(), anyString(), anyInt()))
                .thenReturn(ArticleText.empty("skip"));
        DemandEvidenceService demand = mock(DemandEvidenceService.class);
        when(demand.gatherAsync(anyString(), any(), anyString()))
                .thenReturn(CompletableFuture.completedFuture(DemandPulse.estimated("Canva Cora")));
        when(demand.await(any())).thenReturn(DemandPulse.estimated("Canva Cora"));
        ScholarEvidenceService scholar = mock(ScholarEvidenceService.class);
        when(scholar.gatherAsync(anyString(), any(), anyString()))
                .thenReturn(CompletableFuture.completedFuture(ScholarEvidenceService.ScholarEvidence.notApplicable()));
        when(scholar.await(any())).thenReturn(ScholarEvidenceService.ScholarEvidence.notApplicable());
        when(store.findIdeaRun(anyString())).thenReturn(null);

        UUID newsId = UUID.randomUUID();
        com.gyanwire.news.NewsRow priorRejected = new com.gyanwire.news.NewsRow()
                .id(newsId)
                .url("https://techcrunch.com/2026/12/08/canva-launches-cora/")
                .title("Canva launches Cora, a new AI assistant")
                .summary("Canva released Cora across its design platform.")
                .industry("AI")
                .signalType("fyi")
                .scoredBy("gate_rejected");
        NewsStore newsStore = mock(NewsStore.class);
        when(newsStore.findById(newsId)).thenReturn(priorRejected);

        IdeaStageClient client = (userId, promptVersion, feature, system, user, tier) -> {
            try {
                if ("idea-signals".equals(feature)) {
                    return jsonFor("idea-signals", true);
                }
                if ("idea-gate".equals(feature)) {
                    return jsonFor("idea-gate", true);
                }
                if ("idea-angles".equals(feature)) {
                    return mapper.readTree("{\"angles\":[\"data_or_tool\"]}");
                }
                return null;
            } catch (Exception ex) {
                throw new IllegalStateException(ex);
            }
        };

        OpportunityPipeline pipeline = new OpportunityPipeline(
                store, client, mapper, actionPlans, mock(IdeaRepoEvidence.class), newsResolve, newsStore,
                demand, scholar);
        AtomicInteger charged = new AtomicInteger();

        Map<String, Object> result = pipeline.fromNews(
                UUID.randomUUID(),
                Map.of(
                        "newsId", newsId.toString(),
                        "url", "https://techcrunch.com/2026/12/08/canva-launches-cora/",
                        "title", "Canva launches Cora, a new AI assistant",
                        "signalType", "fyi",
                        "force", true),
                Map.of("persona", "working", "incomeBand", "0", "hoursPerWeek", 10),
                IdeaSink.noop(),
                charged::incrementAndGet);

        @SuppressWarnings("unchecked")
        Map<String, Object> gate = (Map<String, Object>) result.get("gate");
        assertThat(gate.get("proceed")).isEqualTo(true);
        assertThat(charged.get()).isEqualTo(1);
        verify(newsStore).restoreFromGateRejection("https://techcrunch.com/2026/12/08/canva-launches-cora/");
    }

    @Test
    void unreadableSignalReturnsUnreadableFlagWithoutDowngradingStoryOrChargingQuota() {
        FlowStore store = mock(FlowStore.class);
        NewsStore newsStore = mock(NewsStore.class);
        NewsResolveService newsResolve = mock(NewsResolveService.class);
        when(newsResolve.resolve(anyString(), anyString(), anyString(), anyInt()))
                .thenReturn(ArticleText.empty("blocked"));
        IdeaStageClient nullClient = (userId, promptVersion, feature, system, user, tier) -> null;

        OpportunityPipeline pipeline = new OpportunityPipeline(
                store, nullClient, mapper, mock(ActionPlanPipeline.class), mock(IdeaRepoEvidence.class),
                newsResolve, newsStore, mock(DemandEvidenceService.class), mock(ScholarEvidenceService.class));
        AtomicInteger charged = new AtomicInteger();

        Map<String, Object> result = pipeline.fromNews(
                UUID.randomUUID(),
                Map.of("url", "https://paywalled.example/story", "title", "Major launch blocked by paywall", "industry", "AI"),
                Map.of("persona", "working"),
                IdeaSink.noop(),
                charged::incrementAndGet);

        assertThat(charged.get()).isZero();
        assertThat(result.get("unreadable")).isEqualTo(true);
        assertThat(result.get("ideas")).asList().isEmpty();
        @SuppressWarnings("unchecked")
        Map<String, Object> gate = (Map<String, Object>) result.get("gate");
        assertThat(gate).isEmpty();
        verify(newsStore, never()).markNoOpportunity(anyString());
    }

    @Test
    void cachedRunDoesNotChargeAnIdeaCredit() {
        FlowStore store = mock(FlowStore.class);
        UUID runId = UUID.randomUUID();
        when(store.findIdeaRun(anyString())).thenReturn(runId);
        when(store.downvotedIdeaKeys(any())).thenReturn(java.util.Set.of());
        IdeaStageClient client = (userId, promptVersion, feature, system, user, tier) -> {
            throw new IllegalStateException("cached run must not call the model: " + feature);
        };
        OpportunityPipeline pipeline = new OpportunityPipeline(
                store, client, mapper, mock(ActionPlanPipeline.class), mock(IdeaRepoEvidence.class),
                mock(NewsResolveService.class), mock(NewsStore.class), mock(DemandEvidenceService.class),
                mock(ScholarEvidenceService.class));
        AtomicInteger charged = new AtomicInteger();

        pipeline.fromNews(
                UUID.randomUUID(),
                Map.of("url", "https://news.example/a", "title", "HPCL fuel card for fleets", "industry", "AI"),
                Map.of("persona", "working"),
                IdeaSink.noop(),
                charged::incrementAndGet);

        assertThat(charged.get()).isZero();
        verify(store, never()).insertIdeaRun(any(), any(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString(), anyString());
    }

    @Test
    void zeroQuotaRescoreReordersIdeasForFounderFit() {
        OpportunityPipeline pipeline = new OpportunityPipeline(
                mock(FlowStore.class),
                (u, pv, f, s, us, t) -> { throw new IllegalStateException("rescore must not call LLM"); },
                mapper,
                mock(ActionPlanPipeline.class),
                mock(IdeaRepoEvidence.class),
                mock(NewsResolveService.class),
                mock(NewsStore.class),
                mock(DemandEvidenceService.class),
                mock(ScholarEvidenceService.class));

        Map<String, Object> slowIdea = Map.of(
                "id", "i1",
                "title", "Multi-week enterprise ERP",
                "angleType", "b2b_service",
                "buildEffort", "weeks",
                "scores", Map.of("dimensions", List.of(
                        Map.of("key", "demandEvidence", "score", 4),
                        Map.of("key", "urgency", "score", 4),
                        Map.of("key", "buildEffort", "score", 2))));
        Map<String, Object> fastIdea = Map.of(
                "id", "i2",
                "title", "Same-day GST checklist tool",
                "angleType", "data_or_tool",
                "buildEffort", "days",
                "scores", Map.of("dimensions", List.of(
                        Map.of("key", "demandEvidence", "score", 4),
                        Map.of("key", "urgency", "score", 4),
                        Map.of("key", "buildEffort", "score", 4))));

        List<Map<String, Object>> rescored = pipeline.rescore(
                UUID.randomUUID(),
                List.of(slowIdea, fastIdea),
                Map.of("hoursPerWeek", 5, "goal90d", "side_income"));

        assertThat(rescored).hasSize(2);
        assertThat(rescored.get(0).get("id")).isEqualTo("i2");
        assertThat(((Number) rescored.get(0).get("score")).intValue())
                .isGreaterThan(((Number) rescored.get(1).get("score")).intValue());
    }

    @Test
    void liveDemandPulseOverridesAssumedDemandScore() {
        IdeaScoreCalculator calc = new IdeaScoreCalculator(IdeaScoreWeights.load());
        DemandPulse pulse = new DemandPulse("fuel card", "verified", 8, 220, 6, 3, 0, 5, List.of());
        IdeaModels.BusinessIdea idea = new IdeaModels.BusinessIdea(
                "data_or_tool",
                "Fleet fuel card reconciliation tracker",
                "Auto-reconciles fleet fuel cards with GST bills.",
                new IdeaModels.Customer("Indian logistics fleet managers", "India"),
                "HPCL launched prepaid fleet cards",
                "Manual receipt checks leak 4% spend",
                "Fleets onboarding this month",
                "Web dashboard importing card CSVs",
                new IdeaModels.RevenueModel("subscription", "₹1,499/mo", "Saves fuel leakage"),
                List.of("Interview 5 fleet managers", "Build CSV parser", "Ship pilot"),
                new IdeaModels.ValidationTest("Send demo to 10 fleet owners", "3 paid pilots in 7 days"),
                List.of("CSV format changes"),
                "days",
                false);
        var scored = calc.scoreOne(idea, null, Map.of("hoursPerWeek", 15, "goal90d", "full_business"), pulse);
        var demandDim = scored.dimensions().stream().filter(d -> "demandEvidence".equals(d.key())).findFirst().orElseThrow();
        assertThat(demandDim.score()).isEqualTo(5);
        assertThat(demandDim.assumed()).isFalse();
        assertThat(demandDim.reason()).contains("8 HN threads");
    }

    private JsonNode jsonFor(String feature, boolean proceed) throws Exception {
        if ("idea-signals".equals(feature)) {
            return mapper.readTree("""
                    {
                      "headline": "HPCL launches a prepaid fuel card for truck fleets",
                      "eventType": "launch",
                      "entities": ["HPCL"],
                      "confirmedFacts": ["The card is live for fleet owners."],
                      "unconfirmedClaims": [],
                      "indiaRelevance": "high",
                      "timeWindow": { "startsAt": "", "urgency": "days" },
                      "affectedGroups": ["Fleet owners in India"]
                    }
                    """);
        }
        if ("idea-gate".equals(feature)) {
            return mapper.readTree("""
                    {
                      "proceed": %s,
                      "reason": "This story is only a product announcement without a clear buyer moment.",
                      "confidence": 0.7,
                      "suggestions": ["Pick a story with a named buyer and deadline."]
                    }
                    """.formatted(proceed));
        }
        throw new IllegalStateException("Unexpected feature " + feature);
    }
}

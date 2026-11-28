package com.gyanwire.plans;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.llm.LlmClient;
import com.gyanwire.persistence.FlowStore;
import com.gyanwire.profile.ProfileService;
import com.gyanwire.usage.UsageService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class LearningPlanStoryBriefTest {

    @Test
    void skillPlanWeekUsesTheSavedBriefAndKeepsTheBudget() throws Exception {
        FlowStore store = mock(FlowStore.class);
        ProfileService profiles = mock(ProfileService.class);
        UsageService usage = mock(UsageService.class);
        LlmClient llm = mock(LlmClient.class);
        StoryBriefStore briefs = mock(StoryBriefStore.class);
        @SuppressWarnings("unchecked")
        ObjectProvider<com.gyanwire.llm.LlmService> tiered = mock(ObjectProvider.class);
        @SuppressWarnings("unchecked")
        ObjectProvider<PlanDraftService> drafts = mock(ObjectProvider.class);
        when(tiered.getIfAvailable()).thenReturn(null);
        when(drafts.getIfAvailable()).thenReturn(null);
        when(llm.complete(any(), any(), any(), any(), any())).thenReturn(null);

        UUID user = UUID.randomUUID();
        UUID idea = UUID.randomUUID();
        when(store.findIdea(user, idea)).thenReturn(Map.of(
                "title", "Fleet card",
                "why", "Fleets need a simpler way to pay",
                "body", Map.of("offer", "A prepaid card"),
                "newsTitle", "HPCL launches a prepaid fuel card",
                "newsUrl", "https://news.example/hpcl",
                "industry", "energy"));
        when(profiles.requireProfile(user)).thenReturn(Map.of(
                "incomeBand", "0",
                "investPct", 10,
                "hoursPerWeek", 5,
                "goal90d", "start_business",
                "skills", List.of()));
        when(store.catalogItems()).thenReturn(List.of());
        when(briefs.linesFor(eq(user), eq(idea), eq("HPCL launches a prepaid fuel card"))).thenReturn(List.of(
                new StoryBriefLines.Line(
                        "whoPays",
                        "Fleet buyers pay Rs 500 for the prepaid card.",
                        "https://news.example/hpcl",
                        "Fleet buyers pay Rs 500 for the prepaid card.")));

        LearningPlanService service = new LearningPlanService(
                store, profiles, usage, llm, new ObjectMapper(), tiered, drafts, briefs);

        Map<String, Object> without = new LearningPlanService(
                store, profiles, usage, llm, new ObjectMapper(), tiered, drafts, emptyBriefs())
                .skillPlan(user, idea);
        Map<String, Object> plan = service.skillPlan(user, idea);

        @SuppressWarnings("unchecked")
        List<SkillBudgetPlanner.WeekStep> weeks = (List<SkillBudgetPlanner.WeekStep>) plan.get("weeks");
        assertThat(weeks.get(0).goal()).contains("Fleet buyers pay Rs 500");
        assertThat(plan.get("total")).isEqualTo(without.get("total"));
        assertThat(plan.get("skillBudgetMonth")).isEqualTo(without.get("skillBudgetMonth"));
        assertThat(weeks.get(0).costInr()).isEqualTo(0);
    }

    private static StoryBriefStore emptyBriefs() {
        StoryBriefStore briefs = mock(StoryBriefStore.class);
        when(briefs.linesFor(any(), any(), any())).thenReturn(List.of());
        return briefs;
    }
}

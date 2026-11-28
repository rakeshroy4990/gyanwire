package com.gyanwire.plans;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class StoryBriefPlanTest {

    @Test
    void weekTitlesUseSourcedLinesAndLeaveCostsAlone() {
        var learn = new SkillBudgetPlanner.WeekStep(
                1,
                "Write the offer for Fleet card",
                List.of("Read the news"),
                "wrote the offer",
                "notes",
                "a notebook",
                0,
                "free",
                null,
                "learn",
                "write",
                2,
                2.0);
        var lines = List.of(new StoryBriefLines.Line(
                "whoPays",
                "Fleet buyers pay Rs 500 for the prepaid card.",
                "https://news.example/hpcl",
                "Fleet buyers pay Rs 500 for the prepaid card."));

        var out = StoryBriefPlan.retitle(List.of(learn), lines);

        assertThat(out).hasSize(1);
        assertThat(out.get(0).goal()).contains("Fleet buyers pay Rs 500");
        assertThat(out.get(0).costInr()).isZero();
        assertThat(out.get(0).baseHours()).isEqualTo(2.0);
        assertThat(out.get(0).sittings()).isEqualTo(2);
        assertThat(out.get(0).toolId()).isEqualTo("notes");
    }

    @Test
    void missingBriefLeavesTheWeekTitle() {
        var learn = new SkillBudgetPlanner.WeekStep(
                1, "Write the offer for Fleet card", List.of("Read the news"), "m",
                "notes", "a notebook", 40, "monthly", null, "learn", "write", 1, 1.0);

        var out = StoryBriefPlan.retitle(List.of(learn), List.of());

        assertThat(out.get(0).goal()).isEqualTo("Write the offer for Fleet card");
        assertThat(out.get(0).costInr()).isEqualTo(40);
    }

    @Test
    void outlineUsesSourcesAndKeepsRupeeFigures() {
        Map<String, Object> template = OutlineDraft.template("Fleet card", 1500, 4);
        var lines = List.of(
                new StoryBriefLines.Line("whatHappened", "HPCL launched a prepaid fuel card for truck fleets.",
                        "https://news.example/hpcl", "HPCL launched a prepaid fuel card for truck fleets."),
                new StoryBriefLines.Line("whoPays", "Fleet buyers pay Rs 500 for the prepaid card.",
                        "https://news.example/hpcl", "Fleet buyers pay Rs 500 for the prepaid card."),
                new StoryBriefLines.Line("constraint", "Operators must register under the new fuel rule.",
                        "https://news.example/hpcl", "Operators must register under the new fuel rule."));

        Map<String, Object> filled = StoryBriefPlan.fillOutline(template, lines);

        assertThat(filled.get("monthlyCost")).isEqualTo(1500);
        assertThat(filled.get("breakEvenCustomers")).isEqualTo(3);
        assertThat(String.valueOf(filled.get("problem"))).contains("prepaid fuel card").contains("https://news.example/hpcl");
        assertThat(String.valueOf(filled.get("customer"))).contains("Fleet buyers pay Rs 500");
        assertThat(String.valueOf(filled.get("risks"))).contains("must register");
    }
}

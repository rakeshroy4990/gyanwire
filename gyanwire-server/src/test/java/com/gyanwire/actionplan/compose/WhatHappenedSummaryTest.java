package com.gyanwire.actionplan.compose;

import com.gyanwire.actionplan.news.NewsBrief;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class WhatHappenedSummaryTest {

    @Test
    void fallbackKeepsEverySentenceOfWhatHappened() {
        String opening = "Early screenings of David Fincher's latest film are raising questions about whether the director used generative AI.";
        String rest = "People have claimed that the movie is chock-full of uncanny, inconsistent visuals that make it feel more like slop than the sort of cinema Fincher usually makes.";
        NewsBrief brief = new NewsBrief(
                "n-fincher",
                "Fincher film",
                "https://news.example/fincher",
                "example.com",
                null,
                List.of("David Fincher"),
                List.of(
                        new NewsBrief.Fact("f1", opening, opening, "high"),
                        new NewsBrief.Fact("f2", rest, rest, "high")),
                List.of("viewers"),
                null);

        String what = StepComposer.fallbackSlots(brief).get("whatHappened");
        assertTrue(what.contains("cinema Fincher usually makes."), what);
        assertTrue(what.endsWith("."), what);
    }

    @Test
    void videoResearchSummaryIsNotCutMidSentence() {
        String full = "Early screenings of David Fincher's latest film are raising questions about whether the director used generative AI. "
                + "People have claimed that the movie is chock-full of uncanny, inconsistent visuals that make it feel more like slop than the sort of cinema Fincher usually makes. "
                + "The studio has not answered the claim.";
        Map<String, String> slots = new java.util.LinkedHashMap<>();
        StepComposer.applyVideoResearch(slots, Map.of("whatHappened", full));
        assertEquals(full, slots.get("whatHappened"));
    }
}

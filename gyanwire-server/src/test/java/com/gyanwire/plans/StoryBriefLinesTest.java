package com.gyanwire.plans;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class StoryBriefLinesTest {

    private static final String PAGE = "https://news.example/hpcl";
    private static final String SENTENCE = "Fleet buyers pay Rs 500 for the prepaid card.";

    @Test
    void dropsASentenceThatIsNotOnThePage() {
        var pages = List.of(new StoryBriefLines.Page(PAGE, "HPCL launched a prepaid fuel card for truck fleets. " + SENTENCE));
        var proposed = List.of(new StoryBriefLines.Line(
                "whatHappened",
                "Oil prices doubled overnight.",
                PAGE,
                "Oil prices doubled overnight."));

        assertThat(StoryBriefLines.keep(proposed, pages)).isEmpty();
    }

    @Test
    void dropsAUrlThatWasNotFetched() {
        var pages = List.of(new StoryBriefLines.Page(PAGE, SENTENCE));
        var proposed = List.of(new StoryBriefLines.Line(
                "whoPays",
                SENTENCE,
                "https://evil.example/card",
                SENTENCE));

        assertThat(StoryBriefLines.keep(proposed, pages)).isEmpty();
    }

    @Test
    void keepsASentenceCopiedFromTheFetchedPage() {
        var pages = List.of(new StoryBriefLines.Page(PAGE, "Today. " + SENTENCE));
        var proposed = List.of(new StoryBriefLines.Line("whoPays", SENTENCE, PAGE, SENTENCE));

        assertThat(StoryBriefLines.keep(proposed, pages)).containsExactly(
                new StoryBriefLines.Line("whoPays", SENTENCE, PAGE, SENTENCE));
    }
}

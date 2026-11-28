package com.gyanwire.plans;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class StoryBriefExtractTest {

    @Test
    void pullsBusinessFactsFromPageSentences() {
        String text = "HPCL launched a prepaid fuel card for truck fleets. "
                + "Fleet buyers pay Rs 500 for the prepaid card. "
                + "The program covers 12000 trucks this year. "
                + "Rivals already sell fuel cards to truck operators. "
                + "Operators must register under the new fuel rule. "
                + "Minister Puri said the card opens next month.";
        List<StoryBriefLines.Line> lines = StoryBriefExtract.fromPages(List.of(
                new StoryBriefLines.Page("https://news.example/hpcl", text)));

        assertThat(field(lines, "whatHappened")).contains("prepaid fuel card");
        assertThat(field(lines, "whoPays")).contains("Rs 500");
        assertThat(field(lines, "numbers")).contains("12000");
        assertThat(field(lines, "existing")).contains("Rivals already");
        assertThat(field(lines, "constraint")).contains("must register");
        assertThat(field(lines, "who")).contains("Minister Puri");
        assertThat(lines).allMatch(line -> text.contains(line.sentence()));
        assertThat(lines).allMatch(line -> "https://news.example/hpcl".equals(line.url()));
    }

    @Test
    void dropsNavigationAndKeepsTheArticleSentence() {
        String html = "<html><body><nav>Horoscope Today Share price Suzlon Paytm Google Pay "
                + "x".repeat(400)
                + "</nav><script>var raw = '<div>junk</div>';</script>"
                + "<p>Reserve Bank of India Governor Sanjay Malhotra kept the repo rate unchanged at 5.25 per cent.</p>"
                + "</body></html>";
        List<StoryBriefLines.Line> lines = StoryBriefExtract.fromPages(List.of(
                new StoryBriefLines.Page("https://news.example/rbi", StoryBriefExtract.articleText(html))));

        assertThat(lines).isNotEmpty();
        assertThat(lines).allMatch(line -> line.sentence().length() <= 240);
        assertThat(lines).allMatch(line -> !line.sentence().contains("Horoscope"));
        assertThat(lines).anyMatch(line -> line.sentence().contains("repo rate unchanged at 5.25 per cent"));
    }

    @Test
    void skipsBylinesAndImageCredits() {
        String text = "Image Credits: Getty Images Want to buy your kid an AI toy this Christmas? "
                + "Not in New York Rebecca Bellan 10:11 AM PST · November 25, 2026 Santa will not be delivering toys. "
                + "The bill makes New York the second state after California to institute a ban on AI toys.";
        List<StoryBriefLines.Line> lines = StoryBriefExtract.fromPages(List.of(
                new StoryBriefLines.Page("https://news.example/toys", text)));

        assertThat(lines).allMatch(line -> !line.sentence().toLowerCase(java.util.Locale.ROOT).contains("image credit"));
        assertThat(lines).allMatch(line -> !line.sentence().contains("AM PST"));
        assertThat(lines).anyMatch(line -> line.sentence().contains("California"));
    }

    private static String field(List<StoryBriefLines.Line> lines, String name) {
        return lines.stream()
                .filter(line -> name.equals(line.field()))
                .map(StoryBriefLines.Line::sentence)
                .findFirst()
                .orElse("");
    }
}

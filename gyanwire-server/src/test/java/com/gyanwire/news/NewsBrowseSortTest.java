package com.gyanwire.news;

import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

class NewsBrowseSortTest {

    private static final Instant NOW = Instant.parse("2026-11-22T06:00:00Z");
    private static final NewsProperties.Rank RANK = new NewsProperties.Rank();

    private static NewsRow row(String title, String signal, int opportunity, int hoursAgo, String... coveredBy) {
        return new NewsRow()
                .title(title)
                .domain(title.toLowerCase().replace(' ', '-') + ".example")
                .sourceName(title)
                .signalType(signal)
                .opportunityScore(opportunity)
                .specificity(50)
                .publishedAt(NOW.minus(Duration.ofHours(hoursAgo)))
                .alsoCoveredBy(List.of(coveredBy));
    }

    private static List<String> titles(List<NewsRow> rows) {
        return rows.stream().map(NewsRow::title).toList();
    }

    @Test
    void topPutsWidelyCoveredStrongStoryAboveFresherWeakOne() {
        NewsRow fresh = row("Fresh opinion", "opinion", 20, 1);
        NewsRow strong = row("Big funding", "funding", 80, 48, "ET", "Mint", "Reuters", "Bloomberg");
        List<NewsRow> scored = NewsQueryService.filterAndScore(
                List.of(fresh, strong), BrowseOptions.withWindow(30), RANK, NOW);
        List<NewsRow> ordered = NewsQueryService.impactOrder(scored, BrowseOptions.SORT_TOP, 10);
        assertThat(titles(ordered)).containsExactly("Big funding", "Fresh opinion");
        assertThat(strong.impact().badges()).contains(ImpactScorer.BADGE_TRENDING);
    }

    @Test
    void popularSortsByCoverageAndBusinessByBusinessPart() {
        NewsRow covered = row("Covered launch", "launch", 30, 5, "A", "B", "C");
        NewsRow business = row("Business approval", "approval", 95, 5);
        List<NewsRow> scored = NewsQueryService.filterAndScore(
                List.of(business, covered), BrowseOptions.withWindow(30), RANK, NOW);
        assertThat(titles(NewsQueryService.impactOrder(scored, BrowseOptions.SORT_POPULAR, 10)))
                .containsExactly("Covered launch", "Business approval");
        assertThat(titles(NewsQueryService.impactOrder(scored, BrowseOptions.SORT_BUSINESS, 10)))
                .containsExactly("Business approval", "Covered launch");
    }

    @Test
    void filtersDropRowsOutsideWindowSignalBusinessAndImpact() {
        NewsRow today = row("Today launch", "launch", 70, 3);
        NewsRow old = row("Old launch", "launch", 70, 24 * 10);
        NewsRow research = row("New study", "research", 30, 3);
        List<NewsRow> all = List.of(today, old, research);

        assertThat(titles(NewsQueryService.filterAndScore(all,
                new BrowseOptions("top", Set.of(), 7, false, 0), RANK, NOW)))
                .containsExactlyInAnyOrder("Today launch", "New study");
        assertThat(titles(NewsQueryService.filterAndScore(all,
                new BrowseOptions("top", Set.of("research"), 30, false, 0), RANK, NOW)))
                .containsExactly("New study");
        assertThat(titles(NewsQueryService.filterAndScore(all,
                new BrowseOptions("top", Set.of(), 30, true, 0), RANK, NOW)))
                .containsExactlyInAnyOrder("Today launch", "Old launch");
        assertThat(NewsQueryService.filterAndScore(all,
                new BrowseOptions("top", Set.of(), 30, false, 100), RANK, NOW)).isEmpty();
    }

    @Test
    void parseRejectsBadValuesAndNormalisesGoodOnes() {
        BrowseOptions ok = BrowseOptions.parse("POPULAR", List.of("Funding, launch"), "7d", true, 10, 30);
        assertThat(ok.sort()).isEqualTo("popular");
        assertThat(ok.signals()).containsExactlyInAnyOrder("funding", "launch");
        assertThat(ok.windowDays()).isEqualTo(7);
        assertThat(BrowseOptions.parse(null, null, null, null, null, 7)).isEqualTo(BrowseOptions.defaults());
        for (Runnable bad : List.<Runnable>of(
                () -> BrowseOptions.parse("loud", null, null, null, null, 30),
                () -> BrowseOptions.parse(null, List.of("gossip"), null, null, null, 30),
                () -> BrowseOptions.parse(null, null, "14d", null, null, 30),
                () -> BrowseOptions.parse(null, null, "week", null, null, 30),
                () -> BrowseOptions.parse(null, null, null, null, -1, 30))) {
            org.assertj.core.api.Assertions.assertThatThrownBy(bad::run).isInstanceOf(IllegalArgumentException.class);
        }
    }

    @Test
    void refreshRulesScoresPreservesGithubScoresAndBuyerShiftKeepsRealSummary() {
        NewsRow gh = new NewsRow()
                .title("owner/awesome-agent — Open-source agent runtime")
                .domain("github.com")
                .signalType("stars")
                .scoredBy("github")
                .opportunityScore(92)
                .publishedAt(NOW.minus(Duration.ofHours(4)));
        NewsQueryService.refreshRulesScores(List.of(gh), RANK, NOW);
        assertThat(gh.opportunityScore()).isEqualTo(92);

        NewsRow news = new NewsRow()
                .title("SEBI mandates daily portfolio stress disclosures for smallcap funds")
                .domain("livemint.com")
                .signalType("regulation")
                .summary("Mutual fund compliance teams must automate daily stress-test exports starting next month. Penalties apply for late filings.")
                .publishedAt(NOW.minus(Duration.ofHours(2)));
        assertThat(NewsQueryService.resolveBuyerShift(news))
                .contains("Mutual fund compliance teams must automate daily stress-test exports");
    }

    @Test
    void worthIdeaBlocksWeakSignalLowScoreAndGateRejectedStories() {
        NewsRow weak = row("Weak launch", "launch", 60, 2).weakSignal(true);
        NewsRow lowScore = row("Tiny launch", "launch", 18, 2);
        NewsRow rejected = row("Rejected funding", "funding", 80, 2).scoredBy("gate_rejected");
        NewsRow strong = row("Strong launch", "launch", 75, 2);

        assertThat(NewsQueryService.worthIdea(weak)).isFalse();
        assertThat(NewsQueryService.worthIdea(lowScore)).isFalse();
        assertThat(NewsQueryService.worthIdea(rejected)).isFalse();
        assertThat(NewsQueryService.worthIdea(strong)).isTrue();

        // refreshRulesScores must preserve gate_rejected rows without overwriting their score
        NewsRow persistedRejected = row("Rejected launch", "fyi", 0, 2).scoredBy("gate_rejected");
        NewsQueryService.refreshRulesScores(List.of(persistedRejected), RANK, NOW);
        assertThat(persistedRejected.opportunityScore()).isZero();
        assertThat(NewsQueryService.worthIdea(persistedRejected)).isFalse();
    }
}

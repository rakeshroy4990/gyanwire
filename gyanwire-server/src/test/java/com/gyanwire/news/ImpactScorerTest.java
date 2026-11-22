package com.gyanwire.news;

import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class ImpactScorerTest {

    private static final Instant NOW = Instant.parse("2026-11-22T06:00:00Z");

    private static NewsRow row(String signal, int opportunity, String... coveredBy) {
        return new NewsRow()
                .title("Acme raises Series A")
                .sourceName("Mint")
                .signalType(signal)
                .opportunityScore(opportunity)
                .specificity(60)
                .publishedAt(NOW.minus(Duration.ofHours(6)))
                .alsoCoveredBy(List.of(coveredBy));
    }

    @Test
    void coverageCountsDistinctOtherOutlets() {
        NewsRow row = row("funding", 70, "ET", "et", "Mint", "", "Reuters");
        assertThat(ImpactScorer.coverageCount(row)).isEqualTo(3);
    }

    @Test
    void popularityIsLogScaledAndCapped() {
        assertThat(ImpactScorer.popularity(1, 1.0, 5)).isZero();
        assertThat(ImpactScorer.popularity(5, 1.0, 5)).isEqualTo(100);
        assertThat(ImpactScorer.popularity(9, 1.0, 5)).isEqualTo(100);
        int two = ImpactScorer.popularity(2, 1.0, 5);
        assertThat(two).isBetween(40, 46);
        assertThat(ImpactScorer.popularity(2, 1.4, 5)).isGreaterThan(two);
    }

    @Test
    void strongSignalsOutrankCommentary() {
        assertThat(ImpactScorer.mustKnow("regulation", 50)).isGreaterThan(ImpactScorer.mustKnow("opinion", 50));
        assertThat(ImpactScorer.mustKnow("fyi", 0)).isZero();
    }

    @Test
    void widelyCoveredStrongStoryGetsAllBadges() {
        NewsRow row = row("funding", 80, "ET", "Reuters", "Bloomberg", "Moneycontrol");
        ImpactScorer.Result result = ImpactScorer.score(row, true, new NewsProperties.Rank(), NOW);
        assertThat(result.coverageCount()).isEqualTo(5);
        assertThat(result.popularity()).isEqualTo(100);
        assertThat(result.total()).isGreaterThanOrEqualTo(70);
        assertThat(result.badges()).containsExactly(
                ImpactScorer.BADGE_TRENDING, ImpactScorer.BADGE_MUST_KNOW, ImpactScorer.BADGE_BUSINESS_READY);
    }

    @Test
    void singleSourceOpinionGetsNoBadges() {
        NewsRow row = row("opinion", 20);
        ImpactScorer.Result result = ImpactScorer.score(row, false, new NewsProperties.Rank(), NOW);
        assertThat(result.badges()).isEmpty();
        assertThat(result.total()).isLessThan(40);
    }

    @Test
    void weightsComeFromProperties() {
        NewsProperties.Rank rank = new NewsProperties.Rank();
        rank.getImpact().setPopularity(0);
        rank.getImpact().setBusiness(0);
        rank.getImpact().setMustKnow(0);
        rank.getImpact().setFreshness(1);
        ImpactScorer.Result result = ImpactScorer.score(row("opinion", 0), false, rank, NOW);
        assertThat(result.total()).isEqualTo(100);
    }
}

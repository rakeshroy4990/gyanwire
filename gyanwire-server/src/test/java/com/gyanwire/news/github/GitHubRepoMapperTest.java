package com.gyanwire.news.github;

import com.gyanwire.news.NewsRow;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class GitHubRepoMapperTest {

    @Test
    void toNewsRowMapsFamousRepo() {
        Instant now = Instant.parse("2026-10-23T12:00:00Z");
        GitHubRepo repo = new GitHubRepo(
                "vercel/next.js",
                "https://github.com/vercel/next.js",
                "The React Framework",
                "JavaScript",
                120_000,
                26_000,
                "MIT",
                Instant.parse("2026-10-20T00:00:00Z"),
                false,
                false
        );
        NewsRow row = GitHubRepoMapper.toNewsRow(
                repo, "GitHub", "Stars", UUID.randomUUID(), "GitHub Search", 1.5, now);
        assertEquals("vercel/next.js", row.title());
        assertEquals("GitHub", row.industry());
        assertEquals("Stars", row.sub());
        assertEquals("github.com", row.domain());
        assertTrue(row.summary().contains("120.0k stars"));
        assertTrue(row.summary().contains("26.0k forks"));
        assertTrue(row.opportunityScore() >= 88);
        assertEquals(row.summary(), GitHubRepoMapper.projectDetail(row.summary()
                + " Famous library/framework/tool for India-first ideas."));
    }

    @Test
    void opportunityScoreBlendsStarsAndForks() {
        assertEquals(88, GitHubRepoMapper.opportunityScore(150_000, 0));
        assertEquals(98, GitHubRepoMapper.opportunityScore(150_000, 50_000));
        assertEquals(72, GitHubRepoMapper.opportunityScore(25_000, 0));
        assertEquals(81, GitHubRepoMapper.opportunityScore(25_000, 10_000));
        assertEquals(52, GitHubRepoMapper.opportunityScore(2_000, 0));
        assertEquals(58, GitHubRepoMapper.opportunityScore(2_000, 2_000));
    }

    @Test
    void highForkReposGetForksSignal() {
        GitHubRepo repo = new GitHubRepo(
                "org/clone-heavy",
                "https://github.com/org/clone-heavy",
                "Widely cloned template",
                "Go",
                4_000,
                3_000,
                "MIT",
                Instant.parse("2026-10-20T00:00:00Z"),
                false,
                false
        );
        NewsRow row = GitHubRepoMapper.toNewsRow(
                repo, "GitHub", "Downloads", UUID.randomUUID(), "GitHub Search", 1.5, Instant.now());
        assertEquals("forks", row.signalType());
    }
}

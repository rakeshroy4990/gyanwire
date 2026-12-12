package com.gyanwire.ideas.pipeline;

import com.gyanwire.news.github.GitHubRepo;
import com.gyanwire.news.github.GitHubSearchClient;
import com.gyanwire.news.github.GitHubSearchResult;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class IdeaRepoEvidenceTest {

    @Test
    void attachesFreshReposAndCachesTheSearch() {
        GitHubSearchClient github = mock(GitHubSearchClient.class);
        when(github.searchFirst(org.mockito.ArgumentMatchers.anyString())).thenReturn(GitHubSearchResult.ok(List.of(
                repo("acme/logs", 1200, Instant.now().minus(10, ChronoUnit.DAYS), false),
                repo("old/lib", 9000, Instant.now().minus(800, ChronoUnit.DAYS), false)
        )));
        IdeaRepoEvidence evidence = new IdeaRepoEvidence(github);
        Map<String, Object> idea = new LinkedHashMap<>();
        idea.put("title", "Calibration log service for labs");
        idea.put("customer", Map.of("who", "Diagnostic lab owners"));

        evidence.attach(idea);
        evidence.attach(idea);

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> projects = (List<Map<String, Object>>) idea.get("projects");
        assertThat(idea.get("githubStatus")).isEqualTo("ok");
        assertThat(projects).hasSize(1);
        assertThat(projects.get(0).get("repo")).isEqualTo("acme/logs");
        assertThat(projects.get(0).get("licence")).isEqualTo("MIT");
        verify(github, times(IdeaRepoEvidence.queriesFor("Calibration log service for labs", "Diagnostic lab owners").size()))
                .searchFirst(org.mockito.ArgumentMatchers.anyString());
    }

    @Test
    void reportsUnverifiedWhenGitHubFails() {
        GitHubSearchClient github = mock(GitHubSearchClient.class);
        when(github.searchFirst(org.mockito.ArgumentMatchers.anyString())).thenReturn(GitHubSearchResult.rateLimited());
        IdeaRepoEvidence evidence = new IdeaRepoEvidence(github);
        Map<String, Object> idea = new LinkedHashMap<>();
        idea.put("title", "Checklist for lab owners");

        evidence.attach(idea);

        assertThat(idea.get("githubStatus")).isEqualTo("unverified");
        assertThat(idea.get("projects")).asList().isEmpty();
    }

    @Test
    void reportsAGapWhenNothingFits() {
        GitHubSearchClient github = mock(GitHubSearchClient.class);
        when(github.searchFirst(org.mockito.ArgumentMatchers.anyString())).thenReturn(GitHubSearchResult.ok(List.of()));
        IdeaRepoEvidence evidence = new IdeaRepoEvidence(github);
        Map<String, Object> idea = new LinkedHashMap<>();
        idea.put("title", "Checklist for lab owners");

        evidence.attach(idea);

        assertThat(idea.get("githubStatus")).isEqualTo("gap");
        assertThat(idea.get("githubGap")).isEqualTo("Nothing current on GitHub for this offer.");
    }

    @Test
    void doesNotCacheRateLimitFailuresAndSkipsNonSoftwareOffers() {
        GitHubSearchClient github = mock(GitHubSearchClient.class);
        when(github.searchFirst(org.mockito.ArgumentMatchers.anyString()))
                .thenReturn(GitHubSearchResult.rateLimited())
                .thenReturn(GitHubSearchResult.ok(List.of(
                        repo("acme/tracker", 500, Instant.now().minus(5, ChronoUnit.DAYS), false))));
        IdeaRepoEvidence evidence = new IdeaRepoEvidence(github);

        Map<String, Object> software = new LinkedHashMap<>();
        software.put("angleType", "data_or_tool");
        software.put("title", "GST tracker");
        evidence.attach(software);
        assertThat(software.get("githubStatus")).isEqualTo("unverified");

        // Second call retries instead of serving a poisoned 24h cache entry.
        evidence.attach(software);
        assertThat(software.get("githubStatus")).isEqualTo("ok");

        Map<String, Object> physical = new LinkedHashMap<>();
        physical.put("angleType", "import_or_reseller");
        physical.put("title", "Import solar panel brackets for local installers");
        evidence.attach(physical);
        assertThat(physical.get("githubStatus")).isEqualTo("not_applicable");
    }

    private static GitHubRepo repo(String name, long stars, Instant pushed, boolean archived) {
        return new GitHubRepo(name, "https://github.com/" + name, "Keeps calibration logs.", "Java", stars, 4, "MIT", pushed, archived, false);
    }
}

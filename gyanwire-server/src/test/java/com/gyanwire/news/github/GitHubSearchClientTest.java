package com.gyanwire.news.github;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class GitHubSearchClientTest {

    private final GitHubSearchClient client = new GitHubSearchClient(
            new GitHubProperties(), new ObjectMapper(), null);

    @Test
    void prepareQueryDoesNotAddDayWindow() {
        assertEquals("stars:>1000", GitHubSearchClient.prepareQuery("stars:>1000", "Trending"));
        assertEquals("stars:>1000", GitHubSearchClient.prepareQuery("stars:>1000", "Stars"));
        assertEquals("", GitHubSearchClient.prepareQuery("  ", null));
    }

    @Test
    void resolveSortMapsSearchedDownloadedAndTrending() {
        assertEquals("stars", GitHubSearchClient.resolveSort("stars"));
        assertEquals("forks", GitHubSearchClient.resolveSort("forks"));
        assertEquals("forks", GitHubSearchClient.resolveSort("downloads"));
        assertEquals("updated", GitHubSearchClient.resolveSort("updated"));
        assertEquals("updated", GitHubSearchClient.resolveSort("Trending"));
        assertEquals("stars", GitHubSearchClient.resolveSort(null));
    }

    @Test
    void rotatePageCyclesHourlyAcrossMaxPages() {
        Instant hour0 = Instant.parse("2026-10-23T00:00:00Z");
        Instant hour1 = Instant.parse("2026-10-23T01:00:00Z");
        Instant hour2 = Instant.parse("2026-10-23T02:00:00Z");
        Instant hour3 = Instant.parse("2026-10-23T03:00:00Z");
        assertEquals(1, GitHubSearchClient.rotatePage(hour0, 3));
        assertEquals(2, GitHubSearchClient.rotatePage(hour1, 3));
        assertEquals(3, GitHubSearchClient.rotatePage(hour2, 3));
        assertEquals(1, GitHubSearchClient.rotatePage(hour3, 3));
    }

    @Test
    void searchResultStatusesStayDistinct() {
        assertEquals(GitHubSearchResult.Status.OK, GitHubSearchResult.ok(List.of()).status());
        assertEquals(GitHubSearchResult.Status.RATE_LIMITED, GitHubSearchResult.rateLimited().status());
        assertEquals(GitHubSearchResult.Status.ERROR, GitHubSearchResult.error().status());
        assertTrue(GitHubSearchResult.ok(List.of()).ok());
        assertFalse(GitHubSearchResult.rateLimited().ok());
    }

    @Test
    void parseKeepsUsableReposAndDropsForks() throws Exception {
        String body = """
                {
                  "items": [
                    {
                      "full_name": "facebook/react",
                      "html_url": "https://github.com/facebook/react",
                      "description": "The library for web and native user interfaces",
                      "language": "JavaScript",
                      "stargazers_count": 240000,
                      "forks_count": 50000,
                      "license": { "spdx_id": "MIT" },
                      "pushed_at": "2026-10-01T12:00:00Z",
                      "archived": false,
                      "fork": false
                    },
                    {
                      "full_name": "someone/react-fork",
                      "html_url": "https://github.com/someone/react-fork",
                      "description": "fork",
                      "stargazers_count": 10,
                      "forks_count": 0,
                      "archived": false,
                      "fork": true
                    },
                    {
                      "full_name": "old/dead",
                      "html_url": "https://github.com/old/dead",
                      "description": "archived",
                      "stargazers_count": 100,
                      "forks_count": 1,
                      "archived": true,
                      "fork": false
                    }
                  ]
                }
                """;
        List<GitHubRepo> repos = client.parse(body);
        assertEquals(1, repos.size());
        assertEquals("facebook/react", repos.get(0).fullName());
        assertEquals(240000, repos.get(0).stars());
        assertEquals("MIT", repos.get(0).licence());
        assertFalse(repos.get(0).fork());
    }
}

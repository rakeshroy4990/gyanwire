package com.gyanwire.ideas.pipeline;

import com.gyanwire.news.github.GitHubRepo;
import com.gyanwire.news.github.GitHubSearchClient;
import com.gyanwire.news.github.GitHubSearchResult;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Attaches up to three live GitHub repositories to an idea. Results are cached for a day.
 * A failed search is reported as unverified; an empty search is a gap, not a guessed repo.
 */
@Service
public class IdeaRepoEvidence {

    static final Duration TTL = Duration.ofHours(24);
    private static final Duration FRESH = Duration.ofDays(730);
    private static final int MAX_REPOS = 3;

    private final GitHubSearchClient github;
    private final ConcurrentHashMap<String, Cached> cache = new ConcurrentHashMap<>();

    public IdeaRepoEvidence(GitHubSearchClient github) {
        this.github = github;
    }

    public void attach(Map<String, Object> idea) {
        if (idea == null) {
            return;
        }
        String angle = text(idea.get("angleType")).toLowerCase(Locale.ROOT);
        String title = text(idea.get("title"));
        String who = "";
        Object customer = idea.get("customer");
        if (customer instanceof Map<?, ?> map) {
            who = text(map.get("who"));
        }
        if (isNonSoftwareOffer(angle, title)) {
            idea.put("projects", List.of());
            idea.put("githubStatus", "not_applicable");
            idea.put("githubGap", "");
            return;
        }
        List<String> queries = queriesFor(title, who);
        if (queries.isEmpty()) {
            markGap(idea);
            return;
        }
        boolean unverified = false;
        List<GitHubRepo> found = new ArrayList<>();
        for (String query : queries) {
            GitHubSearchResult result = cached(query);
            if (!result.ok()) {
                unverified = true;
                continue;
            }
            for (GitHubRepo repo : result.repos()) {
                if (repo == null || !repo.usable() || stale(repo) || contains(found, repo)) {
                    continue;
                }
                found.add(repo);
                if (found.size() >= MAX_REPOS) {
                    break;
                }
            }
            if (found.size() >= MAX_REPOS) {
                break;
            }
        }
        if (found.isEmpty() && unverified) {
            idea.put("projects", List.of());
            idea.put("githubStatus", "unverified");
            idea.put("githubGap", "");
            return;
        }
        if (found.isEmpty()) {
            markGap(idea);
            return;
        }
        List<Map<String, Object>> projects = new ArrayList<>();
        for (GitHubRepo repo : found) {
            projects.add(toProject(repo));
        }
        idea.put("projects", projects);
        idea.put("githubStatus", "ok");
        idea.put("githubGap", "");
    }

    static List<String> queriesFor(String title, String who) {
        List<String> out = new ArrayList<>();
        addQuery(out, keywords(title, 5));
        addQuery(out, keywords(who, 4));
        addQuery(out, keywords((who == null ? "" : who) + " " + (title == null ? "" : title), 4));
        return out.size() > 3 ? out.subList(0, 3) : out;
    }

    private GitHubSearchResult cached(String query) {
        Instant now = Instant.now();
        Cached hit = cache.get(query);
        if (hit != null && hit.expires().isAfter(now)) {
            return hit.result();
        }
        GitHubSearchResult result = github.searchFirst(query);
        if (result == null) {
            result = GitHubSearchResult.error();
        }
        // Only cache healthy GitHub responses — never poison a 24h slot with a transient 403/429.
        if (result.ok()) {
            cache.put(query, new Cached(result, now.plus(TTL)));
        }
        return result;
    }

    static boolean isNonSoftwareOffer(String angle, String title) {
        if (!"import_or_reseller".equals(angle) && !"accessories_or_addons".equals(angle)) {
            return false;
        }
        String lower = title == null ? "" : title.toLowerCase(Locale.ROOT);
        return !lower.matches(".*\\b(app|tool|api|sdk|software|tracker|bot|plugin|script|dashboard|automation)\\b.*");
    }

    private static void addQuery(List<String> out, String words) {
        if (words == null || words.isBlank()) {
            return;
        }
        String query = words + " archived:false fork:false";
        if (!out.contains(query)) {
            out.add(query);
        }
    }

    static String keywords(String raw, int limit) {
        if (raw == null || raw.isBlank() || limit < 1) {
            return "";
        }
        List<String> words = new ArrayList<>();
        for (String token : raw.toLowerCase(Locale.ROOT).split("[^a-z0-9]+")) {
            if (token.length() < 3 || STOP.contains(token) || words.contains(token)) {
                continue;
            }
            words.add(token);
            if (words.size() >= limit) {
                break;
            }
        }
        return String.join(" ", words);
    }

    private static boolean stale(GitHubRepo repo) {
        return repo.pushedAt() != null && repo.pushedAt().isBefore(Instant.now().minus(FRESH));
    }

    private static boolean contains(List<GitHubRepo> found, GitHubRepo repo) {
        for (GitHubRepo existing : found) {
            if (existing.fullName() != null && existing.fullName().equalsIgnoreCase(repo.fullName())) {
                return true;
            }
        }
        return false;
    }

    private static Map<String, Object> toProject(GitHubRepo repo) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("repo", repo.fullName());
        row.put("url", repo.htmlUrl());
        row.put("stars", repo.stars());
        String licence = repo.licence() == null || repo.licence().isBlank() ? "unknown" : repo.licence();
        row.put("licence", licence);
        row.put("pushedAt", repo.pushedAt() == null ? "" : repo.pushedAt().toString());
        String fit = repo.description() == null ? "" : repo.description().replaceAll("\\s+", " ").trim();
        if (fit.length() > 140) {
            fit = fit.substring(0, 137) + "...";
        }
        row.put("fit", fit.isBlank() ? "Related to this offer." : fit);
        return row;
    }

    private static void markGap(Map<String, Object> idea) {
        idea.put("projects", List.of());
        idea.put("githubStatus", "gap");
        idea.put("githubGap", "Nothing current on GitHub for this offer.");
    }

    private static String text(Object value) {
        return value == null ? "" : String.valueOf(value).trim();
    }

    private record Cached(GitHubSearchResult result, Instant expires) {
    }

    private static final java.util.Set<String> STOP = java.util.Set.of(
            "the", "and", "for", "with", "from", "this", "that", "your", "their", "into", "over",
            "who", "what", "when", "where", "how", "are", "was", "were", "you", "our", "not");
}

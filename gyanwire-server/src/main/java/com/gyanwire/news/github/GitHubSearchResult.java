package com.gyanwire.news.github;

import java.util.List;

/** Outcome of one GitHub Search call — empty page vs rate-limit must not share a path. */
public record GitHubSearchResult(List<GitHubRepo> repos, Status status) {

    public enum Status {
        /** HTTP 2xx; repos may be empty when the rotated page is past total_count. */
        OK,
        /** HTTP 403/429 — Search quota; do not treat as a healthy empty page. */
        RATE_LIMITED,
        /** Transport/HTTP/parse failure. */
        ERROR
    }

    public static GitHubSearchResult ok(List<GitHubRepo> repos) {
        return new GitHubSearchResult(repos == null ? List.of() : List.copyOf(repos), Status.OK);
    }

    public static GitHubSearchResult rateLimited() {
        return new GitHubSearchResult(List.of(), Status.RATE_LIMITED);
    }

    public static GitHubSearchResult error() {
        return new GitHubSearchResult(List.of(), Status.ERROR);
    }

    public boolean ok() {
        return status == Status.OK;
    }
}

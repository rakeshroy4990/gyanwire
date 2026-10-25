package com.gyanwire.news.github;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

@Component
@ConfigurationProperties(prefix = "gyanwire.github")
public class GitHubProperties {

    /** Optional. Raises GitHub Search rate limits when set. */
    private String token = "";
    private String apiBase = "https://api.github.com";
    private int connectTimeoutMs = 5000;
    private int readTimeoutMs = 12000;
    /** Results per search page (GitHub max 100). */
    private int perPage = 50;
    /** Rotate across pages 1..maxPage so the same query does not always return page 1. */
    private int maxPage = 3;

    public String getToken() {
        return token;
    }

    public void setToken(String token) {
        this.token = token == null ? "" : token.trim();
    }

    public String getApiBase() {
        return apiBase;
    }

    public void setApiBase(String apiBase) {
        this.apiBase = apiBase == null || apiBase.isBlank() ? "https://api.github.com" : apiBase.trim();
    }

    public int getConnectTimeoutMs() {
        return connectTimeoutMs;
    }

    public void setConnectTimeoutMs(int connectTimeoutMs) {
        this.connectTimeoutMs = connectTimeoutMs;
    }

    public int getReadTimeoutMs() {
        return readTimeoutMs;
    }

    public void setReadTimeoutMs(int readTimeoutMs) {
        this.readTimeoutMs = readTimeoutMs;
    }

    public int getPerPage() {
        return perPage;
    }

    public void setPerPage(int perPage) {
        this.perPage = Math.max(1, Math.min(perPage, 100));
    }

    public int getMaxPage() {
        return maxPage;
    }

    public void setMaxPage(int maxPage) {
        this.maxPage = Math.max(1, Math.min(maxPage, 10));
    }
}

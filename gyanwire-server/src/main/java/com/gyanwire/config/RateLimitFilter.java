package com.gyanwire.config;

import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class RateLimitFilter extends OncePerRequestFilter {

    private final boolean enabled;
    private final Map<String, Bucket> buckets = new ConcurrentHashMap<>();

    public RateLimitFilter(@Value("${app.ratelimit.enabled:true}") boolean enabled) {
        this.enabled = enabled;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {
        if (!enabled || !request.getRequestURI().startsWith("/api/")) {
            filterChain.doFilter(request, response);
            return;
        }
        String path = request.getRequestURI();
        int perMinute = quotePath(path) ? 120 : (strict(path) ? 20 : 60);
        String key = request.getRemoteAddr() + ":" + (quotePath(path) ? "quote" : (strict(path) ? "llm" : "api"));
        Bucket bucket = buckets.computeIfAbsent(key, ignored -> Bucket.builder()
                .addLimit(Bandwidth.builder().capacity(perMinute).refillGreedy(perMinute, Duration.ofMinutes(1)).build())
                .build());
        if (!bucket.tryConsume(1)) {
            response.setStatus(429);
            response.setContentType("application/json");
            response.getWriter().write("{\"success\":false,\"errorCode\":\"RATE_LIMIT\",\"message\":\"Too many requests.\"}");
            return;
        }
        filterChain.doFilter(request, response);
    }

    static boolean strict(String path) {
        return path.startsWith("/api/search")
                || path.startsWith("/api/ideas")
                || path.startsWith("/api/plans")
                || path.startsWith("/api/action-plans")
                || path.startsWith("/api/briefs")
                || path.startsWith("/api/mcp")
                || path.startsWith("/api/news/feedback")
                || path.equals("/api/news/dismiss")
                || (path.startsWith("/api/news/") && path.endsWith("/ideas"));
    }

    /** Dividend quote fills run many symbols; keep them off the shared 60/min API bucket. */
    static boolean quotePath(String path) {
        return path.startsWith("/api/stocks/quote");
    }
}

package com.gyanwire.analytics.history;

import com.gyanwire.analytics.market.MarketAnalyticsService;
import jakarta.annotation.PreDestroy;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/** Process-wide, bounded write-through refresh. No network calls on the peer request thread. */
@Service
public class PeerFundamentalsRefresh {
    private static final int MAX_PENDING = 1024;
    private final long[] retrySeconds;
    private final long failureCooldownSeconds;
    private final MarketAnalyticsService analytics;
    private final ScheduledThreadPoolExecutor worker;
    private final Map<String, String> states = new HashMap<>();

    @org.springframework.beans.factory.annotation.Autowired
    public PeerFundamentalsRefresh(MarketAnalyticsService analytics) {
        this(analytics,new long[]{15,60,180},TimeUnit.MINUTES.toSeconds(15));
    }

    PeerFundamentalsRefresh(MarketAnalyticsService analytics,long[] retrySeconds,long failureCooldownSeconds) {
        this.analytics = analytics;
        this.retrySeconds=retrySeconds.clone();
        this.failureCooldownSeconds=failureCooldownSeconds;
        worker = new ScheduledThreadPoolExecutor(1, task -> {
            Thread thread = new Thread(task, "peer-fundamentals-refresh");
            thread.setDaemon(true);
            return thread;
        });
        worker.setRemoveOnCancelPolicy(true);
        worker.setExecuteExistingDelayedTasksAfterShutdownPolicy(false);
    }

    /** Stable listing key; NSE and BSE provider caches must not be confused. */
    private String key(Map<String,Object> listing) {
        return listing.get("venue") + ":" + listing.get("isin") + ":" + listing.get("symbol");
    }

    public synchronized String request(Map<String,Object> listing, LocalDate asOf) {
        String key = key(listing);
        String existing = states.get(key);
        if (existing != null) return existing;
        if (worker.isShutdown() || states.size() >= MAX_PENDING) return "deferred";
        states.put(key, "queued");
        schedule(key, new LinkedHashMap<>(listing), asOf, 0, 0);
        return "queued";
    }

    private void schedule(String key, Map<String,Object> listing, LocalDate asOf, int attempt, long delay) {
        worker.schedule(() -> refresh(key, listing, asOf, attempt), delay, TimeUnit.SECONDS);
    }

    private void refresh(String key, Map<String,Object> listing, LocalDate asOf, int attempt) {
        synchronized (this) { states.put(key, "fetching"); }
        boolean retry = true;
        try {
            // Cache is checked again inside classifiedPeer; successful provider responses are persisted.
            var row = analytics.classifiedPeer(listing, attempt==0?asOf:LocalDate.now(com.gyanwire.analytics.jobs.TradingCalendarService.IST), true);
            retry = Boolean.TRUE.equals(row.get("peerRefreshNeeded"));
        } catch (RuntimeException ignored) { /* isolated from the page and other jobs */ }
        synchronized (this) {
            if (worker.isShutdown()) { states.remove(key); return; }
            if (!retry) { states.remove(key); return; }
            if (attempt < retrySeconds.length) {
                states.put(key, "retrying");
                schedule(key, listing, asOf, attempt + 1, retrySeconds[attempt]);
            } else {
                states.put(key, "unavailable");
                // A later visit may retry; avoid tight repeat requests for genuinely unavailable data.
                worker.schedule(() -> { synchronized (this) { states.remove(key); } }, failureCooldownSeconds, TimeUnit.SECONDS);
            }
        }
    }

    @PreDestroy
    public synchronized void close() { worker.shutdownNow(); states.clear(); }
}

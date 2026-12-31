package com.gyanwire.analytics.history;

import com.gyanwire.analytics.market.MarketAnalyticsService;
import org.junit.jupiter.api.Test;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class PeerFundamentalsRefreshTest {
    private final LocalDate day=LocalDate.of(2026,12,30);
    private Map<String,Object> listing(int i) {
        return Map.of("symbol","PEER"+i,"isin","ISIN"+i,"venue",i%2==0?"NSE":"BSE");
    }

    @Test void slowProviderDoesNotBlockRequestsAndAllPeersAreEnqueuedOnce() throws Exception {
        var analytics=mock(MarketAnalyticsService.class);
        var started=new CountDownLatch(1);
        var release=new CountDownLatch(1);
        var completed=new CountDownLatch(9);
        var calls=new ConcurrentHashMap<String,AtomicInteger>();
        when(analytics.classifiedPeer(anyMap(),any(LocalDate.class),eq(true))).thenAnswer(inv->{
            String symbol=String.valueOf(inv.<Map<String,Object>>getArgument(0).get("symbol"));
            calls.computeIfAbsent(symbol,k->new AtomicInteger()).incrementAndGet();
            started.countDown();
            assertTrue(release.await(5,TimeUnit.SECONDS));
            completed.countDown();
            return Map.of("peerRefreshNeeded",false);
        });
        var queue=new PeerFundamentalsRefresh(analytics,new long[]{0},60);
        try {
            assertEquals("queued",queue.request(listing(0),day));
            assertTrue(started.await(2,TimeUnit.SECONDS));
            assertEquals("fetching",queue.request(listing(0),day));
            for(int i=1;i<9;i++) {
                assertEquals("queued",queue.request(listing(i),day));
                assertEquals("queued",queue.request(listing(i),day));
            }
            assertEquals(1,calls.size());
            release.countDown();
            assertTrue(completed.await(4,TimeUnit.SECONDS));
            assertEquals(9,calls.size());
            assertTrue(calls.values().stream().allMatch(v->v.get()==1));
        } finally { release.countDown(); queue.close(); }
    }

    @Test void retriesProviderFailureAndDoesNotPreventOtherPeers() throws Exception {
        var analytics=mock(MarketAnalyticsService.class);
        var attempts=new AtomicInteger();
        var success=new CountDownLatch(2);
        when(analytics.classifiedPeer(anyMap(),any(LocalDate.class),eq(true))).thenAnswer(inv->{
            if ("PEER0".equals(inv.<Map<String,Object>>getArgument(0).get("symbol"))) {
                int attempt=attempts.incrementAndGet();
                if(attempt==1) throw new IllegalStateException("temporary provider failure");
                if(attempt==2) return Map.of("peerRefreshNeeded",true);
            }
            success.countDown();
            return Map.of("peerRefreshNeeded",false);
        });
        var queue=new PeerFundamentalsRefresh(analytics,new long[]{0,0},60);
        try {
            queue.request(listing(0),day);
            queue.request(listing(1),day);
            assertTrue(success.await(4,TimeUnit.SECONDS));
            assertEquals(3,attempts.get());
        } finally { queue.close(); }
    }
}

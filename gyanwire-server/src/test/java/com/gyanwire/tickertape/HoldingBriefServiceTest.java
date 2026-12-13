package com.gyanwire.tickertape;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.cache.MemoryWebResponseStore;
import com.gyanwire.news.FeedFetcher;
import com.gyanwire.news.FeedParser;
import com.gyanwire.research.ResearchException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class HoldingBriefServiceTest {

    private final BriefJsonClient pages = mock(BriefJsonClient.class);
    private final FeedFetcher feeds = mock(FeedFetcher.class);
    private final MemoryWebResponseStore responses = new MemoryWebResponseStore();
    private HoldingBriefService briefs;

    @BeforeEach
    void setUp() {
        briefs = new HoldingBriefService(pages, feeds, new ObjectMapper(), responses);
        when(pages.get(contains("/stocks/info/INFY"))).thenReturn("""
                {"success":true,"data":{"info":{"sector":"IT Services & Consulting","name":"Infosys Limited","ticker":"INFY"}}}
                """);
        when(pages.get(contains("/stock/search?query=INFY"))).thenReturn("""
                {"success":1,"data":[{"id":"IT","shortName":"Infosys"}]}
                """);
        when(pages.get(contains("price-forecast"))).thenReturn("""
                {"success":1,"data":{"high":"1627","mean":"1193","low":"950"}}
                """);
        when(pages.get(contains("stockanalysis.com"))).thenReturn("""
                {"nodes":[{"data":[
                  {"avg":1,"median":2,"low":3,"high":4},
                  1193,1100,950,1627
                ]}]}
                """);
        when(pages.get(contains("analyst-rating"))).thenReturn("""
                {"success":1,"data":{"ratings":[{"name":"Hold","value":"41"}],"finalRating":"Outperform","analystCount":"41"}}
                """);
        when(pages.get(contains("stock-ideas"))).thenReturn("""
                {"success":1,"data":[
                  {"organization":"ICICI Securities","recommend_flag":"SELL","target_price":"940","target_price_date":"2026-07-24"},
                  {"organization":"ICICI Securities","recommend_flag":"BUY","target_price":"1200","target_price_date":"2026-01-01"},
                  {"organization":"Motilal Oswal","recommend_flag":"BUY","target_price":"1300","target_price_date":"2026-10-24"}
                ]}
                """);
        when(feeds.fetch(contains("news.google.com"), isNull(), isNull())).thenReturn(new FeedFetcher.Fetch(
                200,
                null,
                null,
                List.of(
                        new FeedParser.Item("Infosys Limited stock price, news, quote and history - Yahoo", "https://news.example/quote", "", ""),
                        new FeedParser.Item("Promoter cuts stake in Infosys - Mint", "https://www.livemint.com/infy", "Tue, 02 Dec 2025 10:00:00 GMT", "")
                ),
                null
        ));
    }

    @Test
    void returnsTargetConsensusSectorAndARelevantHeadline() {
        Map<String, Object> body = briefs.lookup(UUID.randomUUID(), List.of("infy"));

        @SuppressWarnings("unchecked")
        Map<String, Object> row = ((List<Map<String, Object>>) body.get("holdings")).get(0);
        assertThat(row.get("symbol")).isEqualTo("INFY");
        assertThat(row.get("sector")).isEqualTo("IT Services & Consulting");
        assertThat(row.get("name")).isEqualTo("Infosys Limited");
        assertThat(row.get("target")).isEqualTo("1193");
        assertThat(row.get("median")).isEqualTo("1100");
        assertThat(row.get("consensus")).isEqualTo("Outperform");
        assertThat(row.get("analysts")).isEqualTo("41");
        @SuppressWarnings("unchecked")
        List<Map<String, String>> calls = (List<Map<String, String>>) row.get("calls");
        assertThat(calls).extracting(call -> call.get("name") + " " + call.get("stance") + " " + call.get("target"))
                .containsExactly("Motilal Oswal Buy 1300", "ICICI Securities Sell 940");
        @SuppressWarnings("unchecked")
        List<Map<String, String>> stories = (List<Map<String, String>>) row.get("stories");
        assertThat(stories).hasSize(1);
        assertThat(stories.get(0).get("kind")).isEqualTo("investor");
        assertThat(stories.get(0).get("source")).isEqualTo("Mint");
        assertThat(stories.get(0).get("publishedAt")).isEqualTo("2025-12-02T10:00:00Z");

        briefs.lookup(UUID.randomUUID(), List.of("INFY"));
        verify(pages, times(1)).get(contains("/stock/search?query=INFY"));
        verify(pages).get(contains("stock-ideas?scId=IT&start=0&limit=200"));
    }

    @Test
    void keepsOneCopyWhenTwoOutletsReportTheSameStake() {
        when(feeds.fetch(contains("news.google.com"), isNull(), isNull())).thenReturn(new FeedFetcher.Fetch(
                200,
                null,
                null,
                List.of(
                        new FeedParser.Item(
                                "Motilal Oswal MF buys over Rs 30 crore shares in Spectrum Electrical; Fidelity sells 2.69% stake in Infosys - Moneycontrol.com",
                                "https://news.example/cams-a",
                                "Thu, 10 Sep 2026 10:00:00 GMT",
                                ""),
                        new FeedParser.Item(
                                "Motilal Oswal MF buys stake in Spectrum Electrical; Fidelity offloads 2.69% stake in Infosys - Business Today",
                                "https://news.example/cams-b",
                                "Mon, 14 Sep 2026 10:00:00 GMT",
                                ""),
                        new FeedParser.Item(
                                "Promoter cuts stake in Infosys - Mint",
                                "https://www.livemint.com/infy",
                                "Tue, 02 Dec 2025 10:00:00 GMT",
                                "")
                ),
                null
        ));

        Map<String, Object> body = briefs.lookup(UUID.randomUUID(), List.of("INFY"));

        @SuppressWarnings("unchecked")
        Map<String, Object> row = ((List<Map<String, Object>>) body.get("holdings")).get(0);
        @SuppressWarnings("unchecked")
        List<Map<String, String>> stories = (List<Map<String, String>>) row.get("stories");
        assertThat(stories).hasSize(2);
        assertThat(stories).extracting(story -> story.get("title")).containsExactly(
                "Motilal Oswal MF buys stake in Spectrum Electrical; Fidelity offloads 2.69% stake in Infosys",
                "Promoter cuts stake in Infosys");
        assertThat(stories.get(0).get("source")).isEqualTo("Business Today");
        assertThat(stories.get(0).get("publishedAt")).isEqualTo("2026-09-14T10:00:00Z");
    }

    @Test
    void loadsTheCompanyPageAndTheSearchAtTheSameTime() throws Exception {
        CountDownLatch started = new CountDownLatch(2);
        CountDownLatch release = new CountDownLatch(1);
        when(pages.get(anyString())).thenAnswer(invocation -> {
            String url = invocation.getArgument(0, String.class);
            if (url.contains("/stocks/info/") || url.contains("/stock/search")) {
                started.countDown();
                release.await(3, TimeUnit.SECONDS);
            }
            if (url.contains("/stocks/info/TCS")) {
                return """
                        {"success":true,"data":{"info":{"sector":"IT Services & Consulting","name":"Tata Consultancy Services","ticker":"TCS"}}}
                        """;
            }
            if (url.contains("/stock/search?query=TCS")) {
                return """
                        {"success":1,"data":[{"id":"TCS","shortName":"TCS"}]}
                        """;
            }
            if (url.contains("price-forecast")) {
                return """
                        {"success":1,"data":{"high":"4500","mean":"4100","low":"3600"}}
                        """;
            }
            if (url.contains("analyst-rating")) {
                return """
                        {"success":1,"data":{"ratings":[{"name":"Buy","value":"12"}],"finalRating":"Buy","analystCount":"12"}}
                        """;
            }
            return "";
        });
        ExecutorService caller = Executors.newSingleThreadExecutor();
        try {
            Future<Map<String, Object>> pending = caller.submit(
                    () -> briefs.lookup(UUID.randomUUID(), List.of("TCS")));
            assertThat(started.await(3, TimeUnit.SECONDS)).isTrue();
            release.countDown();
            @SuppressWarnings("unchecked")
            Map<String, Object> row = ((List<Map<String, Object>>) pending.get(5, TimeUnit.SECONDS).get("holdings")).get(0);
            assertThat(row.get("sector")).isEqualTo("IT Services & Consulting");
            assertThat(row.get("target")).isEqualTo("4100");
            assertThat(row.get("consensus")).isEqualTo("Buy");
        } finally {
            release.countDown();
            caller.shutdownNow();
        }
    }

    @Test
    void rejectsAMissingUserAndTooManySymbols() {
        assertThatThrownBy(() -> briefs.lookup(null, List.of("INFY")))
                .isInstanceOf(ResearchException.class)
                .hasFieldOrPropertyWithValue("errorCode", "AUTH_UNAUTHORIZED");
        assertThatThrownBy(() -> briefs.lookup(UUID.randomUUID(), List.of("A", "B", "C", "D", "E", "F")))
                .isInstanceOf(ResearchException.class)
                .hasFieldOrPropertyWithValue("errorCode", "VALIDATION_ERROR");
        verify(pages, times(0)).get(anyString());
    }

    @Test
    void returnsTheSavedBriefWhenTheWebCallsFail() {
        Map<String, Object> first = briefs.lookup(UUID.randomUUID(), List.of("INFY"));
        @SuppressWarnings("unchecked")
        Map<String, Object> live = ((List<Map<String, Object>>) first.get("holdings")).get(0);
        assertThat(live.get("fromCache")).isNull();
        assertThat(live.get("target")).isEqualTo("1193");

        briefs.clearMemoryForTest();
        when(pages.get(anyString())).thenThrow(new RuntimeException("tickertape down"));
        when(feeds.fetch(anyString(), isNull(), isNull())).thenThrow(new RuntimeException("news down"));

        Map<String, Object> second = briefs.lookup(UUID.randomUUID(), List.of("INFY"));
        @SuppressWarnings("unchecked")
        Map<String, Object> saved = ((List<Map<String, Object>>) second.get("holdings")).get(0);
        assertThat(saved.get("fromCache")).isEqualTo(true);
        assertThat(saved.get("target")).isEqualTo("1193");
        assertThat(saved.get("name")).isEqualTo("Infosys Limited");
        @SuppressWarnings("unchecked")
        List<Map<String, String>> calls = (List<Map<String, String>>) saved.get("calls");
        assertThat(calls).extracting(call -> call.get("name") + " " + call.get("stance") + " " + call.get("target"))
                .contains("ICICI Securities Sell 940");
    }

    @Test
    void aSectorOnlyReplyDoesNotReplaceSavedTargets() {
        briefs.lookup(UUID.randomUUID(), List.of("INFY"));
        briefs.clearMemoryForTest();
        when(pages.get(anyString())).thenAnswer(invocation -> {
            String url = invocation.getArgument(0);
            if (url.contains("/stocks/info/INFY")) {
                return """
                        {"success":true,"data":{"info":{"sector":"IT Services & Consulting","name":"Infosys Limited","ticker":"INFY"}}}
                        """;
            }
            throw new RuntimeException("moneycontrol down");
        });

        Map<String, Object> body = briefs.lookup(UUID.randomUUID(), List.of("INFY"));
        @SuppressWarnings("unchecked")
        Map<String, Object> row = ((List<Map<String, Object>>) body.get("holdings")).get(0);
        assertThat(row.get("fromCache")).isEqualTo(true);
        assertThat(row.get("target")).isEqualTo("1193");
        assertThat(row.get("consensus")).isEqualTo("Outperform");
    }
}

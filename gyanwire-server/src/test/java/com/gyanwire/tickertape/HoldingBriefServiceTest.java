package com.gyanwire.tickertape;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.cache.MemoryWebResponseStore;
import com.gyanwire.cache.WebResponseStore;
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

    @Test
    void researchDiscoveryKeepsDatedRelevantLinksWithoutExtractingTargets() {
        var now = java.time.Instant.parse("2026-12-28T12:00:00Z");
        var links = HoldingBriefService.researchLinksFrom(List.of(
                new FeedParser.Item("Thermax price target - Research Desk", "https://example.com/a", "2026-06-01T10:00:00Z", ""),
                new FeedParser.Item("Other Industries price target - Research Desk", "https://example.com/b", "2026-06-01T10:00:00Z", ""),
                new FeedParser.Item("Thermax price target - Research Desk", "https://example.com/c", "", ""),
                new FeedParser.Item("Thermax price target - Research Desk", "https://example.com/d", "2027-01-01T10:00:00Z", "")
        ), "Thermax", now);
        assertThat(links).hasSize(1);
        assertThat(links.get(0)).containsEntry("url", "https://example.com/a").doesNotContainKey("target");
    }

    @Test
    void neverUsesTheFirstUnrelatedMoneycontrolSearchHit() throws Exception {
        var root = new ObjectMapper().readTree("""
                {"success":1,"data":[{"id":"OTHER","shortName":"Other Industries"},{"id":"HA","shortName":"Hindustan Aeronautics"}]}
                """);
        assertThat(HoldingBriefTexts.verifiedScId(root, "HAL", "Hindustan Aeronautics Limited")).isEqualTo("HA");
        assertThat(HoldingBriefTexts.verifiedScId(root, "CAMS", "Computer Age Management Services Ltd")).isEmpty();
    }

    @Test
    void savedPortfolioLookupNeverCallsProviders() {
        responses.remember(com.gyanwire.cache.WebResponseStore.brief("INFY"),
                Map.of("symbol", "INFY", "name", "Infosys", "target", "1250"));
        var result = briefs.lookupSaved(UUID.randomUUID(), List.of("INFY", "RELIANCE"));
        assertThat(result.get("holdings").toString()).contains("1250", "RELIANCE");
        org.mockito.Mockito.verifyNoInteractions(pages, feeds);
    }

    private final BriefJsonClient pages = mock(BriefJsonClient.class);
    private final FeedFetcher feeds = mock(FeedFetcher.class);
    private final MemoryWebResponseStore responses = new MemoryWebResponseStore();
    private HoldingBriefService briefs;

    @BeforeEach
    void setUp() {
        briefs = new HoldingBriefService(pages, feeds, new ObjectMapper(), responses);
        when(pages.get(contains("/stocks/search?text=INFY"))).thenReturn("""
                {"success":true,"data":{"searchResults":[{"sid":"INFY","stock":{"info":{"ticker":"INFY"}}}]}}
                """);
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
                  {"organization":"ICICI Securities","recommend_flag":"SELL","target_price":"940","target_price_date":"2026-07-24","heading":"Sell Infosys; target of Rs 940: ICICI Securities","attachment":"https://images.moneycontrol.com/static-mcnews/2026/07/infy-icici.pdf"},
                  {"organization":"ICICI Securities","recommend_flag":"BUY","target_price":"1200","target_price_date":"2026-01-01","heading":"Buy Infosys; target of Rs 1200: ICICI Securities","attachment":"https://images.moneycontrol.com/static-mcnews/2026/01/infy-icici.pdf"},
                  {"organization":"Motilal Oswal","recommend_flag":"BUY","target_price":"1300","target_price_date":"2026-10-24","heading":"Buy Infosys; target of Rs 1300: Motilal Oswal","attachment":"https://images.moneycontrol.com/static-mcnews/2026/10/infy-motilal.pdf"}
                ]}
                """);
        when(feeds.fetch(contains("news.google.com"), isNull(), isNull())).thenReturn(new FeedFetcher.Fetch(
                200,
                null,
                null,
                List.of(
                        new FeedParser.Item("Infosys Limited stock price, news, quote and history - Yahoo", "https://news.example/quote", "", ""),
                        new FeedParser.Item("Promoter cuts stake in Infosys - Mint", "https://www.livemint.com/infy", "Tue, 15 Dec 2026 10:00:00 GMT", "")
                ),
                null
        ));
    }

    @Test
    void exactBseResearchUsesExchangeSpecificRequestsAndIsolatedCache() {
        var listing=Map.<String,Object>of("listingId",81L,"symbol","INFY","venue","BSE",
                "bseCode","500001","isin","INE123A01012","companyName","Another issuer");
        when(pages.get(contains("query=500001"))).thenReturn("""
                {"success":1,"data":[{"id":"WRONG","bseCode":"500002"},{"id":"RIGHT","bseCode":"500001","isin":"INE123A01012"}]}
                """);
        var user=UUID.randomUUID();
        var result=briefs.lookupListing(user,listing);
        var row=(Map<?,?>)((List<?>)result.get("holdings")).get(0);
        assertThat(row.get("symbol")).isEqualTo("INFY");
        assertThat(row.get("exchange")).isEqualTo("BSE");
        assertThat(row.get("listingId")).isEqualTo(81L);
        assertThat(row.get("researchIdentityVerified")).isEqualTo(true);
        assertThat(row.get("target")).isEqualTo("1193");
        briefs.lookupListing(user,listing);
        verify(pages,times(1)).get(contains("query=500001"));
        verify(pages,times(2)).get(contains("scId=RIGHT&ex=B"));
        verify(pages,org.mockito.Mockito.never()).get(contains("scId=WRONG"));
        verify(pages,org.mockito.Mockito.never()).get(contains("stockanalysis.com"));
        assertThat(briefs.lookupSaved(user,List.of("INFY")).toString()).doesNotContain("1193");
    }

    @Test
    void conflictingBseIdentifiersCannotLoadTargets() throws Exception {
        var json=new ObjectMapper().readTree("""
                {"success":1,"data":[{"id":"WRONG","bseCode":"500001","isin":"INE999A01012"}]}
                """);
        assertThat(HoldingBriefTexts.verifiedBseScId(json,"500001","INE123A01012")).isEmpty();
        when(pages.get(contains("query=500001"))).thenReturn(json.toString());
        var row=(Map<?,?>)((List<?>)briefs.lookupListing(UUID.randomUUID(),Map.of(
                "listingId",81L,"symbol","BSETEST","venue","BSE","bseCode","500001","isin","INE123A01012")).get("holdings")).get(0);
        assertThat(row.get("researchStatus")).isEqualTo("identity_unavailable");
        assertThat(row.get("target")).isEqualTo("");
        verify(pages,org.mockito.Mockito.never()).get(contains("price-forecast"));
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
        assertThat(row).containsEntry("targetSource", "Moneycontrol").containsEntry("medianSource", "Stock Analysis");
        assertThat(row.get("consensus")).isEqualTo("Outperform");
        assertThat(row.get("analysts")).isEqualTo("41");
        @SuppressWarnings("unchecked")
        List<Map<String, String>> calls = (List<Map<String, String>>) row.get("calls");
        assertThat(calls).extracting(call -> call.get("name") + " " + call.get("stance") + " " + call.get("target"))
                .containsExactly("Motilal Oswal Buy 1300", "ICICI Securities Sell 940");
        @SuppressWarnings("unchecked")
        List<Map<String, String>> notes = (List<Map<String, String>>) row.get("notes");
        assertThat(notes).extracting(note -> note.get("name") + " " + note.get("target") + " " + note.get("heading"))
                .containsExactly(
                        "Motilal Oswal 1300 Buy Infosys; target of Rs 1300: Motilal Oswal",
                        "ICICI Securities 940 Sell Infosys; target of Rs 940: ICICI Securities",
                        "ICICI Securities 1200 Buy Infosys; target of Rs 1200: ICICI Securities");
        assertThat(notes.get(0).get("url")).isEqualTo("https://images.moneycontrol.com/static-mcnews/2026/10/infy-motilal.pdf");
        @SuppressWarnings("unchecked")
        List<Map<String, String>> stories = (List<Map<String, String>>) row.get("stories");
        assertThat(stories).hasSize(1);
        assertThat(stories.get(0).get("kind")).isEqualTo("investor");
        assertThat(stories.get(0).get("source")).isEqualTo("Mint");
        assertThat(stories.get(0).get("publishedAt")).isEqualTo("2026-12-15T10:00:00Z");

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
                                "Thu, 10 Dec 2026 10:00:00 GMT",
                                ""),
                        new FeedParser.Item(
                                "Motilal Oswal MF buys stake in Spectrum Electrical; Fidelity offloads 2.69% stake in Infosys - Business Today",
                                "https://news.example/cams-b",
                                "Mon, 14 Dec 2026 10:00:00 GMT",
                                ""),
                        new FeedParser.Item(
                                "Promoter cuts stake in Infosys - Mint",
                                "https://www.livemint.com/infy",
                                "Tue, 15 Dec 2026 10:00:00 GMT",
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
        assertThat(stories.get(0).get("publishedAt")).isEqualTo("2026-12-14T10:00:00Z");
    }

    @Test
    void loadsTheCompanyPageAndTheSearchAtTheSameTime() throws Exception {
        CountDownLatch started = new CountDownLatch(2);
        CountDownLatch release = new CountDownLatch(1);
        when(pages.get(anyString())).thenAnswer(invocation -> {
            String url = invocation.getArgument(0, String.class);
            if (url.contains("/stocks/search?text=") || url.contains("/stock/search")) {
                started.countDown();
                release.await(3, TimeUnit.SECONDS);
            }
            if (url.contains("/stocks/search?text=TCS")) {
                return """
                        {"success":true,"data":{"searchResults":[{"sid":"TCS","stock":{"info":{"ticker":"TCS"}}}]}}
                        """;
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
            if (url.contains("/stocks/search?text=INFY")) {
                return """
                        {"success":true,"data":{"searchResults":[{"sid":"INFY","stock":{"info":{"ticker":"INFY"}}}]}}
                        """;
            }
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

    @Test
    void readsTheCompanyNameFromTheTickertapeSid() {
        when(pages.get(contains("/stocks/search?text=HDFCBANK"))).thenReturn("""
                {"success":true,"data":{"searchResults":[{"sid":"HDBK","stock":{"info":{"ticker":"HDFCBANK"}}}]}}
                """);
        when(pages.get(contains("/stocks/info/HDBK"))).thenReturn("""
                {"success":true,"data":{"info":{"sector":"Private Banks","name":"HDFC Bank Limited","ticker":"HDFCBANK"}}}
                """);
        when(pages.get(contains("/stock/search?query=HDFCBANK"))).thenReturn("""
                {"success":1,"data":[{"id":"HDFBAN","shortName":"HDFC Bank"}]}
                """);

        Map<String, Object> body = briefs.lookup(UUID.randomUUID(), List.of("HDFCBANK"));

        @SuppressWarnings("unchecked")
        Map<String, Object> row = ((List<Map<String, Object>>) body.get("holdings")).get(0);
        assertThat(row.get("name")).isEqualTo("HDFC Bank Limited");
        assertThat(row.get("sector")).isEqualTo("Private Banks");
        verify(pages).get(contains("/stocks/info/HDBK"));
    }

    @Test
    void dropsHouseNotesAndCallsOlderThanTwelveMonths() {
        when(pages.get(contains("stock-ideas"))).thenReturn("""
                {"success":1,"data":[
                  {"organization":"ICICI Securities","recommend_flag":"BUY","target_price":"920","target_price_date":"2026-10-18","heading":"Buy Infosys; target of Rs 920: ICICI Securities","attachment":"https://images.moneycontrol.com/static-mcnews/2026/10/infy-icici.pdf"},
                  {"organization":"Geojit Financial Services","recommend_flag":"BUY","target_price":"2192","target_price_date":"2025-05-06","heading":"Buy Infosys; target of Rs 2192: Geojit","attachment":"https://images.moneycontrol.com/static-mcnews/2025/05/infy-geojit.pdf"}
                ]}
                """);

        Map<String, Object> body = briefs.lookup(UUID.randomUUID(), List.of("INFY"));

        @SuppressWarnings("unchecked")
        Map<String, Object> row = ((List<Map<String, Object>>) body.get("holdings")).get(0);
        @SuppressWarnings("unchecked")
        List<Map<String, String>> notes = (List<Map<String, String>>) row.get("notes");
        @SuppressWarnings("unchecked")
        List<Map<String, String>> calls = (List<Map<String, String>>) row.get("calls");
        assertThat(notes).extracting(note -> note.get("name") + " " + note.get("target"))
                .containsExactly("ICICI Securities 920");
        assertThat(calls).extracting(call -> call.get("name") + " " + call.get("target"))
                .containsExactly("ICICI Securities 920");
    }

    @Test
    void dropsHeadlinesOlderThanThirtyDays() {
        when(feeds.fetch(contains("news.google.com"), isNull(), isNull())).thenReturn(new FeedFetcher.Fetch(
                200,
                null,
                null,
                List.of(
                        new FeedParser.Item("Promoter cuts stake in Infosys - Mint", "https://www.livemint.com/infy-new", "Tue, 15 Dec 2026 10:00:00 GMT", ""),
                        new FeedParser.Item("Infosys announces a merger with a European IT firm - Mint", "https://www.livemint.com/infy-old", "Tue, 02 Dec 2025 10:00:00 GMT", "")
                ),
                null
        ));

        Map<String, Object> body = briefs.lookup(UUID.randomUUID(), List.of("INFY"));

        @SuppressWarnings("unchecked")
        Map<String, Object> row = ((List<Map<String, Object>>) body.get("holdings")).get(0);
        @SuppressWarnings("unchecked")
        List<Map<String, String>> stories = (List<Map<String, String>>) row.get("stories");
        assertThat(stories).extracting(story -> story.get("title"))
                .containsExactly("Promoter cuts stake in Infosys");
    }

    @Test
    void keepsRecentHeadlinesWhenOlderOnesFillTheFeedFirst() {
        when(feeds.fetch(contains("news.google.com"), isNull(), isNull())).thenReturn(new FeedFetcher.Fetch(
                200,
                null,
                null,
                List.of(
                        new FeedParser.Item("Infosys announces a merger with a European IT firm - Mint", "https://www.livemint.com/infy-old-1", "Tue, 02 Dec 2025 10:00:00 GMT", ""),
                        new FeedParser.Item("Promoter cuts stake in Infosys after a block deal - Mint", "https://www.livemint.com/infy-old-2", "Sun, 04 Oct 2026 07:00:00 GMT", ""),
                        new FeedParser.Item("Infosys profit rises on higher guidance - BS", "https://www.business-standard.com/infy-old-3", "Sat, 17 Oct 2026 07:00:00 GMT", ""),
                        new FeedParser.Item("Promoter cuts stake in Infosys - Mint", "https://www.livemint.com/infy-new", "Tue, 15 Dec 2026 10:00:00 GMT", ""),
                        new FeedParser.Item("Infosys wins a campus plant order - ET", "https://economictimes.indiatimes.com/infy-new", "Tue, 22 Dec 2026 10:00:00 GMT", "")
                ),
                null
        ));

        Map<String, Object> body = briefs.lookup(UUID.randomUUID(), List.of("INFY"));

        @SuppressWarnings("unchecked")
        Map<String, Object> row = ((List<Map<String, Object>>) body.get("holdings")).get(0);
        @SuppressWarnings("unchecked")
        List<Map<String, String>> stories = (List<Map<String, String>>) row.get("stories");
        assertThat(stories).extracting(story -> story.get("title"))
                .containsExactly("Promoter cuts stake in Infosys", "Infosys wins a campus plant order");
    }

    @Test
    void dropsStaleNotesAndHeadlinesWhenASavedBriefIsReturned() {
        briefs.lookup(UUID.randomUUID(), List.of("INFY"));
        responses.remember(WebResponseStore.brief("INFY"), Map.ofEntries(
                Map.entry("symbol", "INFY"),
                Map.entry("name", "Infosys Limited"),
                Map.entry("sector", "IT Services & Consulting"),
                Map.entry("target", "1193"),
                Map.entry("high", "1627"),
                Map.entry("low", "950"),
                Map.entry("median", "1100"),
                Map.entry("consensus", "Outperform"),
                Map.entry("analysts", "41"),
                Map.entry("ratings", List.of()),
                Map.entry("calls", List.of(
                        Map.of("name", "ICICI Securities", "stance", "Buy", "target", "920", "date", "2026-10-18"),
                        Map.of("name", "Geojit Financial Services", "stance", "Buy", "target", "2192", "date", "2025-05-06")
                )),
                Map.entry("notes", List.of(
                        Map.of("name", "ICICI Securities", "stance", "Buy", "target", "920", "date", "2026-10-18"),
                        Map.of("name", "Geojit Financial Services", "stance", "Buy", "target", "2192", "date", "2025-05-06"),
                        Map.of("name", "Sharekhan", "stance", "Buy", "target", "2100")
                )),
                Map.entry("stories", List.of(
                        Map.of("title", "Promoter cuts stake in Infosys", "url", "https://www.livemint.com/infy", "source", "Mint", "kind", "investor", "publishedAt", "2026-12-15T10:00:00Z"),
                        Map.of("title", "Infosys announces a merger with a European IT firm", "url", "https://www.livemint.com/infy-old", "source", "Mint", "kind", "major", "publishedAt", "2025-12-02T10:00:00Z"),
                        Map.of("title", "Infosys undated headline", "url", "https://www.livemint.com/infy-undated", "source", "Mint", "kind", "major")
                ))
        ));
        briefs.clearMemoryForTest();
        when(pages.get(anyString())).thenThrow(new RuntimeException("tickertape down"));
        when(feeds.fetch(anyString(), isNull(), isNull())).thenThrow(new RuntimeException("news down"));

        Map<String, Object> body = briefs.lookup(UUID.randomUUID(), List.of("INFY"));
        @SuppressWarnings("unchecked")
        Map<String, Object> row = ((List<Map<String, Object>>) body.get("holdings")).get(0);
        assertThat(row.get("fromCache")).isEqualTo(true);
        @SuppressWarnings("unchecked")
        List<Map<String, String>> notes = (List<Map<String, String>>) row.get("notes");
        @SuppressWarnings("unchecked")
        List<Map<String, String>> calls = (List<Map<String, String>>) row.get("calls");
        @SuppressWarnings("unchecked")
        List<Map<String, String>> stories = (List<Map<String, String>>) row.get("stories");
        assertThat(notes).extracting(note -> note.get("name") + " " + note.get("target"))
                .containsExactly("ICICI Securities 920");
        assertThat(calls).extracting(call -> call.get("name") + " " + call.get("target"))
                .containsExactly("ICICI Securities 920");
        assertThat(stories).extracting(story -> story.get("title"))
                .containsExactly("Promoter cuts stake in Infosys");
    }

    @Test
    void dropsASavedConsensusTargetWhenEveryHouseNoteIsPreSplit() {
        briefs.lookup(UUID.randomUUID(), List.of("INFY"));
        responses.remember(WebResponseStore.brief("INFY"), Map.ofEntries(
                Map.entry("symbol", "INFY"),
                Map.entry("name", "Infosys Limited"),
                Map.entry("sector", "IT Services & Consulting"),
                Map.entry("target", "2192"),
                Map.entry("high", "2350"),
                Map.entry("low", "1934"),
                Map.entry("median", "2200"),
                Map.entry("consensus", "Buy"),
                Map.entry("analysts", "41"),
                Map.entry("ratings", List.of()),
                Map.entry("calls", List.of(
                        Map.of("name", "Geojit Financial Services", "stance", "Buy", "target", "2192", "date", "2025-05-06")
                )),
                Map.entry("notes", List.of(
                        Map.of("name", "Geojit Financial Services", "stance", "Buy", "target", "2192", "date", "2025-05-06")
                )),
                Map.entry("stories", List.of())
        ));
        briefs.clearMemoryForTest();
        when(pages.get(anyString())).thenThrow(new RuntimeException("tickertape down"));
        when(feeds.fetch(anyString(), isNull(), isNull())).thenThrow(new RuntimeException("news down"));

        Map<String, Object> body = briefs.lookup(UUID.randomUUID(), List.of("INFY"));
        @SuppressWarnings("unchecked")
        Map<String, Object> row = ((List<Map<String, Object>>) body.get("holdings")).get(0);
        assertThat(row.get("fromCache")).isEqualTo(true);
        assertThat(row.get("target")).isEqualTo("2192");
        @SuppressWarnings("unchecked")
        List<Map<String, String>> notes = (List<Map<String, String>>) row.get("notes");
        assertThat(notes).isEmpty();
    }

    @Test
    void dropsASavedConsensusTargetWhenAnyHouseNoteIsPreSplit() {
        briefs.lookup(UUID.randomUUID(), List.of("INFY"));
        responses.remember(WebResponseStore.brief("INFY"), Map.ofEntries(
                Map.entry("symbol", "INFY"),
                Map.entry("name", "Infosys Limited"),
                Map.entry("sector", "IT Services & Consulting"),
                Map.entry("target", "2192"),
                Map.entry("high", "2350"),
                Map.entry("low", "1934"),
                Map.entry("median", "2200"),
                Map.entry("consensus", "Buy"),
                Map.entry("analysts", "41"),
                Map.entry("ratings", List.of()),
                Map.entry("calls", List.of(
                        Map.of("name", "ICICI Securities", "stance", "Buy", "target", "920", "date", "2026-10-18"),
                        Map.of("name", "Geojit Financial Services", "stance", "Buy", "target", "2192", "date", "2025-05-06")
                )),
                Map.entry("notes", List.of(
                        Map.of("name", "ICICI Securities", "stance", "Buy", "target", "920", "date", "2026-10-18"),
                        Map.of("name", "Geojit Financial Services", "stance", "Buy", "target", "2192", "date", "2025-05-06")
                )),
                Map.entry("stories", List.of())
        ));
        briefs.clearMemoryForTest();
        when(pages.get(anyString())).thenThrow(new RuntimeException("tickertape down"));
        when(feeds.fetch(anyString(), isNull(), isNull())).thenThrow(new RuntimeException("news down"));

        Map<String, Object> body = briefs.lookup(UUID.randomUUID(), List.of("INFY"));
        @SuppressWarnings("unchecked")
        Map<String, Object> row = ((List<Map<String, Object>>) body.get("holdings")).get(0);
        assertThat(row.get("fromCache")).isEqualTo(true);
        assertThat(row.get("target")).isEqualTo("2192");
        @SuppressWarnings("unchecked")
        List<Map<String, String>> notes = (List<Map<String, String>>) row.get("notes");
        assertThat(notes).extracting(note -> note.get("name") + " " + note.get("target"))
                .containsExactly("ICICI Securities 920");
    }

    @Test
    void dropsUndatedHeadlinesAndOldItemsWhenGoogleIgnoresTheDateWindow() {
        when(feeds.fetch(contains("news.google.com"), isNull(), isNull())).thenReturn(new FeedFetcher.Fetch(
                200,
                null,
                null,
                List.of(
                        new FeedParser.Item("Promoter cuts stake in Infosys - Mint", "https://www.livemint.com/infy-new", "Tue, 15 Dec 2026 10:00:00 GMT", ""),
                        new FeedParser.Item("Infosys announces a merger with a European IT firm - Mint", "https://www.livemint.com/infy-old", "Tue, 02 Dec 2025 10:00:00 GMT", ""),
                        new FeedParser.Item("Infosys wins a campus plant order - ET", "https://economictimes.indiatimes.com/infy-undated", "", "")
                ),
                null
        ));

        Map<String, Object> body = briefs.lookup(UUID.randomUUID(), List.of("INFY"));

        @SuppressWarnings("unchecked")
        Map<String, Object> row = ((List<Map<String, Object>>) body.get("holdings")).get(0);
        @SuppressWarnings("unchecked")
        List<Map<String, String>> stories = (List<Map<String, String>>) row.get("stories");
        assertThat(stories).extracting(story -> story.get("title"))
                .containsExactly("Promoter cuts stake in Infosys");
        verify(feeds, times(2)).fetch(contains("when%3A30d"), isNull(), isNull());
    }
}

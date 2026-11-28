package com.gyanwire.plans;

import com.gyanwire.research.ResearchException;
import com.gyanwire.research.engine.DiscoverService;
import com.gyanwire.research.engine.HttpFetchClient;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class StoryBriefServiceTest {

    private static final String PAGE = "https://news.example/hpcl";
    private static final String HEADLINE = "HPCL launches a prepaid fuel card";

    @Test
    void returnsASavedBriefWithoutSearchingAgain() {
        DiscoverService discover = mock(DiscoverService.class);
        HttpFetchClient fetch = mock(HttpFetchClient.class);
        StoryBriefStore store = mock(StoryBriefStore.class);
        StoryBriefService service = new StoryBriefService(discover, fetch, store);
        UUID user = UUID.randomUUID();
        var line = new StoryBriefLines.Line(
                "whatHappened",
                "HPCL launched a prepaid fuel card for truck fleets.",
                PAGE,
                "HPCL launched a prepaid fuel card for truck fleets.");
        when(store.resolveIdea(user, null, HEADLINE)).thenReturn(null);
        when(store.find(user, null, HEADLINE)).thenReturn(List.of(line));

        Map<String, Object> out = service.open(user, null, HEADLINE);

        assertThat(out.get("status")).isEqualTo("ready");
        verify(discover, never()).discoverPages(anyString(), anyInt(), any());
        verify(store, never()).save(any(), any(), any(), any());
    }

    @Test
    void savesSentencesCopiedFromFetchedPages() throws Exception {
        DiscoverService discover = mock(DiscoverService.class);
        HttpFetchClient fetch = mock(HttpFetchClient.class);
        StoryBriefStore store = mock(StoryBriefStore.class);
        StoryBriefService service = new StoryBriefService(discover, fetch, store);
        UUID user = UUID.randomUUID();
        when(store.resolveIdea(user, null, HEADLINE)).thenReturn(null);
        when(store.find(user, null, HEADLINE)).thenReturn(null);
        when(discover.discoverPages(HEADLINE, 4, List.of())).thenReturn(List.of(Map.of(
                "title", "HPCL card",
                "url", PAGE,
                "description", "A fuel card",
                "source", "duckduckgo")));
        when(fetch.get(eq(PAGE), anyString(), anyInt())).thenReturn("""
                <html><body><p>HPCL launched a prepaid fuel card for truck fleets. Fleet buyers pay Rs 500 for the prepaid card.</p></body></html>
                """);

        Map<String, Object> out = service.open(user, null, HEADLINE);

        assertThat(out.get("status")).isEqualTo("ready");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> lines = (List<Map<String, Object>>) out.get("lines");
        assertThat(lines).isNotEmpty();
        assertThat(lines).allMatch(line -> PAGE.equals(line.get("url")));
        assertThat(lines).noneMatch(line -> String.valueOf(line.get("sentence")).contains("doubled overnight"));
        verify(store).save(eq(user), eq(null), eq(HEADLINE), any());
    }

    @Test
    void doesNotSaveWhenTheSearchFails() {
        DiscoverService discover = mock(DiscoverService.class);
        HttpFetchClient fetch = mock(HttpFetchClient.class);
        StoryBriefStore store = mock(StoryBriefStore.class);
        StoryBriefService service = new StoryBriefService(discover, fetch, store);
        UUID user = UUID.randomUUID();
        when(store.resolveIdea(user, null, HEADLINE)).thenReturn(null);
        when(store.find(user, null, HEADLINE)).thenReturn(null);
        when(discover.discoverPages(HEADLINE, 4, List.of()))
                .thenThrow(new ResearchException("Could not discover pages right now.", "DISCOVERY_EMPTY", 502));

        Map<String, Object> out = service.open(user, null, HEADLINE);

        assertThat(out.get("status")).isEqualTo("empty");
        assertThat(out.get("lines")).isEqualTo(List.of());
        verify(store, never()).save(any(), any(), any(), any());
    }
}

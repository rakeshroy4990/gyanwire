package com.gyanwire.showcase;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ShowcaseServiceTest {

    private final ObjectMapper mapper = new ObjectMapper();

    private static Map<String, Object> row(String hash, String newsTitle, String body) {
        return Map.of(
                "urlHash", hash,
                "url", "https://www.example.com/a",
                "newsTitle", newsTitle,
                "industry", "Medical",
                "body", body);
    }

    private static final String BODY = """
            {"title":"File logs for labs","oneLiner":"Done-for-you filing.","customer":{"who":"Lab owners","where":"Pune"},
             "revenueModel":{"type":"service","price":"₹6,000 per lab"},"whyNow":"Deadline is 1 Nov.",
             "buildEffort":"days","firstWeek":["Call 10 labs","Draft the form","Sign 2 labs","Extra"],
             "userId":"secret"}
            """;

    @Test
    void shapesOneItemPerStoryWithoutUserFields() {
        List<Map<String, Object>> out = ShowcaseService.shape(List.of(
                row("h1", "Labs told to file logs", BODY),
                row("h1", "Duplicate story", BODY),
                row("h2", "Second story", BODY)), mapper);

        assertThat(out).hasSize(2);
        Map<String, Object> first = out.get(0);
        assertThat(first).containsOnlyKeys("story", "idea", "steps");
        assertThat((Map<String, Object>) first.get("story"))
                .containsEntry("title", "Labs told to file logs")
                .containsEntry("source", "example.com");
        assertThat((Map<String, Object>) first.get("idea"))
                .containsEntry("forWhom", "Lab owners")
                .containsEntry("price", "₹6,000 per lab")
                .containsEntry("effort", "days")
                .doesNotContainKey("userId");
        assertThat((List<String>) first.get("steps")).containsExactly("Call 10 labs", "Draft the form", "Sign 2 labs");
    }

    @Test
    void skipsRowsWithoutTitleOrBrokenJson() {
        List<Map<String, Object>> out = ShowcaseService.shape(List.of(
                row("h1", "Story", "{not json"),
                row("h2", "Story", "{\"title\":\"\",\"oneLiner\":\"x\"}"),
                row("h3", "", BODY)), mapper);
        assertThat(out).isEmpty();
    }

    @Test
    void capsAtThreeAndClipsLongText() {
        String longLine = "x".repeat(400);
        String body = "{\"title\":\"T\",\"oneLiner\":\"" + longLine + "\"}";
        List<Map<String, Object>> out = ShowcaseService.shape(List.of(
                row("a", "S", body), row("b", "S", body), row("c", "S", body), row("d", "S", body)), mapper);
        assertThat(out).hasSize(3);
        String clipped = (String) ((Map<String, Object>) out.get(0).get("idea")).get("oneLiner");
        assertThat(clipped).hasSizeLessThanOrEqualTo(220).endsWith("…");
    }

    @Test
    void cachesStoreReadsAndSurvivesStoreFailure() {
        ShowcaseStore store = mock(ShowcaseStore.class);
        when(store.recentIdeas(anyInt(), anyInt())).thenReturn(List.of(row("h1", "Story", BODY)));
        ShowcaseService service = new ShowcaseService(store, mapper);
        assertThat(service.showcase(3)).hasSize(1);
        assertThat(service.showcase(1)).hasSize(1);
        verify(store, times(1)).recentIdeas(anyInt(), anyInt());

        when(store.recentIdeas(anyInt(), anyInt())).thenThrow(new RuntimeException("db down"));
        service.clear();
        assertThat(service.showcase(3)).isEmpty();
    }
}

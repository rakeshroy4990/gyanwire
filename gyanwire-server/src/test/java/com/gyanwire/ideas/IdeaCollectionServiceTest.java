package com.gyanwire.ideas;

import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class IdeaCollectionServiceTest {

    private final IdeaCollectionStore store = mock(IdeaCollectionStore.class);
    private final IdeaCollectionService service = new IdeaCollectionService(store);
    private final UUID userId = UUID.randomUUID();

    @Test
    void shelfLineFollowsHowFarTheStoryHasGone() {
        assertThat(CollectionShelf.line(0, 0, 0, 0)).isEqualTo("Story only");
        assertThat(CollectionShelf.line(1, 0, 0, 0)).isEqualTo("1 idea");
        assertThat(CollectionShelf.line(3, 0, 0, 0)).isEqualTo("3 ideas");
        assertThat(CollectionShelf.line(3, 1, 0, 6)).isEqualTo("Plan ready");
        assertThat(CollectionShelf.line(3, 1, 2, 6)).isEqualTo("2 of 6 done");
        assertThat(CollectionShelf.line(3, 1, 6, 6)).isEqualTo("Finished");
        assertThat(CollectionShelf.stage(0, 0)).isEqualTo("kept");
        assertThat(CollectionShelf.stage(2, 0)).isEqualTo("ideas");
        assertThat(CollectionShelf.stage(2, 1)).isEqualTo("plan");
    }

    @Test
    void newsUrlIsRequired() {
        assertThatThrownBy(() -> service.create(userId, "notaurl", "FDA", "", "", "", ""))
                .hasMessageContaining("news url");
        assertThatThrownBy(() -> service.create(null, "https://fda.gov/a", "FDA", "", "", "", ""))
                .hasMessageContaining("Sign in");
    }

    @Test
    void listDecoratesCountsIntoAStage() {
        Map<String, Object> raw = new LinkedHashMap<>();
        raw.put("id", UUID.randomUUID().toString());
        raw.put("title", "Quick short on FDA");
        raw.put("ideaCount", 2);
        raw.put("planCount", 1);
        raw.put("stepsDone", 2);
        raw.put("stepsTotal", 6);
        when(store.list(userId)).thenReturn(java.util.List.of(raw));

        Map<String, Object> data = service.list(userId);

        @SuppressWarnings("unchecked")
        Map<String, Object> row = ((java.util.List<Map<String, Object>>) data.get("collections")).get(0);
        assertThat(row.get("stage")).isEqualTo("plan");
        assertThat(row.get("statusLine")).isEqualTo("2 of 6 done");
    }

    @Test
    void createReturnsTheShelfCard() {
        UUID id = UUID.randomUUID();
        when(store.upsert(
                org.mockito.ArgumentMatchers.eq(userId),
                org.mockito.ArgumentMatchers.eq("https://fda.gov/rule"),
                org.mockito.ArgumentMatchers.anyString(),
                org.mockito.ArgumentMatchers.anyString(),
                org.mockito.ArgumentMatchers.eq("FDA rule"),
                org.mockito.ArgumentMatchers.eq("Health"),
                org.mockito.ArgumentMatchers.eq("regulation"),
                org.mockito.ArgumentMatchers.eq("Labs must file logs."),
                org.mockito.ArgumentMatchers.eq("fda.gov")
        )).thenReturn(new IdeaCollectionStore.Saved(id, true));
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("id", id.toString());
        summary.put("title", "FDA rule");
        summary.put("ideaCount", 0);
        summary.put("planCount", 0);
        summary.put("stepsDone", 0);
        summary.put("stepsTotal", 0);
        when(store.findSummary(userId, id)).thenReturn(summary);

        Map<String, Object> data = service.create(
                userId, "https://fda.gov/rule", "FDA rule", "Health", "regulation", "Labs must file logs.", "fda.gov");

        assertThat(data.get("created")).isEqualTo(true);
        @SuppressWarnings("unchecked")
        Map<String, Object> card = (Map<String, Object>) data.get("collection");
        assertThat(card.get("stage")).isEqualTo("kept");
        assertThat(card.get("statusLine")).isEqualTo("Story only");
        verify(store).upsert(
                org.mockito.ArgumentMatchers.eq(userId),
                org.mockito.ArgumentMatchers.anyString(),
                org.mockito.ArgumentMatchers.anyString(),
                org.mockito.ArgumentMatchers.anyString(),
                org.mockito.ArgumentMatchers.anyString(),
                org.mockito.ArgumentMatchers.anyString(),
                org.mockito.ArgumentMatchers.anyString(),
                org.mockito.ArgumentMatchers.anyString(),
                org.mockito.ArgumentMatchers.anyString());
    }

    @Test
    void missingCollectionIsNotFound() {
        UUID id = UUID.randomUUID();
        when(store.findSummary(userId, id)).thenReturn(null);
        assertThatThrownBy(() -> service.get(userId, id)).hasMessageContaining("not found");
        when(store.delete(userId, id)).thenReturn(false);
        assertThatThrownBy(() -> service.delete(userId, id)).hasMessageContaining("not found");
    }
}

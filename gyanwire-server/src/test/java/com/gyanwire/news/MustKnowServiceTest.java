package com.gyanwire.news;

import com.gyanwire.controller.dto.response.ResearchIndustryResponse;
import com.gyanwire.service.ResearchIndustryService;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class MustKnowServiceTest {

    private final NewsQueryService news = mock(NewsQueryService.class);
    private final ResearchIndustryService industries = mock(ResearchIndustryService.class);
    private final MustKnowService service = new MustKnowService(news, industries, new NewsProperties());

    private static ResearchIndustryResponse cat(String name) {
        return new ResearchIndustryResponse(UUID.randomUUID(), name, name + " news", List.of());
    }

    private static NewsRow row(String industry, String title, String signal, int opportunity, String... coveredBy) {
        return new NewsRow()
                .id(UUID.randomUUID())
                .industry(industry)
                .title(title)
                .domain(title.toLowerCase().replace(' ', '-') + ".example")
                .sourceName(title)
                .signalType(signal)
                .opportunityScore(opportunity)
                .specificity(50)
                .publishedAt(Instant.now().minus(Duration.ofHours(6)))
                .alsoCoveredBy(List.of(coveredBy));
    }

    @SuppressWarnings("unchecked")
    @Test
    void heroIsStrongestStoryAndSectionsFollowTheirBestStory() {
        when(industries.listCatalog()).thenReturn(List.of(cat("AI"), cat("Medical"), cat("GitHub"), cat("Space")));
        Map<String, List<NewsRow>> pools = new LinkedHashMap<>();
        pools.put("AI", new ArrayList<>(List.of(
                row("AI", "AI launch", "launch", 60, "X"),
                row("AI", "AI opinion", "opinion", 10))));
        pools.put("Medical", new ArrayList<>(List.of(
                row("Medical", "Drug approval", "approval", 85, "A", "B", "C", "D"),
                row("Medical", "Clinic pricing", "pricing", 60))));
        pools.put("Space", new ArrayList<>());
        when(news.gatedPools(anyList(), any(), any(), anyInt())).thenReturn(pools);

        Map<String, Object> body = service.mustKnow(3, null, NewsViewer.of(null, "anon"), BrowseOptions.withWindow(7), List.of());

        Map<String, Object> hero = (Map<String, Object>) body.get("hero");
        assertThat(hero.get("title")).isEqualTo("Drug approval");
        assertThat((List<String>) hero.get("badges")).contains(ImpactScorer.BADGE_TRENDING);
        List<Map<String, Object>> sections = (List<Map<String, Object>>) body.get("sections");
        assertThat(sections).extracting(s -> s.get("category")).containsExactly("Medical", "AI", "Space");
        List<Map<String, Object>> medical = (List<Map<String, Object>>) sections.get(0).get("items");
        assertThat(medical).extracting(i -> i.get("title")).containsExactly("Clinic pricing");
        List<Map<String, Object>> ai = (List<Map<String, Object>>) sections.get(1).get("items");
        assertThat(ai).extracting(i -> i.get("title")).containsExactly("AI launch", "AI opinion");
        assertThat((List<?>) sections.get(2).get("items")).isEmpty();

        service.mustKnow(3, null, NewsViewer.of(null, "anon"), BrowseOptions.withWindow(7), List.of());
        verify(news, times(1)).gatedPools(anyList(), any(), any(), anyInt());
    }

    @Test
    void unknownCategoryIsRejected() {
        when(industries.listCatalog()).thenReturn(List.of(cat("AI"), cat("GitHub")));
        assertThatThrownBy(() -> service.pick(List.of("Nope"))).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.pick(List.of("GitHub"))).isInstanceOf(IllegalArgumentException.class);
        assertThat(service.pick(List.of("ai"))).extracting(ResearchIndustryResponse::getName).containsExactly("AI");
        assertThat(service.pick(List.of())).extracting(ResearchIndustryResponse::getName).containsExactly("AI");
    }
}

package com.gyanwire.news;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.actionplan.NewsIdeasService;
import com.gyanwire.actionplan.research.VideoResearchService;
import com.gyanwire.service.ResearchIndustryService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

/**
 * Startup smoke for the news browse and must-know beans. Mocked unit tests cannot
 * catch missing or ambiguous Spring constructors; this context load can.
 */
@SpringJUnitConfig(NewsWiringSpringContextTest.Config.class)
class NewsWiringSpringContextTest {

    @Configuration
    @Import({
            NewsProperties.class,
            NewsQueryService.class,
            MustKnowService.class,
            NewsController.class
    })
    static class Config {
        @Bean
        ObjectMapper objectMapper() {
            return new ObjectMapper();
        }

        @Bean
        NewsStore newsStore() {
            return mock(NewsStore.class);
        }

        @Bean
        NewsFetchCoordinator newsFetchCoordinator() {
            return mock(NewsFetchCoordinator.class);
        }

        @Bean
        NewsSeedLoader newsSeedLoader() {
            return mock(NewsSeedLoader.class);
        }

        @Bean
        NewsRelevanceService newsRelevanceService() {
            return mock(NewsRelevanceService.class);
        }

        @Bean
        NewsClassifier newsClassifier() {
            return mock(NewsClassifier.class);
        }

        @Bean
        ResearchIndustryService researchIndustryService() {
            return mock(ResearchIndustryService.class);
        }

        @Bean
        NewsIdeasService newsIdeasService() {
            return mock(NewsIdeasService.class);
        }

        @Bean
        VideoResearchService videoResearchService() {
            return mock(VideoResearchService.class);
        }
    }

    @Autowired NewsQueryService newsQueryService;
    @Autowired MustKnowService mustKnowService;
    @Autowired NewsController newsController;

    @Test
    void newsStackConstructsInSpring() {
        assertThat(newsQueryService).isNotNull();
        assertThat(mustKnowService).isNotNull();
        assertThat(newsController).isNotNull();
    }
}

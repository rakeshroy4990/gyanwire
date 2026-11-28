package com.gyanwire.plans;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.llm.LlmClient;
import com.gyanwire.persistence.FlowStore;
import com.gyanwire.profile.ProfileService;
import com.gyanwire.research.engine.DiscoverService;
import com.gyanwire.research.engine.HttpFetchClient;
import com.gyanwire.usage.UsageService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import jakarta.persistence.EntityManagerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

/** Startup smoke for the in-depth brief and the weekly plan that reads it. */
@SpringJUnitConfig(StoryBriefWiringSpringContextTest.Config.class)
class StoryBriefWiringSpringContextTest {

    @Configuration
    @Import({
            StoryBriefStore.class,
            StoryBriefService.class,
            StoryBriefController.class,
            LearningPlanService.class
    })
    static class Config {
        @Bean
        ObjectMapper objectMapper() {
            return new ObjectMapper();
        }

        @Bean
        JdbcTemplate jdbcTemplate() {
            return mock(JdbcTemplate.class);
        }

        @Bean
        DiscoverService discoverService() {
            return mock(DiscoverService.class);
        }

        @Bean
        HttpFetchClient httpFetchClient() {
            return mock(HttpFetchClient.class);
        }

        @Bean
        FlowStore flowStore() {
            return mock(FlowStore.class);
        }

        @Bean
        ProfileService profileService() {
            return mock(ProfileService.class);
        }

        @Bean
        UsageService usageService() {
            return mock(UsageService.class);
        }

        @Bean
        LlmClient llmClient() {
            return mock(LlmClient.class);
        }

        @Bean
        EntityManagerFactory entityManagerFactory() {
            return mock(EntityManagerFactory.class);
        }
    }

    @Autowired StoryBriefService briefs;
    @Autowired StoryBriefController controller;
    @Autowired StoryBriefStore store;
    @Autowired LearningPlanService plans;

    @Test
    void storyBriefStackConstructsInSpring() {
        assertThat(briefs).isNotNull();
        assertThat(controller).isNotNull();
        assertThat(store).isNotNull();
        assertThat(plans).isNotNull();
    }
}

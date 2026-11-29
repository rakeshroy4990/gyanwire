package com.gyanwire.ideas;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.actionplan.ActionPlanPipeline;
import com.gyanwire.ideas.pipeline.IdeaPipelineProperties;
import com.gyanwire.ideas.pipeline.IdeaRepoEvidence;
import com.gyanwire.ideas.pipeline.IdeaStageClient;
import com.gyanwire.ideas.pipeline.OpportunityPipeline;
import com.gyanwire.news.github.GitHubSearchClient;
import com.gyanwire.llm.LlmClient;
import com.gyanwire.persistence.FlowStore;
import com.gyanwire.profile.ProfileService;
import com.gyanwire.research.engine.LlmService;
import com.gyanwire.usage.UsageService;
import jakarta.persistence.EntityManagerFactory;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

/** Startup smoke for the idea service and opportunity pipeline after the quota change. */
@SpringJUnitConfig(IdeasWiringSpringContextTest.Config.class)
class IdeasWiringSpringContextTest {

    @Configuration
    @Import({IdeaService.class, OpportunityPipeline.class, IdeaRepoEvidence.class})
    static class Config {
        @Bean
        ObjectMapper objectMapper() {
            return new ObjectMapper();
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
        LlmService llmService() {
            return mock(LlmService.class);
        }

        @Bean
        PatternMatcher patternMatcher() {
            return mock(PatternMatcher.class);
        }

        @Bean
        IdeaPipelineProperties ideaPipelineProperties() {
            return new IdeaPipelineProperties();
        }

        @Bean
        IdeaStageClient ideaStageClient() {
            return mock(IdeaStageClient.class);
        }

        @Bean
        ActionPlanPipeline actionPlanPipeline() {
            return mock(ActionPlanPipeline.class);
        }

        @Bean
        GitHubSearchClient gitHubSearchClient() {
            return mock(GitHubSearchClient.class);
        }

        @Bean
        EntityManagerFactory entityManagerFactory() {
            return mock(EntityManagerFactory.class);
        }
    }

    @Autowired IdeaService ideas;
    @Autowired OpportunityPipeline pipeline;
    @Autowired IdeaRepoEvidence repos;

    @Test
    void ideaStackConstructsInSpring() {
        assertThat(ideas).isNotNull();
        assertThat(pipeline).isNotNull();
        assertThat(repos).isNotNull();
    }
}

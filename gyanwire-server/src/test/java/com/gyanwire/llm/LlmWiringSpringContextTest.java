package com.gyanwire.llm;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.ideas.pipeline.RoutingIdeaStageClient;
import com.gyanwire.persistence.postgres.repository.LlmCallRepository;
import com.gyanwire.usage.UsageService;
import jakarta.persistence.EntityManagerFactory;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Startup smoke + routing fallback checks for OpenAiClient, LlmClient, LlmService, and RoutingIdeaStageClient. */
@SpringJUnitConfig(LlmWiringSpringContextTest.Config.class)
class LlmWiringSpringContextTest {

    @Configuration
    @Import({
            LlmProperties.class,
            OpenAiClient.class,
            LlmClient.class,
            LlmService.class,
            RoutingIdeaStageClient.class
    })
    static class Config {
        @Bean
        ObjectMapper objectMapper() {
            return new ObjectMapper();
        }

        @Bean
        LlmCallRepository llmCallRepository() {
            return mock(LlmCallRepository.class);
        }

        @Bean
        UsageService usageService() {
            return mock(UsageService.class);
        }

        @Bean
        EntityManagerFactory entityManagerFactory() {
            return mock(EntityManagerFactory.class);
        }
    }

    @Autowired OpenAiClient openAiClient;
    @Autowired LlmClient llmClient;
    @Autowired LlmService llmService;
    @Autowired RoutingIdeaStageClient routingClient;

    @Test
    void llmStackConstructsInSpringContext() {
        assertThat(openAiClient).isNotNull();
        assertThat(llmClient).isNotNull();
        assertThat(llmService).isNotNull();
        assertThat(routingClient).isNotNull();
    }

    @Test
    void routingClientFallsBackOnTierErrorButRespectsSpendCapSkip() throws Exception {
        ObjectMapper mapper = new ObjectMapper();
        JsonNode fallbackJson = mapper.readTree("{\"ok\":true}");

        LlmService tiered = mock(LlmService.class);
        when(tiered.routerEnabled()).thenReturn(true);
        when(tiered.shadow()).thenReturn(false);

        LlmClient rollback = mock(LlmClient.class);
        when(rollback.isConfigured()).thenReturn(true);
        when(rollback.complete(any(), any(), any(), any(), any())).thenReturn(fallbackJson);

        RoutingIdeaStageClient client = new RoutingIdeaStageClient(tiered, rollback);

        // 1. Transient/model error -> falls back to rollback model
        when(tiered.call(any())).thenReturn(
                new LlmResult(null, null, 0, 0, 0, "gpt-6.1-sol", 500, false, "HTTP 404", ModelTier.MAIN, null, false));
        JsonNode recovered = client.complete(UUID.randomUUID(), "v1", "idea-build", "sys", "usr", ModelTier.MAIN);
        assertThat(recovered).isEqualTo(fallbackJson);

        // 2. Spend-cap / anonymous skip -> does NOT bypass guard
        LlmClient rollback2 = mock(LlmClient.class);
        when(rollback2.isConfigured()).thenReturn(true);
        RoutingIdeaStageClient guardedClient = new RoutingIdeaStageClient(tiered, rollback2);
        when(tiered.call(any())).thenReturn(LlmResult.skipped("spend cap"));
        JsonNode skipped = guardedClient.complete(UUID.randomUUID(), "v1", "idea-build", "sys", "usr", ModelTier.MAIN);
        assertThat(skipped).isNull();
        verify(rollback2, never()).complete(any(), any(), any(), any(), any());
    }
}

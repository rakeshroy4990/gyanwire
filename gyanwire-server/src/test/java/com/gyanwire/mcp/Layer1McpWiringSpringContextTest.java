package com.gyanwire.mcp;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.ideas.evidence.DemandEvidenceService;
import com.gyanwire.ideas.evidence.ScholarEvidenceService;
import com.gyanwire.research.engine.HttpFetchClient;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

/** Startup smoke + unit checks for Layer 1 commercial-safe MCP client, scholar, demand, and controller stack. */
@SpringJUnitConfig(Layer1McpWiringSpringContextTest.Config.class)
class Layer1McpWiringSpringContextTest {

    @Configuration
    @Import({
            McpStreamableClient.class,
            ScholarEvidenceService.class,
            DemandEvidenceService.class,
            Layer1McpController.class
    })
    static class Config {
        @Bean
        ObjectMapper objectMapper() {
            return new ObjectMapper();
        }

        @Bean
        HttpFetchClient httpFetchClient() {
            return mock(HttpFetchClient.class);
        }
    }

    @Autowired McpStreamableClient mcpClient;
    @Autowired ScholarEvidenceService scholar;
    @Autowired DemandEvidenceService demand;
    @Autowired Layer1McpController controller;

    @Test
    void layer1StackConstructsAndReportsCommercialSafeStatus() {
        assertThat(mcpClient).isNotNull();
        assertThat(scholar).isNotNull();
        assertThat(demand).isNotNull();

        var response = controller.status();
        assertThat(response.getStatusCode().value()).isEqualTo(200);
        Map<String, Object> data = response.getBody().getData();
        assertThat(data.get("commercialSafe")).isEqualTo(true);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> servers = (List<Map<String, Object>>) data.get("servers");
        assertThat(servers).hasSizeGreaterThanOrEqualTo(6);
        assertThat(servers).allMatch(s -> Boolean.TRUE.equals(s.get("commercialSafe")));
        assertThat(servers).allMatch(s -> List.of("MIT", "Apache-2.0").contains(String.valueOf(s.get("license"))));
    }

    @Test
    void mcpClientParsesJsonAndSseFramesSafely() {
        JsonNode json = mcpClient.parseJsonOrSse("{\"jsonrpc\":\"2.0\",\"id\":1,\"result\":{\"tools\":[]}}");
        assertThat(json).isNotNull();
        assertThat(json.path("result").path("tools").isArray()).isTrue();

        JsonNode sse = mcpClient.parseJsonOrSse("event: message\ndata: {\"jsonrpc\":\"2.0\",\"id\":2,\"result\":{\"ok\":true}}\n\n");
        assertThat(sse).isNotNull();
        assertThat(sse.path("result").path("ok").asBoolean()).isTrue();
    }
}

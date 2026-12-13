package com.gyanwire.tickertape;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.cache.MemoryWebResponseStore;
import com.gyanwire.cache.WebResponseStore;
import com.gyanwire.news.FeedFetcher;
import com.gyanwire.news.NewsProperties;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

@SpringJUnitConfig(TickertapeWiringSpringContextTest.Config.class)
@TestPropertySource(properties = {
        "app.tickertape.mcp-url=https://mcp.tickertape.in/mcp",
        "app.tickertape.resource=https://mcp.tickertape.in/mcp",
        "app.tickertape.metadata-url=https://auth.api.tickertape.in/.well-known/oauth-authorization-server",
        "app.tickertape.redirect-uri=http://localhost:8080/api/integrations/tickertape/callback",
        "app.tickertape.auth-host=auth.api.tickertape.in",
        "app.tickertape.mcp-host=mcp.tickertape.in",
        "app.ui.origin=http://localhost:5180"
})
class TickertapeWiringSpringContextTest {

    @Configuration
    @Import({
            TickertapeMcpService.class,
            TickertapeMcpController.class,
            JdbcTickertapeConnectionStore.class,
            JdkTickertapeTransport.class,
            HoldingBriefService.class,
            HttpBriefJsonClient.class,
            FeedFetcher.class,
            NewsProperties.class
    })
    static class Config {
        @Bean
        ObjectMapper objectMapper() {
            return new ObjectMapper();
        }

        @Bean
        WebResponseStore webResponseStore() {
            return new MemoryWebResponseStore();
        }

        @Bean
        JdbcTemplate jdbcTemplate() {
            return mock(JdbcTemplate.class);
        }
    }

    @Autowired TickertapeMcpService service;
    @Autowired TickertapeMcpController controller;
    @Autowired TickertapeTransport transport;
    @Autowired HoldingBriefService briefs;

    @Test
    void constructsTheTickertapeBeans() {
        assertThat(service).isNotNull();
        assertThat(controller).isNotNull();
        assertThat(transport).isInstanceOf(JdkTickertapeTransport.class);
        assertThat(briefs).isNotNull();
    }
}

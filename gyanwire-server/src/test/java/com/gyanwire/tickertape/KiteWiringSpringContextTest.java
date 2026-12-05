package com.gyanwire.tickertape;

import com.fasterxml.jackson.databind.ObjectMapper;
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

@SpringJUnitConfig(KiteWiringSpringContextTest.Config.class)
@TestPropertySource(properties = {
        "app.kite.mcp-url=https://mcp.kite.trade/mcp",
        "app.kite.resource=https://mcp.kite.trade/mcp",
        "app.kite.metadata-url=https://mcp.kite.trade/.well-known/oauth-authorization-server",
        "app.kite.redirect-uri=http://localhost:8080/api/integrations/kite/callback",
        "app.kite.auth-host=mcp.kite.trade",
        "app.kite.mcp-host=mcp.kite.trade",
        "app.ui.origin=http://localhost:5180"
})
class KiteWiringSpringContextTest {

    @Configuration
    @Import({
            KiteMcpService.class,
            KiteMcpController.class,
            JdbcTickertapeConnectionStore.class,
            JdkTickertapeTransport.class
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
    }

    @Autowired KiteMcpService service;
    @Autowired KiteMcpController controller;
    @Autowired TickertapeTransport transport;

    @Test
    void constructsTheKiteBeans() {
        assertThat(service).isNotNull();
        assertThat(controller).isNotNull();
        assertThat(transport).isInstanceOf(JdkTickertapeTransport.class);
    }
}

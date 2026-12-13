package com.gyanwire.cache;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

@SpringJUnitConfig(WebResponseStoreWiringSpringContextTest.Config.class)
class WebResponseStoreWiringSpringContextTest {

    @Configuration
    @Import(JdbcWebResponseStore.class)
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

    @Autowired WebResponseStore store;

    @Test
    void constructsTheResponseStore() {
        assertThat(store).isInstanceOf(JdbcWebResponseStore.class);
    }
}

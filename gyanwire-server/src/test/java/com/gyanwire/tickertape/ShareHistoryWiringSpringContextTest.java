package com.gyanwire.tickertape;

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

@SpringJUnitConfig(ShareHistoryWiringSpringContextTest.Config.class)
class ShareHistoryWiringSpringContextTest {

    @Configuration
    @Import({
            ShareHistoryService.class,
            ShareHistoryController.class,
            JdbcShareHistoryStore.class,
            ShareHoldingsReader.class,
            ShareFillsReader.class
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

    @Autowired ShareHistoryService history;
    @Autowired ShareHistoryController controller;
    @Autowired ShareHoldingsReader reader;

    @Test
    void constructsTheShareHistoryBeans() {
        assertThat(history).isNotNull();
        assertThat(controller).isNotNull();
        assertThat(reader).isNotNull();
    }
}

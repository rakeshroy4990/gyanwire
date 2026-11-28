package com.gyanwire.showcase;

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

/** Startup smoke for the landing showcase beans. */
@SpringJUnitConfig(ShowcaseWiringSpringContextTest.Config.class)
class ShowcaseWiringSpringContextTest {

    @Configuration
    @Import({ShowcaseStore.class, ShowcaseService.class, ShowcaseController.class})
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

    @Autowired ShowcaseStore store;
    @Autowired ShowcaseService service;
    @Autowired ShowcaseController controller;

    @Test
    void showcaseStackConstructsInSpring() {
        assertThat(store).isNotNull();
        assertThat(service).isNotNull();
        assertThat(controller).isNotNull();
    }
}

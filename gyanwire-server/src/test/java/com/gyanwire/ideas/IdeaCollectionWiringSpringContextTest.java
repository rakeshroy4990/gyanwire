package com.gyanwire.ideas;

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

/** Startup smoke: the collection shelf constructs with the Spring constructor. */
@SpringJUnitConfig(IdeaCollectionWiringSpringContextTest.Config.class)
class IdeaCollectionWiringSpringContextTest {

    @Configuration
    @Import({IdeaCollectionStore.class, IdeaCollectionService.class, IdeaCollectionController.class})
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

    @Autowired IdeaCollectionStore store;
    @Autowired IdeaCollectionService collections;
    @Autowired IdeaCollectionController controller;

    @Test
    void collectionShelfConstructsInSpring() {
        assertThat(store).isNotNull();
        assertThat(collections).isNotNull();
        assertThat(controller).isNotNull();
    }
}

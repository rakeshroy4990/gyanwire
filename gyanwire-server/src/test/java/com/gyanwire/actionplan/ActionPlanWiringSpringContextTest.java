package com.gyanwire.actionplan;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.actionplan.api.ActionPlanController;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

/** Startup smoke for the plan board endpoints (controller, store, step details). */
@SpringJUnitConfig(ActionPlanWiringSpringContextTest.Config.class)
class ActionPlanWiringSpringContextTest {

    @Configuration
    @Import({KnowledgeCatalog.class, StepDetailService.class, ActionPlanStore.class, ActionPlanController.class})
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
        ActionPlanPipeline actionPlanPipeline() {
            return mock(ActionPlanPipeline.class);
        }
    }

    @Autowired StepDetailService stepDetails;
    @Autowired ActionPlanStore store;
    @Autowired ActionPlanController controller;

    @Test
    void planBoardStackConstructsInSpring() {
        assertThat(stepDetails).isNotNull();
        assertThat(store).isNotNull();
        assertThat(controller).isNotNull();
    }
}

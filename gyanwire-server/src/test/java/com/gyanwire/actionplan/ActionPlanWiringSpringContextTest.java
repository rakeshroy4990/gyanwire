package com.gyanwire.actionplan;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.actionplan.api.ActionPlanController;
import com.gyanwire.ideas.evidence.DemandEvidenceService;
import com.gyanwire.ideas.evidence.ScholarEvidenceService;
import com.gyanwire.persistence.FlowStore;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

/** Startup smoke for the plan board + adaptive business launch + deep dive stack. */
@SpringJUnitConfig(ActionPlanWiringSpringContextTest.Config.class)
class ActionPlanWiringSpringContextTest {

    @Configuration
    @Import({
            KnowledgeCatalog.class,
            ActionPlanStore.class,
            StepDetailService.class,
            BusinessLaunchPlanBuilder.class,
            StepDeepDiveService.class,
            ActionPlanController.class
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

        @Bean
        ActionPlanPipeline actionPlanPipeline() {
            return mock(ActionPlanPipeline.class);
        }

        @Bean
        FlowStore flowStore() {
            return mock(FlowStore.class);
        }

        @Bean
        DemandEvidenceService demandEvidenceService() {
            return mock(DemandEvidenceService.class);
        }

        @Bean
        ScholarEvidenceService scholarEvidenceService() {
            return mock(ScholarEvidenceService.class);
        }
    }

    @Autowired StepDetailService stepDetails;
    @Autowired ActionPlanStore store;
    @Autowired BusinessLaunchPlanBuilder businessBuilder;
    @Autowired StepDeepDiveService stepDeepDive;
    @Autowired ActionPlanController controller;

    @Test
    void planBoardStackConstructsInSpring() {
        assertThat(stepDetails).isNotNull();
        assertThat(store).isNotNull();
        assertThat(businessBuilder).isNotNull();
        assertThat(stepDeepDive).isNotNull();
        assertThat(controller).isNotNull();
    }
}

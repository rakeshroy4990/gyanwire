package com.gyanwire.actionplan;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.actionplan.news.NewsBrief;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class BusinessLaunchPlanBuilderTest {

    @Test
    void buildsZeroDropAdaptivePlanWithGraphCanvasAndOptionalDistribution() {
        BusinessLaunchPlanBuilder builder = new BusinessLaunchPlanBuilder(new ObjectMapper(), null, null);
        NewsBrief brief = new NewsBrief(
                "n1",
                "RBI mandates stricter UPI fraud webhook monitoring for SMEs",
                "https://example.com/rbi-upi",
                "example.com",
                "2026-12-12",
                List.of("RBI", "UPI"),
                List.of(new NewsBrief.Fact("f1", "RBI sets 90-day compliance window for UPI webhook audits.", "span", "high")),
                List.of("SME merchants"),
                12);

        Map<String, Object> idea = Map.of(
                "id", "11111111-1111-1111-1111-111111111111",
                "title", "UPI Compliance Webhook Monitor",
                "angleType", "data_or_tool",
                "oneLiner", "Drop-in compliance alerts for Indian SMEs processing UPI webhooks",
                "customer", Map.of("who", "Indian D2C & SaaS finance teams"),
                "revenueModel", Map.of("type", "subscription", "price", "₹2,999/mo"),
                "validationTest", Map.of("successMetric", "3 paid pilots within 7 days"),
                "projects", List.of(Map.of("repo", "hookdeck/outpost", "name", "Outpost", "stars", 2400)));

        Map<String, Object> plan = builder.build(null, brief, idea, null, 20, true, "linkedin_post");

        assertThat(plan.get("type")).isEqualTo(BusinessLaunchPlanBuilder.TYPE_BUSINESS_LAUNCH);
        assertThat(plan.get("planTrack")).isEqualTo("mvp_tool");
        assertThat(plan.get("label")).isEqualTo("UPI Compliance Webhook Monitor");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> steps = (List<Map<String, Object>>) plan.get("steps");
        assertThat(steps).hasSize(7);
        assertThat(steps.get(1).get("artifactType")).isEqualTo("oss_scaffold");
        assertThat(steps.get(1).get("ossStarter")).isNotNull();
        assertThat(steps.get(6).get("artifactType")).isEqualTo("distribution_asset");
        assertThat(plan.get("visualGraph")).isInstanceOf(Map.class);
        assertThat(plan.get("leanCanvas")).isInstanceOf(Map.class);
        assertThat(plan.get("landingSpec")).isInstanceOf(Map.class);
        assertThat(plan.get("pricingSpec")).isInstanceOf(Map.class);
    }

    @Test
    void stepDeepDiveProducesStructuredDossierWithMermaidAndMatrices() {
        StepDeepDiveService deepDive = new StepDeepDiveService(new ObjectMapper(), null, null, null, null);
        Map<String, Object> plan = Map.of(
                "label", "UPI Compliance Webhook Monitor",
                "planTrack", "mvp_tool",
                "summary", Map.of("buyer", "Indian SME finance teams", "pricePoint", "₹2,999/mo"),
                "steps", List.of(Map.of(
                        "id", "d2",
                        "day", "Day 2",
                        "phase", "build",
                        "title", "Fork & configure OSS core",
                        "input", "Buyer pain notes",
                        "output", "Running webhook monitor",
                        "doneWhen", "Runs on 1 test event")));

        Map<String, Object> dossier = deepDive.generate(null, null, plan, "d2", false);

        assertThat(dossier.get("stepKey")).isEqualTo("d2");
        assertThat((List<?>) dossier.get("competitorMatrix")).isNotEmpty();
        assertThat((List<?>) dossier.get("objectionMatrix")).isNotEmpty();
        assertThat((List<?>) dossier.get("failureModes")).isNotEmpty();
        @SuppressWarnings("unchecked")
        Map<String, Object> tech = (Map<String, Object>) dossier.get("technicalSpec");
        assertThat(String.valueOf(tech.get("mermaidDiagram"))).contains("flowchart LR");
    }
}

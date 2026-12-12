package com.gyanwire.actionplan;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class StepDetailServiceTest {

    @Test
    void buildsOpenSourceAndPaidTabs() {
        StepDetailService service = new StepDetailService(new KnowledgeCatalog(), null);
        Map<String, Object> plan = Map.of(
                "format", "short_vertical",
                "slots", Map.of("publisherUrl", "https://news.example/a"),
                "newsBrief", Map.of(
                        "publisherUrl", "https://news.example/a",
                        "headline", "Example headline"),
                "steps", List.of(Map.of(
                        "id", "s1",
                        "order", 1,
                        "title", "Pick 3 facts",
                        "durationMin", 15,
                        "paidDurationMin", 10,
                        "input", "NewsBrief",
                        "output", "facts.md",
                        "doneWhen", "3 facts",
                        "ifStuck", "Copy three sentences")));
        Map<String, Object> detail = service.build(plan, "s1", "open_source");
        assertEquals("s1", detail.get("stepKey"));
        assertTrue(detail.get("openSource") instanceof Map<?, ?>);
        assertTrue(detail.get("paid") instanceof Map<?, ?>);
        @SuppressWarnings("unchecked")
        Map<String, Object> gain = (Map<String, Object>) detail.get("gain");
        assertEquals("estimate", gain.get("basis"));
        @SuppressWarnings("unchecked")
        List<String> micro = (List<String>) ((Map<?, ?>) detail.get("openSource")).get("microSteps");
        assertFalse(micro.isEmpty());
        assertTrue(micro.stream().anyMatch(line -> line.contains("https://news.example/a")));
        assertTrue(micro.stream().anyMatch(line -> line.toLowerCase().contains("story summary")));
        assertTrue(micro.stream().anyMatch(line -> line.contains("facts.md")));
    }

    @Test
    void buildAllReturnsEveryStepInPlanOrder() {
        StepDetailService service = new StepDetailService(new KnowledgeCatalog(), null);
        Map<String, Object> plan = Map.of(
                "format", "linkedin_post",
                "steps", List.of(
                        Map.of("id", "s1", "order", 1, "title", "Pick 3 facts", "durationMin", 15,
                                "action", "Copy three facts", "microSteps", List.of("Open the story")),
                        Map.of("id", "s2", "order", 2, "title", "Write the post", "durationMin", 30),
                        Map.of("order", 3, "title", "No key")));
        List<Map<String, Object>> all = service.buildAll(plan, "paid");
        assertEquals(2, all.size());
        assertEquals("s1", all.get(0).get("stepKey"));
        assertEquals("s2", all.get(1).get("stepKey"));
        assertEquals("paid", all.get(0).get("path"));
        assertTrue(service.buildAll(Map.of("format", "short_vertical"), "open_source").isEmpty());
    }

    @Test
    void shortVerticalDemoStepTellsYouToSaveDemoPng() {
        StepDetailService service = new StepDetailService(new KnowledgeCatalog(), null);
        Map<String, Object> plan = Map.of(
                "format", "short_vertical",
                "slots", Map.of(
                        "publisherUrl", "https://news.example/a",
                        "whatHappened", "The model answers a coding prompt on screen."),
                "steps", List.of(Map.of(
                        "id", "s1b",
                        "order", 2,
                        "title", "Open the product and capture one screenshot",
                        "durationMin", 15,
                        "input", "facts.md (from s1)",
                        "output", "demo.png",
                        "doneWhen", "One screenshot showing a real result",
                        "ifStuck", "Skip the live demo and keep the short as a news explainer.")));
        Map<String, Object> detail = service.build(plan, "s1b", "open_source");
        assertEquals("Save one real product screenshot as demo.png.", detail.get("goal"));
        @SuppressWarnings("unchecked")
        List<String> micro = (List<String>) ((Map<?, ?>) detail.get("openSource")).get("microSteps");
        assertTrue(micro.stream().anyMatch(line -> line.contains("https://news.example/a")));
        assertTrue(micro.stream().anyMatch(line -> line.contains("The model answers a coding prompt on screen.")));
        assertTrue(micro.stream().anyMatch(line -> line.contains("Save the file as demo.png")));
        assertTrue(micro.stream().noneMatch(line -> line.contains("{{")));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> tools = (List<Map<String, Object>>) ((Map<?, ?>) detail.get("openSource")).get("tools");
        assertTrue(tools.stream().anyMatch(tool -> "obs_studio".equals(tool.get("id"))));
        assertTrue(tools.stream().anyMatch(tool -> "sharex".equals(tool.get("id"))));
        @SuppressWarnings("unchecked")
        List<String> paid = (List<String>) ((Map<?, ?>) detail.get("paid")).get("microSteps");
        assertFalse(paid.isEmpty());
        assertTrue(paid.stream().anyMatch(line -> line.contains("demo.png")));
    }

    @Test
    void youtubeLongOutlineStepUsesResearchSummary() {
        StepDetailService service = new StepDetailService(new KnowledgeCatalog(), null);
        Map<String, Object> plan = Map.of(
                "format", "youtube_long",
                "slots", Map.of(
                        "publisherUrl", "https://news.example/a",
                        "headline", "Example headline",
                        "entity", "Karnataka Medical Council"),
                "videoResearch", Map.of(
                        "whatHappened", "Health Department referred a medical negligence case to the council.",
                        "whyItMatters", "Parents need a clear path when a toddler is harmed in care.",
                        "facts", List.of(
                                Map.of("id", "r1", "text", "Toddler suffered brain damage after treatment."),
                                Map.of("id", "r2", "text", "Case sent to Karnataka Medical Council."),
                                Map.of("id", "r3", "text", "Hospital faces a negligence referral."))),
                "steps", List.of(Map.of(
                        "id", "s1",
                        "order", 1,
                        "title", "Outline the demo chapters",
                        "durationMin", 30,
                        "paidDurationMin", 15,
                        "input", "NewsBrief + video research sources + product",
                        "output", "outline.md",
                        "doneWhen", "5 chapter titles",
                        "ifStuck", "Use: hook / why / demo / tips / CTA.")));
        Map<String, Object> detail = service.build(plan, "s1", "open_source");
        @SuppressWarnings("unchecked")
        List<String> micro = (List<String>) ((Map<?, ?>) detail.get("openSource")).get("microSteps");
        assertFalse(micro.isEmpty());
        assertTrue(micro.stream().anyMatch(line -> line.contains("medical negligence case")));
        assertTrue(micro.stream().anyMatch(line -> line.contains("Parents need a clear path")));
        assertTrue(micro.stream().anyMatch(line -> line.contains("Karnataka Medical Council")));
        assertTrue(micro.stream().anyMatch(line -> line.contains("outline.md")));
        assertTrue(micro.stream().anyMatch(line -> line.toLowerCase().contains("thumbnail")));
        assertTrue(micro.stream().anyMatch(line -> line.contains("Title") && line.contains("#")));
        assertTrue(micro.stream().anyMatch(line -> line.contains("Description WHAT") || line.contains("WHAT:")));
        assertTrue(micro.stream().anyMatch(line -> line.contains("WHAT NOT TO DO") || line.contains("What not to do")));
        assertTrue(micro.stream().noneMatch(line -> line.startsWith("{") && line.contains("=")));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> tools = (List<Map<String, Object>>) ((Map<?, ?>) detail.get("openSource")).get("tools");
        assertFalse(tools.isEmpty());
        assertTrue(tools.stream().anyMatch(t -> "notes_app".equals(t.get("id"))));
        @SuppressWarnings("unchecked")
        List<String> paidMicro = (List<String>) ((Map<?, ?>) detail.get("paid")).get("microSteps");
        assertFalse(paidMicro.isEmpty());
        assertTrue(paidMicro.stream().anyMatch(line -> line.contains("medical negligence case")));
    }

    @Test
    void youtubeLongScriptStepHasMinuteByMinuteSpokenLines() {
        StepDetailService service = new StepDetailService(new KnowledgeCatalog(), null);
        Map<String, Object> plan = Map.of(
                "format", "youtube_long",
                "slots", Map.of(
                        "publisherUrl", "https://news.example/a",
                        "headline", "Example headline",
                        "entity", "Karnataka Medical Council"),
                "videoResearch", Map.of(
                        "whatHappened", "Health Department referred a medical negligence case to the council.",
                        "whyItMatters", "Parents need a clear path when a toddler is harmed in care.",
                        "facts", List.of(
                                Map.of("id", "r1", "text", "Toddler suffered brain damage after treatment."),
                                Map.of("id", "r2", "text", "Case sent to Karnataka Medical Council."),
                                Map.of("id", "r3", "text", "Hospital faces a negligence referral."))),
                "steps", List.of(Map.of(
                        "id", "s2",
                        "order", 2,
                        "title", "Script the spoken parts",
                        "durationMin", 60,
                        "paidDurationMin", 30,
                        "input", "outline.md",
                        "output", "script.md",
                        "doneWhen", "Word count in range",
                        "ifStuck", "Narrate the outline aloud.")));
        Map<String, Object> detail = service.build(plan, "s2", "open_source");
        @SuppressWarnings("unchecked")
        List<String> micro = (List<String>) ((Map<?, ?>) detail.get("openSource")).get("microSteps");
        assertFalse(micro.isEmpty());
        assertTrue(micro.stream().anyMatch(line -> line.contains("[0:00–1:00]")));
        assertTrue(micro.stream().anyMatch(line -> line.toLowerCase().contains("curiosity")
                || line.contains("Stop scrolling")));
        assertTrue(micro.stream().anyMatch(line -> line.contains("medical negligence case")));
        assertTrue(micro.stream().anyMatch(line -> line.contains("script.md")));
        assertTrue(micro.stream().noneMatch(line -> line.contains("{{")));
    }

    @Test
    void shortVerticalCaptionStepLinksWhisperCpp() {
        StepDetailService service = new StepDetailService(new KnowledgeCatalog(), null);
        Map<String, Object> plan = Map.of(
                "format", "short_vertical",
                "steps", List.of(Map.of(
                        "id", "s6",
                        "order", 6,
                        "title", "Assemble and cut",
                        "durationMin", 40,
                        "paidDurationMin", 25)));
        Map<String, Object> detail = service.build(plan, "s6", "open_source");
        @SuppressWarnings("unchecked")
        Map<String, Object> openSource = (Map<String, Object>) detail.get("openSource");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> tools = (List<Map<String, Object>>) openSource.get("tools");
        Map<String, Object> whisper = tools.stream()
                .filter(tool -> "whisper_cpp".equals(tool.get("id")))
                .findFirst()
                .orElseThrow();
        assertEquals("Whisper.cpp", whisper.get("name"));
        assertEquals("open_source", whisper.get("tier"));
        assertEquals("MIT", whisper.get("license"));
        assertEquals(true, whisper.get("openSource"));
        assertTrue(String.valueOf(whisper.get("url")).contains("whisper.cpp"));
    }

    @Test
    void freePathOnShortAssembleUsesResolve() {
        StepDetailService service = new StepDetailService(new KnowledgeCatalog(), null);
        Map<String, Object> plan = Map.of(
                "format", "short_vertical",
                "slots", Map.of(
                        "headline", "Funding watch",
                        "hook", "The round closed",
                        "point_1", "Who is buying"),
                "steps", List.of(Map.of(
                        "id", "s6",
                        "order", 6,
                        "title", "Assemble and cut",
                        "durationMin", 40,
                        "paidDurationMin", 25)));
        Map<String, Object> detail = service.build(plan, "s6", "free_not_os");
        assertEquals("free", detail.get("path"));
        @SuppressWarnings("unchecked")
        List<String> micro = (List<String>) detail.get("activeMicroSteps");
        assertFalse(micro.isEmpty());
        assertTrue(micro.stream().anyMatch(line -> line.contains("DaVinci Resolve")));
        assertTrue(micro.stream().anyMatch(line -> line.contains("captions.srt")));
        assertTrue(micro.stream().noneMatch(line -> line.toLowerCase().contains("capcut")));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> tools = (List<Map<String, Object>>) detail.get("freeNotOpenSource");
        assertEquals(1, tools.size());
        assertEquals("davinci_resolve", tools.get(0).get("id"));
        assertTrue(service.microSteps("short_vertical", "s6", "free").stream()
                .noneMatch(line -> line.toLowerCase().contains("capcut")));
        @SuppressWarnings("unchecked")
        List<String> sampleLines = (List<String>) detail.get("sampleLines");
        assertEquals(List.of("The round closed", "Who is buying"), sampleLines);
        assertEquals("Funding watch", detail.get("sampleTitle"));
    }

    @Test
    void storySummaryRestoresTheSentencesCutOffTheWhatHappenedSlot() {
        String opening = "Early screenings of David Fincher's latest film are raising questions about whether the director used generative AI.";
        String rest = "People have claimed that the movie is chock-full of uncanny, inconsistent visuals that make it feel more like slop than the sort of cinema Fincher usually makes.";
        String full = opening + " " + rest;
        StepDetailService service = new StepDetailService(new KnowledgeCatalog(), null);
        Map<String, Object> plan = Map.of(
                "format", "short_vertical",
                "slots", Map.of(
                        "publisherUrl", "https://news.example/fincher",
                        "whatHappened", firstWords(full, 40)),
                "newsBrief", Map.of(
                        "headline", "Fincher film",
                        "publisherUrl", "https://news.example/fincher",
                        "facts", List.of(
                                Map.of("text", opening),
                                Map.of("text", rest))),
                "steps", List.of(
                        Map.of(
                                "id", "s1",
                                "order", 1,
                                "title", "Pick 3 facts",
                                "durationMin", 15),
                        Map.of(
                                "id", "s1b",
                                "order", 2,
                                "title", "Open the product and capture one screenshot",
                                "durationMin", 15)));
        Map<String, Object> detail = service.build(plan, "s1", "open_source");
        @SuppressWarnings("unchecked")
        List<String> micro = (List<String>) ((Map<?, ?>) detail.get("openSource")).get("microSteps");
        String story = micro.stream()
                .filter(line -> line.toLowerCase().startsWith("story summary"))
                .findFirst()
                .orElse("");
        assertTrue(story.contains("cinema Fincher usually makes."), story);
        assertFalse(story.endsWith("sort of"), story);
        Map<String, Object> demo = service.build(plan, "s1b", "open_source");
        @SuppressWarnings("unchecked")
        List<String> demoLines = (List<String>) ((Map<?, ?>) demo.get("openSource")).get("microSteps");
        String action = demoLines.stream().filter(line -> line.contains("real action")).findFirst().orElse("");
        assertTrue(action.contains("makes. Wait"), action);
        assertFalse(action.contains(".."), action);
    }

    private static String firstWords(String text, int max) {
        String[] parts = text.trim().split("\\s+");
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < Math.min(max, parts.length); i++) {
            if (i > 0) {
                out.append(' ');
            }
            out.append(parts[i]);
        }
        return out.toString();
    }
}

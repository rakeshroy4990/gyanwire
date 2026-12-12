package com.gyanwire.actionplan.compose;

import com.gyanwire.actionplan.KnowledgeCatalog;
import com.gyanwire.actionplan.StepDetailService;
import com.gyanwire.actionplan.format.FormatRegistry;
import com.gyanwire.actionplan.format.FormatSpec;
import com.gyanwire.actionplan.news.NewsBrief;

import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Component
public class StepComposer {

    private final FormatRegistry formats;
    private final KnowledgeCatalog catalog;
    private final StepDetailService stepDetails;

    public StepComposer(FormatRegistry formats, KnowledgeCatalog catalog, StepDetailService stepDetails) {
        this.formats = formats;
        this.catalog = catalog;
        this.stepDetails = stepDetails;
    }

    public Map<String, Object> compose(
            NewsBrief brief,
            Map<String, Object> angle,
            FormatSpec format,
            int budgetMinutes,
            Map<String, String> slots,
            boolean demo
    ) {
        FormatSpec spec = format == null ? formats.select(budgetMinutes, demo) : format;
        List<Map<String, Object>> template = formats.stepTemplate(spec.stepTemplate());
        Map<String, String> filled = slots == null ? fallbackSlots(brief) : new LinkedHashMap<>(slots);
        ensureSlots(filled, brief);

        List<Map<String, Object>> rawSteps = new ArrayList<>();
        for (Map<String, Object> row : template) {
            rawSteps.add(new LinkedHashMap<>(row));
        }
        if (demo) {
            insertDemoStep(rawSteps);
        }

        int targetBudget = budgetMinutes > 0 ? budgetMinutes : spec.defaultBudgetMinutes();
        scale(rawSteps, targetBudget);

        List<Map<String, Object>> steps = new ArrayList<>();
        for (Map<String, Object> row : rawSteps) {
            steps.add(materialize(row, filled, spec.id()));
        }

        String moneyRuleId = spec.moneyRuleId().isBlank() ? "yt_shorts_ypp" : spec.moneyRuleId();
        var money = catalog.moneyRule(moneyRuleId);
        Map<String, Object> moneyBlock = new LinkedHashMap<>();
        moneyBlock.put("ruleId", moneyRuleId);
        moneyBlock.put("claim", money.map(KnowledgeCatalog.MoneyRule::claim)
                .orElse("Shorts can earn ad revenue share only after YouTube Partner Program eligibility. This is not instant income."));
        moneyBlock.put("verifiedOn", money.map(KnowledgeCatalog.MoneyRule::lastVerified).orElse(""));

        String entity = brief.entities() != null && !brief.entities().isEmpty()
                ? brief.entities().get(0)
                : firstEntity(brief.headline());
        String label = "Quick short on " + entity;

        String script = String.join(" ",
                filled.getOrDefault("hook", ""),
                filled.getOrDefault("point_1", ""),
                filled.getOrDefault("point_2", ""),
                filled.getOrDefault("point_3", ""),
                filled.getOrDefault("cta", "")).trim();

        Map<String, Object> plan = new LinkedHashMap<>();
        plan.put("planId", UUID.randomUUID().toString());
        plan.put("newsId", brief.newsId());
        plan.put("kind", "action_plan");
        plan.put("type", "social_media");
        plan.put("format", spec.id());
        plan.put("label", label);
        plan.put("angle", angle == null ? Map.of() : angle);
        plan.put("budgetMinutes", targetBudget);
        plan.put("deadline", targetBudget <= 240 ? "today" : "day2");
        plan.put("platforms", spec.platforms());
        plan.put("steps", steps);
        int osTotal = steps.stream().mapToInt(s -> intVal(s.get("durationMin"), 0)).sum();
        int paidTotal = steps.stream().mapToInt(s -> intVal(s.get("paidDurationMin"), intVal(s.get("durationMin"), 0))).sum();
        double planGain = osTotal <= 0 ? 0 : Math.round(((osTotal - paidTotal) * 1000.0 / osTotal)) / 10.0;
        plan.put("pathTotals", Map.of(
                "openSourceMinutes", osTotal,
                "paidMinutes", paidTotal,
                "gainPct", planGain,
                "basis", "estimate"));
        plan.put("money", moneyBlock);
        plan.put("slots", filled);
        plan.put("script", script);
        plan.put("hook", filled.getOrDefault("hook", ""));
        plan.put("factIds", brief.facts() == null ? List.of()
                : brief.facts().stream().map(NewsBrief.Fact::id).toList());
        plan.put("lint", Map.of("passed", false, "errors", List.of()));
        return plan;
    }

    /** Safe template with plain placeholders when lint retries are exhausted. */
    public Map<String, Object> safeTemplate(NewsBrief brief, FormatSpec format, int budgetMinutes) {
        Map<String, String> slots = fallbackSlots(brief);
        Map<String, Object> angle = Map.of(
                "id", "a1",
                "oneLine", "Explain the news for people who will care today",
                "forWhom", brief.whoItAffects() == null || brief.whoItAffects().isEmpty()
                        ? "viewers"
                        : brief.whoItAffects().get(0),
                "whyNow", "The story is fresh",
                "test", "100 views in 48 h");
        Map<String, Object> plan = compose(brief, angle, format, budgetMinutes, slots, false);
        plan.put("lint", Map.of("passed", false, "errors", List.of("safe_template")));
        return plan;
    }

    private Map<String, Object> materialize(Map<String, Object> row, Map<String, String> slots, String formatId) {
        Map<String, Object> step = new LinkedHashMap<>();
        String stepId = str(row.get("id"));
        step.put("id", stepId);
        step.put("order", intVal(row.get("order"), 0));
        step.put("title", str(row.get("title")));
        step.put("startMin", intVal(row.get("startMin"), 0));
        int osMin = intVal(row.get("durationMin"), 0);
        int paidMin = intVal(row.get("paidDurationMin"), osMin);
        step.put("durationMin", osMin);
        step.put("paidDurationMin", paidMin);
        step.put("action", fill(str(row.get("action")), slots));
        step.put("input", str(row.get("input")));
        step.put("output", str(row.get("output")));
        step.put("doneWhen", str(row.get("doneWhen")));
        step.put("tool", toolRef(str(row.get("toolId"))));
        String paidTool = str(row.get("paidToolId"));
        if (!paidTool.isBlank()) {
            step.put("paidTool", toolRef(paidTool));
        }
        String alt = str(row.get("altToolId"));
        if (!alt.isBlank()) {
            step.put("altTool", toolRef(alt));
        }
        String caption = str(row.get("captionToolId"));
        if (!caption.isBlank()) {
            step.put("captionTool", toolRef(caption));
        }
        step.put("ifStuck", str(row.get("ifStuck")));
        step.put("platforms", row.get("platforms") instanceof List<?> list ? list : List.of("all"));
        double gain = osMin <= 0 ? 0 : Math.round(((osMin - paidMin) * 1000.0 / osMin)) / 10.0;
        step.put("gain", Map.of("pct", gain, "basis", "estimate", "label", "estimate"));
        step.put("microSteps", fillAll(stepDetails.microSteps(formatId, stepId, "open_source"), slots));
        step.put("paidMicroSteps", fillAll(stepDetails.microSteps(formatId, stepId, "paid"), slots));
        return step;
    }

    private Map<String, Object> toolRef(String id) {
        Map<String, Object> out = new LinkedHashMap<>();
        var tool = catalog.tool(id);
        if (tool.isPresent()) {
            out.putAll(tool.get().toMap());
        } else {
            out.put("id", id);
            out.put("name", id);
            out.put("tier", "free");
            out.put("url", "");
            out.put("openSource", false);
        }
        return out;
    }

    private void scale(List<Map<String, Object>> steps, int budgetMinutes) {
        int base = 0;
        for (Map<String, Object> step : steps) {
            base += intVal(step.get("durationMin"), 0);
        }
        if (base == budgetMinutes || base == 0) {
            recomputeStarts(steps);
            return;
        }
        // Scale only steps marked scalable (4–6 and 9)
        int fixed = 0;
        int scalable = 0;
        for (Map<String, Object> step : steps) {
            int d = intVal(step.get("durationMin"), 0);
            if (Boolean.TRUE.equals(step.get("scalable"))) {
                scalable += d;
            } else {
                fixed += d;
            }
        }
        int remaining = Math.max(budgetMinutes - fixed, scalable);
        double factor = scalable == 0 ? 1.0 : (double) remaining / scalable;
        for (Map<String, Object> step : steps) {
            if (Boolean.TRUE.equals(step.get("scalable"))) {
                int d = intVal(step.get("durationMin"), 0);
                step.put("durationMin", Math.max(5, (int) Math.round(d * factor)));
            }
        }
        // Fix rounding so sum == budget
        int sum = steps.stream().mapToInt(s -> intVal(s.get("durationMin"), 0)).sum();
        int delta = budgetMinutes - sum;
        if (delta != 0) {
            for (int i = steps.size() - 1; i >= 0; i--) {
                if (Boolean.TRUE.equals(steps.get(i).get("scalable"))) {
                    steps.get(i).put("durationMin", intVal(steps.get(i).get("durationMin"), 0) + delta);
                    break;
                }
            }
        }
        recomputeStarts(steps);
    }

    private static void recomputeStarts(List<Map<String, Object>> steps) {
        int start = 0;
        for (Map<String, Object> step : steps) {
            step.put("startMin", start);
            start += intVal(step.get("durationMin"), 0);
        }
    }

    private void insertDemoStep(List<Map<String, Object>> steps) {
        if (steps.isEmpty()) {
            return;
        }
        Map<String, Object> demo = new LinkedHashMap<>();
        demo.put("id", "s1b");
        demo.put("order", 2);
        demo.put("title", "Open the product and capture one screenshot");
        demo.put("startMin", 15);
        demo.put("durationMin", 15);
        demo.put("action", "Open {{publisherUrl}}, do one action that shows a result for {{whatHappened}}, and save the window as demo.png next to facts.md.");
        demo.put("paidDurationMin", 10);
        demo.put("paidToolId", "descript");
        demo.put("input", "facts.md (from s1)");
        demo.put("output", "demo.png");
        demo.put("doneWhen", "One screenshot showing a real result");
        demo.put("toolId", "obs_studio");
        demo.put("altToolId", "sharex");
        demo.put("ifStuck", "Skip the live demo and keep the short as a news explainer.");
        demo.put("platforms", List.of("all"));
        demo.put("scalable", false);
        steps.add(1, demo);
        for (int i = 0; i < steps.size(); i++) {
            steps.get(i).put("order", i + 1);
        }
    }

    public static Map<String, String> fallbackSlots(NewsBrief brief) {
        Map<String, String> slots = new LinkedHashMap<>();
        ensureSlots(slots, brief);
        return slots;
    }

    public static void ensureSlots(Map<String, String> slots, NewsBrief brief) {
        List<NewsBrief.Fact> facts = brief.facts() == null ? List.of() : brief.facts();
        String entity = brief.entities() != null && !brief.entities().isEmpty()
                ? brief.entities().get(0)
                : firstEntity(brief.headline());
        String f1 = facts.size() > 0 ? facts.get(0).text() : brief.headline();
        String f2 = facts.size() > 1 ? facts.get(1).text() : "Who it affects is in the article.";
        String f3 = facts.size() > 2 ? facts.get(2).text() : "Here is why it matters today.";
        String story = (f1 + " " + f2).replaceAll("\\s+", " ").trim();
        if (story.isBlank()) {
            story = brief.headline() == null ? "" : brief.headline();
        }
        slots.putIfAbsent("publisherUrl", brief.publisherUrl() == null ? "" : brief.publisherUrl());
        slots.putIfAbsent("headline", brief.headline() == null ? "" : brief.headline());
        slots.putIfAbsent("publisher", brief.publisher() == null ? "" : brief.publisher());
        slots.putIfAbsent("entity", entity);
        slots.putIfAbsent("whatHappened", story);
        slots.putIfAbsent("whyItMatters", trimWords(f3, 30));
        slots.putIfAbsent("fact_1", trimWords(f1, 24));
        slots.putIfAbsent("fact_2", trimWords(f2, 24));
        slots.putIfAbsent("fact_3", trimWords(f3, 24));
        slots.putIfAbsent("hook", entity + ": " + trimWords(f1, 12));
        slots.putIfAbsent("point_1", trimWords(f1, 20));
        slots.putIfAbsent("point_2", trimWords(f2, 20));
        slots.putIfAbsent("point_3", trimWords(f3, 20));
        slots.putIfAbsent("cta", "Follow for the next product brief. Link in comments.");
        slots.putIfAbsent("caption_youtube", slots.get("hook") + " #Shorts");
        slots.putIfAbsent("caption_instagram", slots.get("hook"));
        slots.putIfAbsent("caption_linkedin", slots.get("hook"));
        slots.putIfAbsent("title", trimWords(entity + " — " + f1, 12));
        // Keep combined script inside a short-vertical word band (~90–130).
        fitScriptWords(slots, 90, 130);
        ensureYoutubePackageSlots(slots);
    }

    /**
     * Fills YouTube long-form package slots (title, thumb, description sections, spoken minutes)
     * from grounded story lines so micro-steps show exact copy, not homework for the user.
     */
    public static void ensureYoutubePackageSlots(Map<String, String> slots) {
        if (slots == null) {
            return;
        }
        String entity = slots.getOrDefault("entity", "this news");
        String what = firstNonBlank(slots.get("whatHappened"), slots.get("headline"), slots.get("fact_1"));
        String why = firstNonBlank(slots.get("whyItMatters"), slots.get("fact_3"), "Here is why it matters today.");
        String f1 = firstNonBlank(slots.get("fact_1"), what);
        String f2 = firstNonBlank(slots.get("fact_2"), "Who it affects is in the article.");
        String f3 = firstNonBlank(slots.get("fact_3"), why);
        String studies = firstNonBlank(slots.get("studies"), slots.get("context"), f2);
        String myth = firstNonBlank(
                slots.get("myth"),
                slots.get("unconfirmed_1"),
                "Do not treat early reports or social reactions as a final ruling.");
        String avoid = firstNonBlank(
                slots.get("whatNotToDo"),
                "Do not invent numbers, blame parties the article does not name, or skip the source link.");
        String publisherUrl = slots.getOrDefault("publisherUrl", "");
        String tag = hashtagFor(entity);

        if (isBlank(slots.get("ytTitle"))) {
            slots.put("ytTitle", clampChars(
                    "Why " + entity + " just changed — " + trimWords(f1, 8) + " " + tag, 100));
        } else {
            slots.put("ytTitle", clampChars(slots.get("ytTitle"), 100));
        }
        slots.putIfAbsent("thumbText", clampChars("Wait — " + trimWords(entity + " " + f1, 6) + "?", 48));
        slots.putIfAbsent(
                "thumbMood",
                "1280×720, high contrast: face or product UI on the left; bold question on the right; "
                        + "eager + curious tone; no tiny text. On-image line matches thumbText.");
        slots.putIfAbsent("studies", studies);
        slots.putIfAbsent("myth", myth);
        slots.putIfAbsent("whatNotToDo", avoid);
        slots.putIfAbsent("ytHashtags", tag + " #NewsExplained #WhatWhy");

        String description = String.join("\n\n",
                "WHAT: " + what,
                "WHY: " + why,
                "STUDIES / CONTEXT: " + studies,
                "MYTH / UNCONFIRMED: " + myth,
                "WHAT NOT TO DO: " + avoid,
                publisherUrl.isBlank() ? "" : ("Source: " + publisherUrl),
                slots.getOrDefault("ytHashtags", tag)).trim();
        if (isBlank(slots.get("ytDescription"))) {
            slots.put("ytDescription", clampChars(description, 5000));
        } else {
            slots.put("ytDescription", clampChars(slots.get("ytDescription"), 5000));
        }

        String hook = firstNonBlank(slots.get("hook"), entity + ": " + trimWords(f1, 10));
        slots.putIfAbsent("hook", hook);
        slots.putIfAbsent(
                "speak_0_1",
                "Stop scrolling — most takes on " + entity + " skip the part that actually matters. "
                        + "Here is the question: " + slots.get("thumbText") + " "
                        + "In the next minute I will show what happened, why you should care, and what not to do. "
                        + "Hook line: " + hook);
        slots.putIfAbsent(
                "speak_1_2",
                "What happened: " + what + " Fact one: " + f1 + " Fact two: " + f2 + ".");
        slots.putIfAbsent(
                "speak_2_3",
                "Why it matters right now: " + why + " If you follow " + entity + ", this changes your next move.");
        slots.putIfAbsent(
                "speak_3_4",
                "Stay with this detail: " + f3 + " Compare that with: " + f1
                        + " — that gap is where confusion starts.");
        slots.putIfAbsent(
                "speak_4_5",
                "Context and prior reporting: " + studies
                        + " I am not inventing a study — this is the grounded background for the story.");
        slots.putIfAbsent(
                "speak_5_6",
                "Myth check: " + myth + " What not to do: " + avoid);
        slots.putIfAbsent(
                "speak_6_7",
                "Live demo beat: open the product and show one real result tied to: " + what
                        + " Narrate what is on screen; do not fake a UI.");
        slots.putIfAbsent(
                "speak_7_8",
                "Three takeaways: (1) " + trimWords(f1, 12) + " (2) " + trimWords(why, 12)
                        + " (3) " + trimWords(avoid, 12) + ".");
        slots.putIfAbsent(
                "speak_8_10",
                "Recap: " + trimWords(what, 20) + " Why it mattered: " + trimWords(why, 12)
                        + " Next step for you: follow for the next brief"
                        + (publisherUrl.isBlank() ? "." : (", and read the source: " + publisherUrl + ".")));
    }

    /** Prefer grounded video-research summary lines when the pack is ready. */
    public static void applyVideoResearch(Map<String, String> slots, Map<String, Object> videoResearch) {
        if (slots == null || videoResearch == null || videoResearch.isEmpty()) {
            return;
        }
        String what = str(videoResearch.get("whatHappened"));
        String why = trimWords(str(videoResearch.get("whyItMatters")), 36);
        if (!what.isBlank()) {
            slots.put("whatHappened", what);
        }
        if (!why.isBlank()) {
            slots.put("whyItMatters", why);
        }
        String context = str(videoResearch.get("context"));
        if (!context.isBlank()) {
            slots.put("context", trimWords(context, 40));
            slots.put("studies", trimWords(context, 40));
        }
        Object unconfirmed = videoResearch.get("unconfirmed");
        if (unconfirmed instanceof List<?> list && !list.isEmpty() && list.get(0) != null) {
            String myth = String.valueOf(list.get(0)).trim();
            if (!myth.isBlank()) {
                slots.put("unconfirmed_1", myth);
                slots.put("myth", "Unconfirmed / treat carefully: " + myth);
            }
        }
        Object packFacts = videoResearch.get("facts");
        if (packFacts instanceof List<?> list) {
            int i = 1;
            for (Object item : list) {
                if (i > 3) {
                    break;
                }
                if (item instanceof Map<?, ?> map) {
                    String text = trimWords(str(map.get("text")), 24);
                    if (!text.isBlank()) {
                        slots.put("fact_" + i, text);
                        i++;
                    }
                }
            }
        }
        ensureYoutubePackageSlots(slots);
    }

    static void fitScriptWords(Map<String, String> slots, int min, int max) {
        String script = String.join(" ",
                slots.getOrDefault("hook", ""),
                slots.getOrDefault("point_1", ""),
                slots.getOrDefault("point_2", ""),
                slots.getOrDefault("point_3", ""),
                slots.getOrDefault("cta", "")).trim();
        int words = script.isEmpty() ? 0 : script.split("\\s+").length;
        if (words < min) {
            String entity = slots.getOrDefault("entity", "this shift").trim();
            if (entity.isBlank()) {
                entity = "this shift";
            }
            slots.put("point_3", slots.getOrDefault("point_3", "")
                    + " This update matters for teams watching " + entity
                    + " this week who need the practical facts before the window closes.");
            fitScriptWords(slots, min, max);
            return;
        }
        if (words > max) {
            slots.put("point_3", trimWords(slots.getOrDefault("point_3", ""), 12));
            slots.put("point_2", trimWords(slots.getOrDefault("point_2", ""), 14));
            slots.put("point_1", trimWords(slots.getOrDefault("point_1", ""), 14));
            String again = String.join(" ",
                    slots.getOrDefault("hook", ""),
                    slots.getOrDefault("point_1", ""),
                    slots.getOrDefault("point_2", ""),
                    slots.getOrDefault("point_3", ""),
                    slots.getOrDefault("cta", "")).trim();
            int againWords = again.isEmpty() ? 0 : again.split("\\s+").length;
            if (againWords > max) {
                slots.put("hook", trimWords(slots.getOrDefault("hook", ""), 16));
            }
        }
    }

    private static List<String> fillAll(List<String> lines, Map<String, String> slots) {
        if (lines == null || lines.isEmpty()) {
            return List.of();
        }
        List<String> out = new ArrayList<>(lines.size());
        for (String line : lines) {
            out.add(fill(line, slots));
        }
        return out;
    }

    private static String fill(String text, Map<String, String> slots) {
        String out = text;
        for (Map.Entry<String, String> e : slots.entrySet()) {
            out = out.replace("{{" + e.getKey() + "}}", e.getValue() == null ? "" : e.getValue());
        }
        return out.replaceAll("(?<!\\.)\\.{2}(?!\\.)", ".");
    }

    private static String firstEntity(String headline) {
        if (headline == null || headline.isBlank()) {
            return "this news";
        }
        String[] parts = headline.trim().split("\\s+");
        return parts[0].replaceAll("[^A-Za-z0-9.].*", "");
    }

    private static String trimWords(String text, int max) {
        if (text == null || text.isBlank()) {
            return "";
        }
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

    private static String str(Object value) {
        return value == null ? "" : String.valueOf(value).trim();
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }

    private static String firstNonBlank(String... values) {
        if (values == null) {
            return "";
        }
        for (String value : values) {
            if (!isBlank(value)) {
                return value.trim();
            }
        }
        return "";
    }

    private static String clampChars(String text, int max) {
        if (text == null) {
            return "";
        }
        String trimmed = text.trim().replaceAll("\\s+", " ");
        if (trimmed.length() <= max) {
            return trimmed;
        }
        return trimmed.substring(0, Math.max(0, max - 1)).trim() + "…";
    }

    private static String hashtagFor(String entity) {
        if (entity == null || entity.isBlank()) {
            return "#News";
        }
        String cleaned = entity.replaceAll("[^A-Za-z0-9]+", "");
        if (cleaned.isBlank()) {
            return "#News";
        }
        return "#" + cleaned;
    }

    private static int intVal(Object value, int fallback) {
        if (value instanceof Number n) {
            return n.intValue();
        }
        try {
            return Integer.parseInt(String.valueOf(value));
        } catch (Exception ex) {
            return fallback;
        }
    }
}

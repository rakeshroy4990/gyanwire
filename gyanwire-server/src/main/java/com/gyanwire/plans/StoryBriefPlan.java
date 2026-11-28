package com.gyanwire.plans;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Folds a saved brief into week titles and the outline. Amounts stay on the calculator. */
public final class StoryBriefPlan {

    private StoryBriefPlan() {
    }

    public static List<SkillBudgetPlanner.WeekStep> retitle(
            List<SkillBudgetPlanner.WeekStep> weeks,
            List<StoryBriefLines.Line> lines
    ) {
        if (weeks == null || weeks.isEmpty()) {
            return List.of();
        }
        if (lines == null || lines.isEmpty()) {
            return List.copyOf(weeks);
        }
        Map<String, StoryBriefLines.Line> byField = index(lines);
        List<SkillBudgetPlanner.WeekStep> out = new ArrayList<>();
        for (SkillBudgetPlanner.WeekStep week : weeks) {
            String sentence = sentenceFor(week.phase(), byField);
            String goal = sentence == null ? week.goal() : goalWith(week.phase(), sentence);
            out.add(copy(week, goal));
        }
        return out;
    }

    public static Map<String, Object> fillOutline(Map<String, Object> template, List<StoryBriefLines.Line> lines) {
        Map<String, Object> out = new LinkedHashMap<>();
        if (template != null) {
            out.putAll(template);
        }
        if (lines == null || lines.isEmpty()) {
            return out;
        }
        Map<String, StoryBriefLines.Line> byField = index(lines);
        putSentence(out, "problem", byField.get("whatHappened"));
        StoryBriefLines.Line customer = byField.get("whoPays") != null ? byField.get("whoPays") : byField.get("who");
        putSentence(out, "customer", customer);
        putSentence(out, "channels", byField.get("existing"));
        StoryBriefLines.Line numbers = byField.get("numbers");
        if (numbers != null) {
            out.put("pricing", "Estimate. " + numbers.sentence() + " Source: " + numbers.url());
        }
        putSentence(out, "risks", byField.get("constraint"));
        return out;
    }

    public static String sourceBlock(List<StoryBriefLines.Line> lines) {
        if (lines == null || lines.isEmpty()) {
            return "";
        }
        StringBuilder block = new StringBuilder();
        for (StoryBriefLines.Line line : lines) {
            if (block.length() > 0) {
                block.append('\n');
            }
            block.append("- ").append(line.field()).append(": ").append(line.sentence())
                    .append(" (").append(line.url()).append(')');
        }
        return block.toString();
    }

    private static void putSentence(Map<String, Object> out, String key, StoryBriefLines.Line line) {
        if (line == null) {
            return;
        }
        out.put(key, line.sentence() + " Source: " + line.url());
    }

    private static Map<String, StoryBriefLines.Line> index(List<StoryBriefLines.Line> lines) {
        Map<String, StoryBriefLines.Line> byField = new LinkedHashMap<>();
        for (StoryBriefLines.Line line : lines) {
            if (line != null && line.field() != null && !byField.containsKey(line.field())) {
                byField.put(line.field(), line);
            }
        }
        return byField;
    }

    private static String sentenceFor(String phase, Map<String, StoryBriefLines.Line> byField) {
        String field = switch (phase == null ? "" : phase) {
            case "learn" -> first(byField, "whoPays", "who", "whatHappened");
            case "prove" -> first(byField, "constraint", "existing", "whatHappened");
            case "decide" -> first(byField, "whoPays", "constraint", "whatHappened");
            default -> first(byField, "whatHappened", "existing", "numbers");
        };
        if (field == null) {
            return null;
        }
        return byField.get(field).sentence();
    }

    private static String first(Map<String, StoryBriefLines.Line> byField, String... fields) {
        for (String field : fields) {
            if (byField.containsKey(field)) {
                return field;
            }
        }
        return null;
    }

    private static String goalWith(String phase, String sentence) {
        String clip = sentence.length() > 160 ? sentence.substring(0, 159).trim() + "…" : sentence;
        return switch (phase == null ? "" : phase) {
            case "learn" -> "Write the offer using this: " + clip;
            case "prove" -> "Show the offer against this: " + clip;
            case "decide" -> "Decide if someone would pay, given: " + clip;
            default -> "Ship from this: " + clip;
        };
    }

    private static SkillBudgetPlanner.WeekStep copy(SkillBudgetPlanner.WeekStep week, String goal) {
        return new SkillBudgetPlanner.WeekStep(
                week.weekNo(),
                goal,
                week.tasks(),
                week.metric(),
                week.toolId(),
                week.toolName(),
                week.costInr(),
                week.billing(),
                week.cancelBy(),
                week.phase(),
                week.taskType(),
                week.sittings(),
                week.baseHours(),
                week.toolUrl(),
                week.toolBlurb());
    }
}

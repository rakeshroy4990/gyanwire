package com.gyanwire.ideas.pipeline;

import com.gyanwire.ideas.evidence.DemandEvidenceService.DemandPulse;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import static com.gyanwire.ideas.pipeline.IdeaModels.BusinessIdea;
import static com.gyanwire.ideas.pipeline.IdeaModels.DimensionScore;
import static com.gyanwire.ideas.pipeline.IdeaModels.IdeaScore;
import static com.gyanwire.ideas.pipeline.IdeaModels.NewsSignals;
import static com.gyanwire.ideas.pipeline.IdeaModels.ScoredIdea;

/**
 * Deterministic 1–5 scores. Uses live HN/Reddit/npm DemandPulse when available,
 * otherwise falls back transparently to an estimated relevance score.
 */
public final class IdeaScoreCalculator {

    private final IdeaScoreWeights weights;

    public IdeaScoreCalculator(IdeaScoreWeights weights) {
        this.weights = weights;
    }

    public List<ScoredIdea> score(List<BusinessIdea> ideas, NewsSignals signals, Map<String, Object> profile) {
        return score(ideas, signals, profile, null);
    }

    public List<ScoredIdea> score(
            List<BusinessIdea> ideas,
            NewsSignals signals,
            Map<String, Object> profile,
            DemandPulse demandPulse
    ) {
        List<ScoredIdea> scored = new ArrayList<>();
        if (ideas == null) {
            return scored;
        }
        for (BusinessIdea idea : ideas) {
            scored.add(new ScoredIdea(idea, scoreOne(idea, signals, profile, demandPulse)));
        }
        scored.sort((a, b) -> Double.compare(b.score().weighted(), a.score().weighted()));
        return scored;
    }

    public IdeaScore scoreOne(BusinessIdea idea, NewsSignals signals, Map<String, Object> profile) {
        return scoreOne(idea, signals, profile, null);
    }

    public IdeaScore scoreOne(
            BusinessIdea idea,
            NewsSignals signals,
            Map<String, Object> profile,
            DemandPulse demandPulse
    ) {
        String urgency = signals != null && signals.timeWindow() != null ? signals.timeWindow().urgency() : "evergreen";
        String relevance = signals == null ? "low" : signals.indiaRelevance();
        Map<String, Integer> values = new LinkedHashMap<>();
        List<DimensionScore> dimensions = new ArrayList<>();

        boolean liveDemand = demandPulse != null && demandPulse.hasLiveSignals();
        int demand;
        String demandReason;
        boolean demandAssumed;
        if (liveDemand) {
            demand = demandPulse.demandScore();
            if (idea.dependsOnUnconfirmed()) {
                demand = Math.max(1, demand - 1);
            }
            demandReason = demandPulse.summaryReason()
                    + (idea.dependsOnUnconfirmed() ? " Discounted because specs are unconfirmed." : "");
            demandAssumed = false;
        } else {
            demand = switch (relevance == null ? "" : relevance) {
                case "high" -> 4;
                case "medium" -> 3;
                default -> 2;
            };
            if (idea.dependsOnUnconfirmed()) {
                demand = Math.max(1, demand - 1);
            }
            demandReason = "Estimated from India market relevance"
                    + (idea.dependsOnUnconfirmed() ? " and discounted because specs are unconfirmed." : ".");
            demandAssumed = true;
        }
        values.put("demandEvidence", demand);
        dimensions.add(new DimensionScore("demandEvidence", demand, demandReason, demandAssumed));

        int urgencyScore = switch (urgency == null ? "" : urgency) {
            case "hours" -> 5;
            case "days" -> 4;
            case "weeks" -> 3;
            default -> 2;
        };
        values.put("urgency", urgencyScore);
        dimensions.add(new DimensionScore(
                "urgency",
                urgencyScore,
                "Window is " + (urgency == null ? "unknown" : urgency) + ".",
                false));

        int effort = switch (idea.buildEffort() == null ? "" : idea.buildEffort()) {
            case "hours" -> 5;
            case "days" -> 4;
            case "weeks" -> 2;
            default -> 3;
        };
        values.put("buildEffort", effort);
        dimensions.add(new DimensionScore(
                "buildEffort",
                effort,
                "Build effort is " + idea.buildEffort() + ", so easier starts score higher.",
                false));

        int competition = switch (idea.angleType() == null ? "" : idea.angleType()) {
            case "buying_guide_or_alert" -> 2;
            case "comparison_content", "education_or_training" -> 3;
            case "data_or_tool", "b2b_service" -> 4;
            default -> 3;
        };
        values.put("competition", competition);
        dimensions.add(new DimensionScore(
                "competition",
                competition,
                competition >= 4
                        ? "This angle is less crowded than public social or alert pages."
                        : competition <= 2
                        ? "Alert pages already compete for the same search."
                        : "Social and education angles compete, but a news-specific hook still wins.",
                true));

        String revenueType = idea.revenueModel() == null ? "" : idea.revenueModel().type();
        int revenue = switch (revenueType) {
            case "ads" -> 2;
            case "subscription", "service" -> 4;
            default -> 3;
        };
        String price = idea.revenueModel() == null || idea.revenueModel().price() == null ? "" : idea.revenueModel().price();
        if (price.chars().anyMatch(Character::isDigit)) {
            revenue = Math.min(5, revenue + 1);
        }
        values.put("revenuePotential", revenue);
        dimensions.add(new DimensionScore(
                "revenuePotential",
                revenue,
                "Model is " + revenueType + (price.isBlank() ? " with no numeric price." : " at " + price + "."),
                false));

        int fit = founderFit(idea, profile);
        values.put("founderFit", fit);
        dimensions.add(new DimensionScore(
                "founderFit",
                fit,
                fitReason(idea, profile, fit),
                profile == null || !(profile.get("skills") instanceof List<?> skills) || skills.isEmpty()));

        double weighted = weights.weighted(values);
        int stored = (int) Math.round(weighted / 5.0 * 100.0);
        return new IdeaScore(List.copyOf(dimensions), Math.round(weighted * 10.0) / 10.0, stored);
    }

    private static int founderFit(BusinessIdea idea, Map<String, Object> profile) {
        int hours = profile != null && profile.get("hoursPerWeek") instanceof Number n ? n.intValue() : 10;
        String goal = profile == null ? "" : String.valueOf(profile.getOrDefault("goal90d", "")).toLowerCase(Locale.ROOT);
        int base = 3;
        if (hours <= 6 && "weeks".equals(idea.buildEffort())) {
            base = 2;
        } else if (hours >= 15 && ("data_or_tool".equals(idea.angleType()) || "b2b_service".equals(idea.angleType()))) {
            base = 4;
        }
        if ("side_income".equals(goal) && ("hours".equals(idea.buildEffort()) || "days".equals(idea.buildEffort()))) {
            base = Math.min(5, base + 1);
        } else if ("full_business".equals(goal)
                && ("b2b_service".equals(idea.angleType()) || "data_or_tool".equals(idea.angleType()))) {
            base = Math.min(5, base + 1);
        }
        String skills = skillsBlob(profile);
        if (skills.isBlank()) {
            return base;
        }
        String hay = idea.blob().toLowerCase(Locale.ROOT);
        int hits = 0;
        for (String skill : skills.split("\\s+")) {
            if (skill.length() > 2 && hay.contains(skill)) {
                hits++;
            }
        }
        if (hits >= 2) {
            return 5;
        }
        if (hits == 1) {
            return Math.max(4, base);
        }
        return base;
    }

    /** Zero-quota deterministic rescore of already-generated idea rows against updated profile constraints. */
    @SuppressWarnings("unchecked")
    public List<Map<String, Object>> rescoreRows(List<Map<String, Object>> rows, Map<String, Object> profile) {
        if (rows == null || rows.isEmpty()) {
            return List.of();
        }
        int hours = profile != null && profile.get("hoursPerWeek") instanceof Number n ? n.intValue() : 10;
        String goal = profile == null ? "" : String.valueOf(profile.getOrDefault("goal90d", "")).toLowerCase(Locale.ROOT);
        String skills = skillsBlob(profile);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> original : rows) {
            if (original == null) {
                continue;
            }
            Map<String, Object> copy = new LinkedHashMap<>(original);
            String effort = String.valueOf(copy.getOrDefault("buildEffort", "days")).toLowerCase(Locale.ROOT);
            String angle = String.valueOf(copy.getOrDefault("angleType", "")).toLowerCase(Locale.ROOT);
            String hay = (copy.getOrDefault("title", "") + " " + copy.getOrDefault("offer", "")
                    + " " + copy.getOrDefault("whyNow", "")).toLowerCase(Locale.ROOT);
            int fit = 3;
            if (hours <= 6 && "weeks".equals(effort)) {
                fit = 2;
            } else if ("side_income".equals(goal) && ("hours".equals(effort) || "days".equals(effort))) {
                fit = 4;
            } else if ("full_business".equals(goal) && ("b2b_service".equals(angle) || "data_or_tool".equals(angle))) {
                fit = 5;
            } else if (hours >= 15 && ("b2b_service".equals(angle) || "data_or_tool".equals(angle))) {
                fit = 4;
            }
            if (!skills.isBlank()) {
                int hits = 0;
                for (String s : skills.split("\\s+")) {
                    if (s.length() > 2 && hay.contains(s)) {
                        hits++;
                    }
                }
                if (hits >= 2) {
                    fit = 5;
                } else if (hits == 1) {
                    fit = Math.max(4, fit);
                }
            }
            Map<String, Integer> values = new LinkedHashMap<>();
            List<Map<String, Object>> dims = new ArrayList<>();
            Object rawScores = copy.get("scores");
            if (rawScores instanceof Map<?, ?> sm && sm.get("dimensions") instanceof List<?> list) {
                for (Object item : list) {
                    if (item instanceof Map<?, ?> dm) {
                        String key = String.valueOf(dm.get("key"));
                        int sc = dm.get("score") instanceof Number num ? num.intValue() : 3;
                        if ("founderFit".equals(key)) {
                            continue;
                        }
                        values.put(key, sc);
                        dims.add(new LinkedHashMap<>((Map<String, Object>) dm));
                    }
                }
            }
            values.put("founderFit", fit);
            Map<String, Object> fitDim = new LinkedHashMap<>();
            fitDim.put("key", "founderFit");
            fitDim.put("score", fit);
            fitDim.put("reason", fit >= 4 ? "Matches your weekly time and 90-day goal." : "Tight fit for your weekly hours.");
            fitDim.put("assumed", false);
            dims.add(fitDim);

            double weighted = Math.round(weights.weighted(values) * 10.0) / 10.0;
            int stored = (int) Math.round(weighted / 5.0 * 100.0);
            Map<String, Object> nextScores = new LinkedHashMap<>();
            if (rawScores instanceof Map<?, ?> sm) {
                sm.forEach((k, v) -> nextScores.put(String.valueOf(k), v));
            }
            nextScores.put("weighted", weighted);
            nextScores.put("dimensions", dims);
            copy.put("scores", nextScores);
            copy.put("score", stored);
            out.add(copy);
        }
        out.sort((a, b) -> Integer.compare(
                b.get("score") instanceof Number nb ? nb.intValue() : 0,
                a.get("score") instanceof Number na ? na.intValue() : 0));
        return out;
    }

    private static String fitReason(BusinessIdea idea, Map<String, Object> profile, int fit) {
        if (fit == 2) {
            return "The profile has little weekly time for a multi-week build.";
        }
        String skills = skillsBlob(profile);
        if (skills.isBlank()) {
            return "No skills listed, so founder fit is an estimate.";
        }
        if (fit >= 4) {
            return "A listed skill shows up in the offer.";
        }
        return "Listed skills do not show up in this offer, so fit stays neutral.";
    }

    private static String skillsBlob(Map<String, Object> profile) {
        if (profile == null || !(profile.get("skills") instanceof List<?> skills)) {
            return "";
        }
        StringBuilder blob = new StringBuilder();
        for (Object skill : skills) {
            blob.append(String.valueOf(skill).toLowerCase(Locale.ROOT)).append(' ');
        }
        return blob.toString().trim();
    }
}

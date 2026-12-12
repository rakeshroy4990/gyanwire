package com.gyanwire.actionplan;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.ideas.evidence.DemandEvidenceService;
import com.gyanwire.ideas.evidence.ScholarEvidenceService;
import com.gyanwire.ideas.pipeline.IdeaStageClient;
import com.gyanwire.llm.ModelTier;
import com.gyanwire.research.engine.LlmService;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Generates and caches a structured, visual step-level deep-dive dossier
 * (Competitor & Price Anchor, Buyer Proof & Objection Matrix, Technical Spec + Mermaid,
 * Failure Modes & Kill Signals) replacing the legacy zero-LLM scraper brief.
 */
@Service
public class StepDeepDiveService {

    private final ObjectMapper mapper;
    private final ObjectProvider<IdeaStageClient> stageClient;
    private final DemandEvidenceService demandEvidence;
    private final ScholarEvidenceService scholarEvidence;
    private final ActionPlanStore store;

    public StepDeepDiveService(
            ObjectMapper mapper,
            ObjectProvider<IdeaStageClient> stageClient,
            DemandEvidenceService demandEvidence,
            ScholarEvidenceService scholarEvidence,
            ActionPlanStore store
    ) {
        this.mapper = mapper;
        this.stageClient = stageClient;
        this.demandEvidence = demandEvidence;
        this.scholarEvidence = scholarEvidence;
        this.store = store;
    }

    public Map<String, Object> generate(
            UUID planId,
            UUID userId,
            Map<String, Object> plan,
            String stepKey,
            boolean refresh
    ) {
        Map<String, Object> step = findStep(plan, stepKey);
        if (step == null) {
            throw new ActionPlanException("Step not found.", "NOT_FOUND", 404, Map.of("stepKey", stepKey));
        }
        if (!refresh && planId != null && store != null) {
            Map<String, Object> cached = store.findStepDossier(planId, stepKey);
            if (cached != null && !cached.isEmpty()) {
                Map<String, Object> hit = new LinkedHashMap<>(cached);
                hit.put("cached", true);
                return hit;
            }
        }

        Map<String, Object> idea = mapOf(plan.get("ideaSnapshot"));
        Map<String, Object> summary = mapOf(plan.get("summary"));
        String ideaTitle = nonBlank(str(idea.get("title")), nonBlank(str(summary.get("title")), str(plan.get("label"))));
        String stepTitle = str(step.get("title"));
        String buyer = nonBlank(str(summary.get("buyer")), buyerOf(idea));
        String price = nonBlank(str(summary.get("pricePoint")), priceOf(idea));

        DemandEvidenceService.DemandPulse pulse = demandEvidence == null
                ? DemandEvidenceService.DemandPulse.estimated(ideaTitle)
                : demandEvidence.await(demandEvidence.gatherAsync(ideaTitle, List.of(stepTitle), ""));
        ScholarEvidenceService.ScholarEvidence scholar = scholarEvidence == null
                ? ScholarEvidenceService.ScholarEvidence.notApplicable()
                : scholarEvidence.await(scholarEvidence.gatherAsync(ideaTitle, List.of(stepTitle), ""));

        Map<String, Object> dossier = callLlm(userId, plan, step, idea, pulse);
        if (dossier == null) {
            dossier = fallbackDossier(ideaTitle, stepTitle, step, idea, buyer, price);
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("planId", planId == null ? "" : planId.toString());
        out.put("stepKey", stepKey);
        out.put("stepTitle", stepTitle);
        out.put("day", str(step.get("day")));
        out.put("phase", str(step.get("phase")));
        out.put("headline", nonBlank(str(dossier.get("headline")), "Execution dossier: " + stepTitle));
        out.put("competitorMatrix", listOfMaps(dossier.get("competitorMatrix")));
        out.put("priceAnchorSummary", nonBlank(str(dossier.get("priceAnchorSummary")),
                "Anchor against manual agency/enterprise cost; price pilot at " + price + "."));
        out.put("objectionMatrix", listOfMaps(dossier.get("objectionMatrix")));
        Map<String, Object> buyerProof = new LinkedHashMap<>();
        buyerProof.put("status", pulse.status());
        buyerProof.put("lifecycle", pulse.lifecycle());
        buyerProof.put("demandScore", pulse.demandScore());
        buyerProof.put("hnThreads", pulse.hnThreads());
        buyerProof.put("stackOverflowQuestions", pulse.stackOverflowQuestions());
        buyerProof.put("wikipediaMatches", pulse.wikipediaMatches());
        buyerProof.put("redditPosts", pulse.redditPosts());
        buyerProof.put("buyingIntentCount", pulse.buyingIntentCount());
        buyerProof.put("snippets", pulse.toMap().getOrDefault("snippets", List.of()));
        buyerProof.put("papers", scholar.toMap().getOrDefault("papers", List.of()));
        out.put("buyerProof", buyerProof);
        out.put("technicalSpec", normalizeTechnicalSpec(dossier.get("technicalSpec"), ideaTitle, stepTitle, step));
        out.put("failureModes", listOfMaps(dossier.get("failureModes")));
        out.put("cached", false);

        if (planId != null && store != null) {
            store.saveStepDossier(planId, stepKey, out);
        }
        return out;
    }

    private Map<String, Object> callLlm(
            UUID userId,
            Map<String, Object> plan,
            Map<String, Object> step,
            Map<String, Object> idea,
            DemandEvidenceService.DemandPulse pulse
    ) {
        IdeaStageClient client = stageClient == null ? null : stageClient.getIfAvailable();
        if (client == null) {
            return null;
        }
        try {
            Map<String, Object> input = new LinkedHashMap<>();
            input.put("planTrack", str(plan.get("planTrack")));
            input.put("idea", idea);
            input.put("step", step);
            input.put("demandPulse", pulse.toMap());
            input.put("newsBrief", plan.getOrDefault("newsBrief", Map.of()));

            String system = LlmService.prompt("step-deep-dive.v1.txt");
            String user = mapper.writeValueAsString(input);
            for (int attempt = 0; attempt < 2; attempt++) {
                JsonNode node = client.complete(
                        userId,
                        "step-deep-dive.v1",
                        "step-deep-dive",
                        system,
                        user,
                        ModelTier.MAIN);
                if (node != null && node.isObject()
                        && node.path("competitorMatrix").isArray()
                        && node.path("objectionMatrix").isArray()) {
                    return mapper.convertValue(node, new TypeReference<LinkedHashMap<String, Object>>() {});
                }
            }
        } catch (Exception ignored) {
            // Deterministic structured fallback keeps deep-dive instant and resilient.
        }
        return null;
    }

    private Map<String, Object> fallbackDossier(
            String ideaTitle,
            String stepTitle,
            Map<String, Object> step,
            Map<String, Object> idea,
            String buyer,
            String price
    ) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("headline", stepTitle + " — Proof, Pricing & Architecture");
        out.put("priceAnchorSummary", "Position " + price + " as 5x faster and 70% cheaper than hiring a consultant or DIY.");
        out.put("competitorMatrix", List.of(
                Map.of(
                        "name", "DIY Spreadsheets / Manual Workaround",
                        "priceAnchor", "₹0 cash · 6–10 hrs/wk team time",
                        "gap", "Breaks on edge cases and never ships on time",
                        "ourEdge", "Ready-to-run workflow tailored to this exact shift"),
                Map.of(
                        "name", "Generic Agency / Freelancer",
                        "priceAnchor", "₹25,000–₹75,000 · 3-week turnaround",
                        "gap", "Slow discovery cycles and bloated retainer scope",
                        "ourEdge", "Fixed-scope Week-1 pilot at " + price),
                Map.of(
                        "name", "Legacy Enterprise Suites",
                        "priceAnchor", "$299–$999/mo · annual lock-in",
                        "gap", "Overbuilt for " + shortText(buyer, 45),
                        "ourEdge", "Zero setup friction; value visible in 48 hours")));
        out.put("objectionMatrix", List.of(
                Map.of(
                        "objection", "We can wait and see if this news actually impacts us.",
                        "counter", "Show 1 concrete metric from the news brief and offer a 15-minute risk-free pilot check."),
                Map.of(
                        "objection", "Why pay " + price + " for a new founding offer?",
                        "counter", "Anchor against 10 wasted team hours plus a 100% Week-1 refund guarantee."),
                Map.of(
                        "objection", "Does this require migrating our existing tools?",
                        "counter", "Runs standalone alongside their current stack with exportable CSV/HTML/Markdown output.")));
        out.put("technicalSpec", Map.of(
                "stack", defaultStack(step, idea),
                "checklist", List.of(
                        "Keep scope locked to the single output: " + nonBlank(str(step.get("output")), "working demo"),
                        "Verify acceptance gate: " + nonBlank(str(step.get("doneWhen")), "buyer sign-off"),
                        "Store zero sensitive PII in prototypes; use free OSS hosting",
                        "Capture 1 before/after screenshot as proof for outreach"),
                "mermaidDiagram", buildMermaid(stepTitle, str(step.get("input")), str(step.get("output")))));
        out.put("failureModes", List.of(
                Map.of(
                        "failure", "Over-building before 2 buyers confirm willingness to pay",
                        "earlySignal", "Spending > 50% of Week-1 hours on UI polish or auth",
                        "pivotOrKill", "Freeze code; send 10 DMs with a mockup before writing another line"),
                Map.of(
                        "failure", "Generic outreach messages ignored by target buyers",
                        "earlySignal", "< 10% reply rate after first 15 messages",
                        "pivotOrKill", "Lead with the specific news trigger + 1 customized screenshot for their business"),
                Map.of(
                        "failure", "Price resistance on initial ask",
                        "earlySignal", "Buyers engage warmly but stall at payment link",
                        "pivotOrKill", "Split into a low-friction audit/deposit tier or bundle a concrete time-savings guarantee")));
        return out;
    }

    private static List<String> defaultStack(Map<String, Object> step, Map<String, Object> idea) {
        List<String> stack = new ArrayList<>();
        if (step.get("ossStarter") instanceof Map<?, ?> repo && repo.get("repo") != null) {
            stack.add("OSS Starter: " + repo.get("repo"));
        } else if (idea.get("projects") instanceof List<?> list && !list.isEmpty() && list.get(0) instanceof Map<?, ?> r) {
            stack.add("OSS Repo: " + str(r.get("repo")));
        }
        stack.add("Cloudflare Pages / Vercel (free static hosting)");
        stack.add("Cal.com + Razorpay / Stripe Payment Link");
        return stack;
    }

    private static String buildMermaid(String stepTitle, String input, String output) {
        String inLabel = safeMermaid(nonBlank(input, "Buyer Trigger"));
        String midLabel = safeMermaid(nonBlank(stepTitle, "Execute Step"));
        String outLabel = safeMermaid(nonBlank(output, "Verified Deliverable"));
        return "flowchart LR\n"
                + "  A[\"" + inLabel + "\"] --> B[\"" + midLabel + "\"]\n"
                + "  B --> C[\"" + outLabel + "\"]\n"
                + "  C --> D[\"Buyer Feedback & Pass/Fail Gate\"]";
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> normalizeTechnicalSpec(
            Object raw,
            String ideaTitle,
            String stepTitle,
            Map<String, Object> step
    ) {
        Map<String, Object> spec = raw instanceof Map<?, ?> m
                ? new LinkedHashMap<>((Map<String, Object>) m)
                : new LinkedHashMap<>();
        if (!(spec.get("stack") instanceof List<?> s) || s.isEmpty()) {
            spec.put("stack", List.of("Open-source starter", "Static landing page", "Direct payment link"));
        }
        if (!(spec.get("checklist") instanceof List<?> c) || c.isEmpty()) {
            spec.put("checklist", List.of(
                    "Start from " + nonBlank(str(step.get("input")), "prior step output"),
                    "Ship " + nonBlank(str(step.get("output")), "verified artifact"),
                    "Validate against: " + nonBlank(str(step.get("doneWhen")), "Week-1 gate")));
        }
        String diagram = str(spec.get("mermaidDiagram"));
        if (diagram.isBlank() || (!diagram.contains("flowchart") && !diagram.contains("graph ") && !diagram.contains("sequenceDiagram"))) {
            spec.put("mermaidDiagram", buildMermaid(stepTitle, str(step.get("input")), str(step.get("output"))));
        }
        return spec;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> findStep(Map<String, Object> plan, String key) {
        if (plan == null || key == null) return null;
        if (!(plan.get("steps") instanceof List<?> list)) return null;
        for (Object item : list) {
            if (item instanceof Map<?, ?> m) {
                Map<String, Object> step = (Map<String, Object>) m;
                if (key.equals(str(step.get("id"))) || key.equals(str(step.get("stepKey")))) {
                    return step;
                }
            }
        }
        return null;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> mapOf(Object raw) {
        return raw instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of();
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> listOfMaps(Object raw) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (raw instanceof List<?> list) {
            for (Object item : list) {
                if (item instanceof Map<?, ?> m) {
                    out.add(new LinkedHashMap<>((Map<String, Object>) m));
                }
            }
        }
        return out;
    }

    private static String buyerOf(Map<String, Object> idea) {
        if (idea.get("customer") instanceof Map<?, ?> c) {
            String who = str(c.get("who"));
            if (!who.isBlank()) return who;
        }
        return "Target early-adopter buyers";
    }

    private static String priceOf(Map<String, Object> idea) {
        if (idea.get("revenueModel") instanceof Map<?, ?> r) {
            String p = str(r.get("price"));
            if (!p.isBlank()) return p;
        }
        return "₹1,999 pilot";
    }

    private static String safeMermaid(String raw) {
        String clean = raw == null ? "" : raw.replaceAll("[\"`<>\\n\\r]", " ").replaceAll("\\s+", " ").trim();
        return clean.length() > 42 ? clean.substring(0, 39) + "..." : clean;
    }

    private static String shortText(String text, int max) {
        String clean = text == null ? "" : text.replaceAll("\\s+", " ").trim();
        return clean.length() <= max ? clean : clean.substring(0, max - 3) + "...";
    }

    private static String nonBlank(String value, String fallback) {
        return value == null || value.isBlank() ? (fallback == null ? "" : fallback) : value.trim();
    }

    private static String str(Object v) {
        return v == null ? "" : String.valueOf(v).trim();
    }
}

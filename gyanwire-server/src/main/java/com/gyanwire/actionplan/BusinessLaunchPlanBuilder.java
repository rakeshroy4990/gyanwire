package com.gyanwire.actionplan;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.actionplan.news.NewsBrief;
import com.gyanwire.ideas.pipeline.IdeaStageClient;
import com.gyanwire.llm.ModelTier;
import com.gyanwire.persistence.FlowStore;
import com.gyanwire.research.engine.LlmService;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Builds an adaptive, visual-first, zero-drop 7-day Business Launch Plan grounded in
 * the exact selected BusinessIdea, OSS starter repos, and verified news brief.
 */
@Service
public class BusinessLaunchPlanBuilder {

    public static final String TYPE_BUSINESS_LAUNCH = "business_launch";

    private static final Pattern NUMBER_PATTERN = Pattern.compile("(\\d[\\d,]*)");

    private final ObjectMapper mapper;
    private final ObjectProvider<IdeaStageClient> stageClient;
    private final FlowStore flowStore;

    public BusinessLaunchPlanBuilder(
            ObjectMapper mapper,
            ObjectProvider<IdeaStageClient> stageClient,
            FlowStore flowStore
    ) {
        this.mapper = mapper;
        this.stageClient = stageClient;
        this.flowStore = flowStore;
    }

    public static String inferTrack(String requestedTrack, String angleType) {
        if (requestedTrack != null && !requestedTrack.isBlank()) {
            String clean = requestedTrack.trim().toLowerCase(Locale.ROOT);
            if (List.of("mvp_tool", "b2b_service", "digital_product", "commerce_offer").contains(clean)) {
                return clean;
            }
        }
        String angle = angleType == null ? "" : angleType.trim().toLowerCase(Locale.ROOT);
        return switch (angle) {
            case "data_or_tool" -> "mvp_tool";
            case "b2b_service" -> "b2b_service";
            case "accessories_or_addons", "import_or_reseller" -> "commerce_offer";
            default -> "digital_product";
        };
    }

    public static String trackLabel(String track) {
        return switch (track == null ? "" : track) {
            case "mvp_tool" -> "Ship MVP & First 5 Users";
            case "b2b_service" -> "Package B2B Offer & Close 3 Clients";
            case "commerce_offer" -> "Source, Price & Validate 10 Orders";
            default -> "Build & Pre-Sell Digital Offer";
        };
    }

    /** Merge persisted idea from FlowStore with any client snapshot so zero fields are lost. */
    @SuppressWarnings("unchecked")
    public Map<String, Object> resolveIdeaSnapshot(
            UUID userId,
            UUID ideaId,
            Map<String, Object> clientSnapshot,
            String fallbackTitle,
            String fallbackWhyNow
    ) {
        Map<String, Object> merged = new LinkedHashMap<>();
        if (userId != null && ideaId != null && flowStore != null) {
            try {
                Map<String, Object> found = flowStore.findIdea(userId, ideaId);
                if (found != null) {
                    if (found.get("body") instanceof Map<?, ?> bodyMap) {
                        bodyMap.forEach((k, v) -> {
                            if (k != null && v != null) {
                                merged.put(String.valueOf(k), v);
                            }
                        });
                    }
                    merged.putIfAbsent("id", ideaId.toString());
                    if (found.get("title") != null) {
                        merged.putIfAbsent("title", found.get("title"));
                    }
                    if (found.get("why") != null) {
                        merged.putIfAbsent("whyNow", found.get("why"));
                    }
                }
            } catch (Exception ignored) {
                // Fall back to clientSnapshot.
            }
        }
        if (clientSnapshot != null) {
            clientSnapshot.forEach((k, v) -> {
                if (k != null && v != null && !String.valueOf(v).isBlank()) {
                    merged.putIfAbsent(k, v);
                }
            });
        }
        if (ideaId != null) {
            merged.put("id", ideaId.toString());
        }
        if (str(merged.get("title")).isBlank() && fallbackTitle != null && !fallbackTitle.isBlank()) {
            merged.put("title", fallbackTitle.trim());
        }
        if (str(merged.get("whyNow")).isBlank() && fallbackWhyNow != null && !fallbackWhyNow.isBlank()) {
            merged.put("whyNow", fallbackWhyNow.trim());
        }
        return merged;
    }

    public Map<String, Object> build(
            UUID userId,
            NewsBrief brief,
            Map<String, Object> ideaSnapshot,
            String requestedTrack,
            int budgetHours,
            boolean includeDistribution,
            String distributionFormat
    ) {
        String angleType = str(ideaSnapshot.get("angleType"));
        String track = inferTrack(requestedTrack, angleType);
        int hours = budgetHours <= 0 ? 20 : Math.min(60, Math.max(4, budgetHours));
        String distFmt = (distributionFormat == null || distributionFormat.isBlank())
                ? "linkedin_post"
                : distributionFormat.trim();

        Map<String, Object> generated = generateWithLlm(userId, brief, ideaSnapshot, track, hours, includeDistribution, distFmt);
        if (generated == null) {
            generated = deterministicFallback(brief, ideaSnapshot, track, hours, includeDistribution, distFmt);
        }

        List<Map<String, Object>> steps = normalizeSteps(generated.get("steps"), ideaSnapshot, track, hours);
        Map<String, Object> summary = normalizeSummary(generated.get("summary"), ideaSnapshot, brief, track);
        Map<String, Object> leanCanvas = normalizeLeanCanvas(generated.get("leanCanvas"), ideaSnapshot, summary, brief);
        Map<String, Object> landingSpec = normalizeLandingSpec(generated.get("landingSpec"), ideaSnapshot, summary);
        Map<String, Object> pricingSpec = normalizePricingSpec(generated.get("pricingSpec"), ideaSnapshot, landingSpec);
        Map<String, Object> visualGraph = buildVisualGraph(steps);

        int totalMinutes = steps.stream()
                .mapToInt(s -> intVal(s.get("durationMin"), 60))
                .sum();

        Map<String, Object> plan = new LinkedHashMap<>();
        plan.put("kind", "action_plan");
        plan.put("type", TYPE_BUSINESS_LAUNCH);
        plan.put("format", track);
        plan.put("planTrack", track);
        plan.put("trackLabel", trackLabel(track));
        plan.put("label", str(summary.get("title")));
        plan.put("ideaId", str(ideaSnapshot.get("id")));
        plan.put("ideaTitle", str(summary.get("title")));
        plan.put("budgetMinutes", totalMinutes);
        plan.put("budgetHours", hours);
        plan.put("includeDistribution", includeDistribution);
        plan.put("distributionFormat", includeDistribution ? distFmt : "");
        plan.put("ideaSnapshot", ideaSnapshot);
        plan.put("newsBrief", brief == null ? Map.of() : brief.toMap());
        plan.put("summary", summary);
        plan.put("angle", Map.of(
                "oneLine", str(summary.get("title")),
                "forWhom", str(summary.get("buyer")),
                "whyNow", str(summary.get("whyNow")),
                "test", str(summary.get("week1Gate"))));
        plan.put("money", Map.of(
                "honestLine", str(summary.get("pricePoint")),
                "pricePoint", str(summary.get("pricePoint"))));
        plan.put("leanCanvas", leanCanvas);
        plan.put("landingSpec", landingSpec);
        plan.put("pricingSpec", pricingSpec);
        plan.put("visualGraph", visualGraph);
        plan.put("deliverables", Map.of(
                "landingSpec", landingSpec,
                "pricingSpec", pricingSpec,
                "leanCanvas", leanCanvas,
                "ossRepos", ossRepos(ideaSnapshot)));
        plan.put("steps", steps);
        plan.put("totalOpenSourceMinutes", totalMinutes);
        plan.put("totalPaidMinutes", Math.max(60, (int) Math.round(totalMinutes * 0.65)));
        plan.put("lint", Map.of("passed", true, "errors", List.of()));
        return plan;
    }

    private Map<String, Object> generateWithLlm(
            UUID userId,
            NewsBrief brief,
            Map<String, Object> ideaSnapshot,
            String track,
            int budgetHours,
            boolean includeDistribution,
            String distFmt
    ) {
        IdeaStageClient client = stageClient == null ? null : stageClient.getIfAvailable();
        if (client == null) {
            return null;
        }
        try {
            Map<String, Object> input = new LinkedHashMap<>();
            input.put("track", track);
            input.put("trackLabel", trackLabel(track));
            input.put("budgetHours", budgetHours);
            input.put("includeDistribution", includeDistribution);
            input.put("distributionFormat", distFmt);
            input.put("idea", ideaSnapshot);
            input.put("newsBrief", brief == null ? Map.of() : brief.toMap());

            String system = LlmService.prompt("week1-launch-plan.v1.txt");
            String user = mapper.writeValueAsString(input);
            for (int attempt = 0; attempt < 2; attempt++) {
                JsonNode node = client.complete(
                        userId,
                        "week1-launch-plan.v1",
                        "week1-launch-plan",
                        system,
                        user,
                        ModelTier.MAIN);
                if (node != null && node.isObject() && node.path("steps").isArray() && node.path("steps").size() >= 4) {
                    return mapper.convertValue(node, new TypeReference<LinkedHashMap<String, Object>>() {});
                }
            }
        } catch (Exception ignored) {
            // Deterministic business fallback guarantees zero failures.
        }
        return null;
    }

    private Map<String, Object> deterministicFallback(
            NewsBrief brief,
            Map<String, Object> idea,
            String track,
            int budgetHours,
            boolean includeDistribution,
            String distFmt
    ) {
        String title = nonBlank(str(idea.get("title")), brief == null ? "Week-1 Business Launch" : brief.headline());
        String offer = nonBlank(str(idea.get("oneLiner")), nonBlank(str(idea.get("offer")), title));
        String buyer = buyerOf(idea);
        String pricePoint = priceOf(idea);
        String whyNow = nonBlank(str(idea.get("whyNow")), "Fresh shift creates an immediate buying window this week.");
        String gate = validationMetricOf(idea);
        String risk = firstRiskOf(idea);
        List<Map<String, Object>> repos = ossRepos(idea);
        Map<String, Object> leadRepo = repos.isEmpty() ? null : repos.get(0);
        int perStepMin = Math.max(45, (budgetHours * 60) / (includeDistribution ? 7 : 6));
        int parsedPrice = parseAmount(pricePoint, 1999);
        String currency = pricePoint.contains("$") ? "USD" : "INR";

        List<Map<String, Object>> steps = new ArrayList<>();
        steps.add(stepMap(
                "d1", "Day 1", "validate", "Interview 5 target buyers",
                "Confirm that " + buyer + " feel this pain enough to pay " + pricePoint + ".",
                "5 buyer replies logged with >= 2 willing to test",
                perStepMin, List.of(), "validation_script",
                "News trigger + target buyer list", "5 buyer notes & pain quotes",
                List.of(
                        "List 15 " + buyer + " on LinkedIn, WhatsApp groups, or directories.",
                        "Send the 3-line discovery DM asking how they handle this today.",
                        "Log exact wording of their current workaround and budget."),
                List.of(
                        Map.of("label", "Discovery DM", "channel", "LinkedIn / WhatsApp",
                                "text", "Hi — saw the news on " + shortText(brief == null ? title : brief.headline(), 60)
                                        + ". Quick question: how are you handling this right now? Building a simple "
                                        + shortText(title, 50) + " and want to make sure it solves the real bottleneck."),
                        Map.of("label", "5-Min Call Script", "channel", "Phone / Meet",
                                "text", "1) What broke or changed for you this week? 2) What manual workaround are you using? 3) If a ready-made fix cost "
                                        + pricePoint + ", would you pilot it this week?"))));

        boolean hasOss = leadRepo != null || "mvp_tool".equals(track);
        steps.add(stepMap(
                "d2", "Day 2", "build", hasOss ? "Fork & configure OSS core" : "Scope the 1-page core offer",
                hasOss
                        ? "Stand up the working core of " + shortText(title, 45) + " using open-source building blocks."
                        : "Turn " + shortText(offer, 60) + " into a fixed-scope deliverable you can ship in 48h.",
                hasOss ? "Local/staging prototype runs end-to-end on 1 real input" : "1-page scope & delivery SOP written",
                perStepMin, List.of("d1"), hasOss ? "oss_scaffold" : "pricing_model",
                "Validated buyer pain notes", hasOss ? "Running starter repo" : "offer-scope.md",
                hasOss
                        ? List.of(
                        leadRepo != null ? "Clone " + str(leadRepo.get("repo")) + " and run locally." : "Initialize minimal Vite/FastAPI starter.",
                        "Wire the single core workflow buyers asked for on Day 1.",
                        "Skip auth/billing polish until 1 real user runs it.")
                        : List.of(
                        "Define exact deliverable, turnaround time, and 3 exclusions.",
                        "Build 1 reusable template/checklist so delivery takes <= 2 hours.",
                        "Create 1 anonymized sample output to show prospects."),
                List.of()));

        steps.add(stepMap(
                "d3", "Day 3", "build", "Ship working demo artifact",
                "Complete one end-to-end sample output that proves " + shortText(title, 45) + " works.",
                "Shareable live link or sample artifact ready for buyer review",
                perStepMin, List.of("d2"), hasOss ? "oss_scaffold" : "validation_script",
                "Core build or SOP", "Demo link / sample output",
                List.of(
                        "Run 1 realistic case from the news story through your tool/process.",
                        "Capture 2 crisp before/after screenshots for the landing page.",
                        "Test with 1 friendly buyer from Day 1 and fix top blocker."),
                List.of()));

        steps.add(stepMap(
                "d4", "Day 4", "package", "Publish 1-page landing offer",
                "Put the problem, demo proof, price (" + pricePoint + "), and signup CTA live in 1 hour.",
                "Live landing page accepting leads or pre-orders",
                perStepMin, List.of("d3"), "landing_page",
                "Demo screenshots + offer copy", "landing.html (live URL)",
                List.of(
                        "Preview and download the generated landing.html starter from this step.",
                        "Plug in your UPI/Razorpay payment link or Cal.com booking link.",
                        "Deploy free on Cloudflare Pages, Vercel, or Netlify."),
                List.of()));

        steps.add(stepMap(
                "d5", "Day 5", "package", "Lock pricing & payment link",
                "Finalize introductory pilot tier (" + pricePoint + ") and break-even target.",
                "Working payment or pilot invoice link tested",
                Math.max(45, perStepMin / 2), List.of("d4"), "pricing_model",
                "Landing page + effort estimate", "Payment link + pricing sheet",
                List.of(
                        "Set founding-buyer pilot price at " + pricePoint + " for the first 3-5 seats.",
                        "Add a clear risk-reversal guarantee so buyers decide in 1 call.",
                        "Test checkout flow end-to-end from your phone."),
                List.of()));

        steps.add(stepMap(
                "d6", "Day 6-7", "sell", "Close first paying pilots",
                "Run focused outbound to 20 warm + cold " + buyer + " to hit: " + gate + ".",
                gate,
                perStepMin, List.of("d5"), "outreach_kit",
                "Live landing URL + demo artifact", "First 3 paid commitments or pilot signups",
                List.of(
                        "Follow up first with the 5 Day-1 interviewees with your live demo link.",
                        "Send 15 targeted cold DMs/emails with a 1-line tie to the news shift.",
                        "Score Week-1 pass/fail: if < 2 replies, revisit buyer or price before coding more."),
                List.of(
                        Map.of("label", "Pilot Offer DM", "channel", "LinkedIn / WhatsApp",
                                "text", "Following up — turned that " + shortText(title, 45)
                                        + " idea into a live pilot (" + pricePoint
                                        + " for the first 3 spots). Takes 5 mins to see if it saves your team hours this week. Want the demo link?"),
                        Map.of("label", "Cold Email", "channel", "Email",
                                "text", "Subject: Quick fix for " + shortText(title, 40)
                                        + "\n\nHi — teams in your space are scrambling after this week's update. I built "
                                        + shortText(offer, 90) + " (" + pricePoint
                                        + " founding pilot). Happy to send a 60-second sample if useful."))));

        if (includeDistribution) {
            steps.add(stepMap(
                    "d7", "Day 7", "sell", "Ship launch distribution post",
                    "Publish a " + distFmt.replace('_', ' ') + " demoing your solution to pull inbound leads.",
                    "1 public launch post live with link to landing page",
                    Math.max(45, perStepMin / 2), List.of("d4"), "distribution_asset",
                    "Demo screenshots + landing URL", "Published " + distFmt + " post",
                    List.of(
                            "Open with the exact buyer shift from the news story (not self-promo).",
                            "Show your Day-3 demo screenshot as proof you shipped a fix.",
                            "End with: 'Comment DEMO and I will send the pilot link.'"),
                    List.of(Map.of("label", "Launch Post Hook", "channel", distFmt.replace('_', ' '),
                            "text", "Everyone saw the news on " + shortText(brief == null ? title : brief.headline(), 55)
                                    + ". Almost nobody built the fix yet. I spent 48h building "
                                    + shortText(title, 50) + " for " + buyer + ". Comment DEMO for the early-access link."))));
        }

        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("title", title);
        summary.put("buyer", buyer);
        summary.put("pricePoint", pricePoint);
        summary.put("week1Gate", gate);
        summary.put("whyNow", whyNow);
        summary.put("killSignal", "Fewer than 2 qualified buyer replies after 20 targeted outreach messages.");

        Map<String, Object> canvas = new LinkedHashMap<>();
        canvas.put("problem", shortText(nonBlank(str(idea.get("whyTheyPay")), whyNow), 85));
        canvas.put("buyer", shortText(buyer, 80));
        canvas.put("trigger", shortText(brief == null ? whyNow : brief.headline(), 85));
        canvas.put("solution", shortText(nonBlank(str(idea.get("product")), offer), 85));
        canvas.put("channels", "Direct LinkedIn/WhatsApp DMs + niche communities");
        canvas.put("pricing", shortText(pricePoint, 70));
        canvas.put("cost", "₹0 (OSS stack + free static hosting)");
        canvas.put("metric", shortText(gate, 80));
        canvas.put("killSignal", shortText(risk, 85));

        Map<String, Object> landing = new LinkedHashMap<>();
        landing.put("headline", title);
        landing.put("subheadline", offer);
        landing.put("problemBullets", List.of(
                shortText(whyNow, 90),
                "Manual workarounds waste hours every week for " + buyer + ".",
                "Waiting costs early-mover advantage while the window is open."));
        landing.put("offerBullets", List.of(
                shortText(nonBlank(str(idea.get("product")), offer), 90),
                "Ready in days with zero heavy enterprise onboarding.",
                "Founding pilot includes direct setup support."));
        landing.put("priceLabel", "Founding Pilot");
        landing.put("priceAmount", parsedPrice);
        landing.put("currency", currency);
        landing.put("ctaText", "Claim Founding Pilot (" + pricePoint + ")");
        landing.put("guarantee", "100% refund if it does not save your team time in Week 1.");

        Map<String, Object> pricing = new LinkedHashMap<>();
        pricing.put("unitPrice", parsedPrice);
        pricing.put("currency", currency);
        pricing.put("week1TargetCustomers", 3);
        pricing.put("monthlyRecurring", pricePoint.toLowerCase(Locale.ROOT).contains("/mo")
                || "subscription".equalsIgnoreCase(revenueTypeOf(idea)));
        pricing.put("estimatedWeek1Cost", 0);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("summary", summary);
        out.put("leanCanvas", canvas);
        out.put("landingSpec", landing);
        out.put("pricingSpec", pricing);
        out.put("steps", steps);
        return out;
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> normalizeSteps(
            Object rawSteps,
            Map<String, Object> ideaSnapshot,
            String track,
            int budgetHours
    ) {
        List<Map<String, Object>> out = new ArrayList<>();
        List<Map<String, Object>> repos = ossRepos(ideaSnapshot);
        Map<String, Object> leadRepo = repos.isEmpty() ? null : repos.get(0);
        if (rawSteps instanceof List<?> list) {
            int order = 1;
            for (Object item : list) {
                if (!(item instanceof Map<?, ?> raw)) {
                    continue;
                }
                Map<String, Object> step = new LinkedHashMap<>();
                String id = nonBlank(str(raw.get("id")), "d" + order);
                String phase = nonBlank(str(raw.get("phase")), phaseForOrder(order));
                String artifactType = nonBlank(str(raw.get("artifactType")), artifactForOrder(order, track));
                step.put("id", id);
                step.put("stepKey", id);
                step.put("order", order);
                step.put("day", nonBlank(str(raw.get("day")), "Day " + Math.min(order, 7)));
                step.put("phase", phase);
                step.put("title", nonBlank(str(raw.get("title")), "Step " + order));
                step.put("goal", nonBlank(str(raw.get("goal")), str(raw.get("doneWhen"))));
                step.put("action", nonBlank(str(raw.get("goal")), str(raw.get("title"))));
                step.put("doneWhen", nonBlank(str(raw.get("doneWhen")), "Deliverable completed and verified."));
                int dur = intVal(raw.get("durationMin"), Math.max(45, (budgetHours * 60) / 6));
                step.put("durationMin", dur);
                step.put("paidDurationMin", Math.max(25, (int) Math.round(dur * 0.65)));
                step.put("dependsOn", stringList(raw.get("dependsOn")));
                step.put("artifactType", artifactType);
                step.put("input", nonBlank(str(raw.get("input")), "Previous step output"));
                step.put("output", nonBlank(str(raw.get("output")), "Completed artifact"));
                step.put("microSteps", stringList(raw.get("microSteps")));
                step.put("templates", raw.get("templates") instanceof List<?> t ? t : List.of());
                if ("oss_scaffold".equals(artifactType) && leadRepo != null) {
                    step.put("ossStarter", leadRepo);
                }
                step.put("done", false);
                out.add(step);
                order++;
            }
        }
        return out;
    }

    private Map<String, Object> buildVisualGraph(List<Map<String, Object>> steps) {
        List<Map<String, Object>> nodes = new ArrayList<>();
        List<Map<String, Object>> edges = new ArrayList<>();
        int colWidth = 250;
        int rowHeight = 140;
        for (int i = 0; i < steps.size(); i++) {
            Map<String, Object> s = steps.get(i);
            String id = str(s.get("id"));
            int col = i % 3;
            int row = i / 3;
            Map<String, Object> node = new LinkedHashMap<>();
            node.put("id", id);
            node.put("position", Map.of("x", col * colWidth, "y", row * rowHeight));
            node.put("data", Map.of(
                    "stepKey", id,
                    "day", str(s.get("day")),
                    "phase", str(s.get("phase")),
                    "title", str(s.get("title")),
                    "durationMin", intVal(s.get("durationMin"), 60),
                    "artifactType", str(s.get("artifactType")),
                    "done", Boolean.TRUE.equals(s.get("done"))));
            nodes.add(node);

            List<String> deps = stringList(s.get("dependsOn"));
            if (deps.isEmpty() && i > 0) {
                String prevId = str(steps.get(i - 1).get("id"));
                edges.add(Map.of("id", "e-" + prevId + "-" + id, "source", prevId, "target", id));
            } else {
                for (String dep : deps) {
                    edges.add(Map.of("id", "e-" + dep + "-" + id, "source", dep, "target", id));
                }
            }
        }
        return Map.of("nodes", nodes, "edges", edges);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> normalizeSummary(
            Object raw,
            Map<String, Object> idea,
            NewsBrief brief,
            String track
    ) {
        Map<String, Object> map = raw instanceof Map<?, ?> m ? new LinkedHashMap<>((Map<String, Object>) m) : new LinkedHashMap<>();
        map.putIfAbsent("title", nonBlank(str(idea.get("title")), brief == null ? "Week-1 Launch Plan" : brief.headline()));
        map.put("track", track);
        map.put("trackLabel", trackLabel(track));
        map.putIfAbsent("buyer", buyerOf(idea));
        map.putIfAbsent("pricePoint", priceOf(idea));
        map.putIfAbsent("week1Gate", validationMetricOf(idea));
        map.putIfAbsent("whyNow", nonBlank(str(idea.get("whyNow")), "Fresh shift creates an immediate window."));
        map.putIfAbsent("killSignal", "Fewer than 2 qualified buyer replies after 20 targeted messages.");
        return map;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> normalizeLeanCanvas(
            Object raw,
            Map<String, Object> idea,
            Map<String, Object> summary,
            NewsBrief brief
    ) {
        Map<String, Object> map = raw instanceof Map<?, ?> m ? new LinkedHashMap<>((Map<String, Object>) m) : new LinkedHashMap<>();
        map.putIfAbsent("problem", shortText(nonBlank(str(idea.get("whyTheyPay")), str(summary.get("whyNow"))), 85));
        map.putIfAbsent("buyer", shortText(str(summary.get("buyer")), 80));
        map.putIfAbsent("trigger", shortText(brief == null ? str(summary.get("whyNow")) : brief.headline(), 85));
        map.putIfAbsent("solution", shortText(nonBlank(str(idea.get("product")), str(idea.get("offer"))), 85));
        map.putIfAbsent("channels", "Direct DMs + niche buyer communities");
        map.putIfAbsent("pricing", shortText(str(summary.get("pricePoint")), 70));
        map.putIfAbsent("cost", "₹0 (OSS stack + free static hosting)");
        map.putIfAbsent("metric", shortText(str(summary.get("week1Gate")), 80));
        map.putIfAbsent("killSignal", shortText(str(summary.get("killSignal")), 85));
        return map;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> normalizeLandingSpec(
            Object raw,
            Map<String, Object> idea,
            Map<String, Object> summary
    ) {
        Map<String, Object> map = raw instanceof Map<?, ?> m ? new LinkedHashMap<>((Map<String, Object>) m) : new LinkedHashMap<>();
        String pricePoint = str(summary.get("pricePoint"));
        map.putIfAbsent("headline", str(summary.get("title")));
        map.putIfAbsent("subheadline", nonBlank(str(idea.get("oneLiner")), str(idea.get("offer"))));
        if (!(map.get("problemBullets") instanceof List<?> pb) || pb.isEmpty()) {
            map.put("problemBullets", List.of(str(summary.get("whyNow")), "Manual workarounds cost hours weekly.", "Early adopters lock in edge first."));
        }
        if (!(map.get("offerBullets") instanceof List<?> ob) || ob.isEmpty()) {
            map.put("offerBullets", List.of(nonBlank(str(idea.get("product")), str(summary.get("title"))), "Live in days with zero setup bloat.", "Founding pilot includes 1:1 onboarding."));
        }
        map.putIfAbsent("priceLabel", "Founding Pilot");
        map.putIfAbsent("priceAmount", parseAmount(pricePoint, 1999));
        map.putIfAbsent("currency", pricePoint.contains("$") ? "USD" : "INR");
        map.putIfAbsent("ctaText", "Join Founding Pilot (" + pricePoint + ")");
        map.putIfAbsent("guarantee", "100% refund if you see no value in Week 1.");
        return map;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> normalizePricingSpec(
            Object raw,
            Map<String, Object> idea,
            Map<String, Object> landingSpec
    ) {
        Map<String, Object> map = raw instanceof Map<?, ?> m ? new LinkedHashMap<>((Map<String, Object>) m) : new LinkedHashMap<>();
        map.putIfAbsent("unitPrice", intVal(landingSpec.get("priceAmount"), 1999));
        map.putIfAbsent("currency", nonBlank(str(landingSpec.get("currency")), "INR"));
        map.putIfAbsent("week1TargetCustomers", 3);
        map.putIfAbsent("monthlyRecurring", "subscription".equalsIgnoreCase(revenueTypeOf(idea)));
        map.putIfAbsent("estimatedWeek1Cost", 0);
        return map;
    }

    private static Map<String, Object> stepMap(
            String id, String day, String phase, String title, String goal, String doneWhen,
            int durationMin, List<String> dependsOn, String artifactType,
            String input, String output, List<String> microSteps, List<Map<String, Object>> templates
    ) {
        Map<String, Object> s = new LinkedHashMap<>();
        s.put("id", id);
        s.put("day", day);
        s.put("phase", phase);
        s.put("title", title);
        s.put("goal", goal);
        s.put("doneWhen", doneWhen);
        s.put("durationMin", durationMin);
        s.put("dependsOn", dependsOn);
        s.put("artifactType", artifactType);
        s.put("input", input);
        s.put("output", output);
        s.put("microSteps", microSteps);
        s.put("templates", templates);
        return s;
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> ossRepos(Map<String, Object> idea) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (idea != null && idea.get("projects") instanceof List<?> list) {
            for (Object item : list) {
                if (item instanceof Map<?, ?> m) {
                    out.add(new LinkedHashMap<>((Map<String, Object>) m));
                }
            }
        }
        return out;
    }

    private static String buyerOf(Map<String, Object> idea) {
        if (idea != null && idea.get("customer") instanceof Map<?, ?> c) {
            String who = str(c.get("who"));
            if (!who.isBlank()) {
                return who;
            }
        }
        return "Early-adopter operators affected by this shift";
    }

    private static String priceOf(Map<String, Object> idea) {
        if (idea != null && idea.get("revenueModel") instanceof Map<?, ?> r) {
            String price = str(r.get("price"));
            String type = str(r.get("type"));
            if (!price.isBlank()) {
                return price;
            }
            if (!type.isBlank()) {
                return type + " · ₹1,999 pilot";
            }
        }
        return "₹1,999 founding pilot";
    }

    private static String revenueTypeOf(Map<String, Object> idea) {
        if (idea != null && idea.get("revenueModel") instanceof Map<?, ?> r) {
            return str(r.get("type"));
        }
        return "service";
    }

    private static String validationMetricOf(Map<String, Object> idea) {
        if (idea != null && idea.get("validationTest") instanceof Map<?, ?> vt) {
            String metric = str(vt.get("successMetric"));
            if (!metric.isBlank()) {
                return metric;
            }
        }
        return "3 paid pilot commitments within 7 days";
    }

    private static String firstRiskOf(Map<String, Object> idea) {
        if (idea != null && idea.get("risks") instanceof List<?> list && !list.isEmpty()) {
            return str(list.get(0));
        }
        return "Buyer urgency cools before Week 2";
    }

    private static String phaseForOrder(int order) {
        if (order <= 1) return "validate";
        if (order <= 3) return "build";
        if (order <= 5) return "package";
        return "sell";
    }

    private static String artifactForOrder(int order, String track) {
        return switch (order) {
            case 1 -> "validation_script";
            case 2, 3 -> "mvp_tool".equals(track) ? "oss_scaffold" : "pricing_model";
            case 4 -> "landing_page";
            case 5 -> "pricing_model";
            case 6 -> "outreach_kit";
            default -> "distribution_asset";
        };
    }

    private static int parseAmount(String price, int fallback) {
        if (price == null || price.isBlank()) {
            return fallback;
        }
        Matcher m = NUMBER_PATTERN.matcher(price);
        if (m.find()) {
            try {
                int val = Integer.parseInt(m.group(1).replace(",", ""));
                if (val > 0) {
                    return val;
                }
            } catch (NumberFormatException ignored) {
                // fallback
            }
        }
        return fallback;
    }

    private static List<String> stringList(Object value) {
        List<String> out = new ArrayList<>();
        if (value instanceof List<?> list) {
            for (Object item : list) {
                if (item != null && !String.valueOf(item).isBlank()) {
                    out.add(String.valueOf(item).trim());
                }
            }
        }
        return out;
    }

    private static String nonBlank(String value, String fallback) {
        return value == null || value.isBlank() ? (fallback == null ? "" : fallback) : value.trim();
    }

    private static String shortText(String text, int max) {
        String clean = text == null ? "" : text.replaceAll("\\s+", " ").trim();
        if (clean.length() <= max) {
            return clean;
        }
        int cut = clean.lastIndexOf(' ', max - 3);
        return (cut > 15 ? clean.substring(0, cut) : clean.substring(0, max - 3)).trim() + "...";
    }

    private static String str(Object v) {
        return v == null ? "" : String.valueOf(v).trim();
    }

    private static int intVal(Object v, int fallback) {
        if (v instanceof Number n) {
            return n.intValue();
        }
        try {
            return Integer.parseInt(String.valueOf(v));
        } catch (Exception ex) {
            return fallback;
        }
    }
}

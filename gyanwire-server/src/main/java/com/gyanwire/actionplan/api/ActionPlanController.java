package com.gyanwire.actionplan.api;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.actionplan.ActionPlanNdjson;
import com.gyanwire.actionplan.ActionPlanPipeline;
import com.gyanwire.actionplan.ActionPlanStore;
import com.gyanwire.actionplan.StepDeepDiveService;
import com.gyanwire.actionplan.StepDetailService;
import com.gyanwire.auth.security.AuthUserPrincipal;
import com.gyanwire.controller.dto.StandardApiResponse;
import com.gyanwire.research.ResearchException;
import com.gyanwire.usage.UsageService;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.UUID;

@RestController
public class ActionPlanController {

    private static final java.util.Set<String> STEP_PATHS = java.util.Set.of("open_source", "paid", "free", "mix");
    private static final java.util.Set<String> BUSINESS_TRACKS = java.util.Set.of(
            "mvp_tool", "b2b_service", "digital_product", "commerce_offer");
    private static final java.util.Set<String> DISTRIBUTION_FORMATS = java.util.Set.of(
            "linkedin_post", "short_vertical", "youtube_long", "carousel");
    private static final int MAX_SNAPSHOT_BYTES = 16_384;

    private final ActionPlanPipeline pipeline;
    private final ActionPlanStore store;
    private final StepDetailService stepDetails;
    private final StepDeepDiveService stepDeepDive;
    private final ObjectMapper mapper;

    public ActionPlanController(
            ActionPlanPipeline pipeline,
            ActionPlanStore store,
            StepDetailService stepDetails,
            StepDeepDiveService stepDeepDive,
            ObjectMapper mapper
    ) {
        this.pipeline = pipeline;
        this.store = store;
        this.stepDetails = stepDetails;
        this.stepDeepDive = stepDeepDive;
        this.mapper = mapper;
    }

    @PostMapping(value = "/api/action-plans", produces = "application/x-ndjson")
    public void create(
            @Valid @RequestBody CreateRequest body,
            HttpServletRequest request,
            HttpServletResponse response
    ) throws IOException {
        UUID userId = optionalUserId();
        String ipHash = UsageService.hashIp(request.getRemoteAddr());
        Integer budget = body.budgetMinutes();
        boolean demo = Boolean.TRUE.equals(body.demo());
        boolean save = Boolean.TRUE.equals(body.save()) && userId != null;

        response.setStatus(HttpServletResponse.SC_OK);
        response.setContentType("application/x-ndjson");
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setBufferSize(64);
        response.setHeader("X-Accel-Buffering", "no");
        response.setHeader("Cache-Control", "no-cache, no-transform");
        response.setHeader("X-Content-Type-Options", "nosniff");

        boolean isBusinessLaunch = isBusinessLaunchRequest(body);
        if (isBusinessLaunch) {
            validateBusinessRequest(body);
        }
        UUID ideaUuid = parseUuid(body.ideaId());

        ActionPlanNdjson.write(
                response.getOutputStream(),
                mapper,
                sink -> {
                    if (isBusinessLaunch) {
                        pipeline.generateBusinessStream(
                                userId,
                                ipHash,
                                body.newsUrl(),
                                body.title() == null ? "" : body.title(),
                                body.source() == null ? "" : body.source(),
                                body.pastedText(),
                                save,
                                ideaUuid,
                                body.track(),
                                body.budgetHours(),
                                Boolean.TRUE.equals(body.includeDistribution()),
                                body.distributionFormat(),
                                body.ideaTitle(),
                                body.whyNow(),
                                body.ideaSnapshot(),
                                sink);
                    } else {
                        pipeline.generateStream(
                                userId,
                                ipHash,
                                body.newsUrl(),
                                body.title() == null ? "" : body.title(),
                                body.source() == null ? "" : body.source(),
                                budget,
                                body.pastedText(),
                                demo,
                                save,
                                body.format(),
                                body.ideaTitle(),
                                body.whyNow(),
                                sink);
                    }
                },
                () -> {
                    try {
                        response.flushBuffer();
                    } catch (IOException ex) {
                        throw new UncheckedIOException(ex);
                    }
                });
    }

    @GetMapping("/api/action-plans/{id}")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> get(@PathVariable UUID id) {
        UUID userId = optionalUserId();
        Map<String, Object> plan = store.findPlan(id, userId);
        if (plan == null) {
            throw new ResearchException("Plan not found.", "NOT_FOUND", 404);
        }
        return ResponseEntity.ok(StandardApiResponse.success("OK", plan));
    }

    @PatchMapping("/api/action-plans/{id}/steps/{stepKey}")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> toggleStep(
            @PathVariable UUID id,
            @PathVariable String stepKey,
            @RequestBody Map<String, Object> body
    ) {
        UUID userId = requireUser().id();
        boolean done = Boolean.TRUE.equals(body.get("done")) || "true".equalsIgnoreCase(String.valueOf(body.get("done")));
        store.setStepDone(id, userId, stepKey, done);
        Map<String, Object> plan = store.findPlan(id, userId);
        return ResponseEntity.ok(StandardApiResponse.success("Updated.", plan == null ? Map.of("done", done) : plan));
    }

    @GetMapping("/api/action-plans")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> list(
            @RequestParam(name = "mine", defaultValue = "false") boolean mine
    ) {
        if (!mine) {
            return ResponseEntity.ok(StandardApiResponse.success("OK", Map.of("plans", java.util.List.of())));
        }
        UUID userId = requireUser().id();
        return ResponseEntity.ok(StandardApiResponse.success("OK", Map.of("plans", store.listMine(userId))));
    }

    private static UUID optionalUserId() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof AuthUserPrincipal principal) {
            return principal.id();
        }
        return null;
    }

    private static AuthUserPrincipal requireUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof AuthUserPrincipal principal)) {
            throw new ResearchException("Sign in to continue.", "AUTH_UNAUTHORIZED", 401);
        }
        return principal;
    }

    @GetMapping("/api/action-plans/{id}/steps")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> stepDetails(
            @PathVariable UUID id,
            @RequestParam(name = "path", defaultValue = "open_source") String path
    ) {
        String pathNorm = path == null ? "" : path.trim().toLowerCase(java.util.Locale.ROOT);
        if (!STEP_PATHS.contains(pathNorm)) {
            throw new ResearchException("Path must be open_source, paid, free or mix.", "VALIDATION_ERROR", 400);
        }
        UUID userId = optionalUserId();
        Map<String, Object> plan = store.findPlan(id, userId);
        if (plan == null) {
            throw new ResearchException("Plan not found.", "NOT_FOUND", 404);
        }
        return ResponseEntity.ok(StandardApiResponse.success("OK", Map.of(
                "planId", id.toString(),
                "path", pathNorm,
                "steps", stepDetails.buildAll(plan, pathNorm))));
    }

    @GetMapping("/api/action-plans/{id}/steps/{stepKey}")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> stepDetail(
            @PathVariable UUID id,
            @PathVariable String stepKey,
            @RequestParam(name = "path", defaultValue = "open_source") String path
    ) {
        UUID userId = optionalUserId();
        Map<String, Object> plan = store.findPlan(id, userId);
        if (plan == null) {
            throw new ResearchException("Plan not found.", "NOT_FOUND", 404);
        }
        Map<String, Object> detail = stepDetails.build(plan, stepKey, path);
        return ResponseEntity.ok(StandardApiResponse.success("OK", detail));
    }

    @PostMapping("/api/action-plans/{id}/steps/{stepKey}/timing")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> stepTiming(
            @PathVariable UUID id,
            @PathVariable String stepKey,
            @RequestBody Map<String, Object> body
    ) {
        UUID userId = requireUser().id();
        int minutes = body.get("minutes") instanceof Number n ? n.intValue() : -1;
        if (minutes < 0 || minutes > 24 * 60) {
            throw new ResearchException("Send minutes between 0 and 1440.", "VALIDATION_ERROR", 400);
        }
        String toolId = body.get("toolId") == null ? null : String.valueOf(body.get("toolId"));
        store.saveTiming(userId, id, stepKey, toolId, minutes);
        return ResponseEntity.ok(StandardApiResponse.success("Saved.", Map.of(
                "planId", id.toString(),
                "stepKey", stepKey,
                "minutes", minutes)));
    }

    @PostMapping("/api/action-plans/{id}/steps/{stepKey}/deep-dive")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> stepDeepDive(
            @PathVariable UUID id,
            @PathVariable String stepKey,
            @RequestParam(name = "refresh", defaultValue = "false") boolean refresh
    ) {
        UUID userId = optionalUserId();
        Map<String, Object> plan = store.findPlan(id, userId);
        if (plan == null) {
            throw new ResearchException("Plan not found.", "NOT_FOUND", 404);
        }
        Map<String, Object> dossier = stepDeepDive.generate(id, userId, plan, stepKey, refresh);
        return ResponseEntity.ok(StandardApiResponse.success("OK", dossier));
    }

    @GetMapping("/api/action-plans/tools")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> tools(
            @RequestParam(name = "step", required = false) String step,
            @RequestParam(name = "format", required = false) String format
    ) {
        return ResponseEntity.ok(StandardApiResponse.success("OK", Map.of(
                "tools", stepDetails.toolsFor(step, format))));
    }

    private void validateBusinessRequest(CreateRequest body) {
        if (body.track() != null && !body.track().isBlank()) {
            String t = body.track().trim().toLowerCase(java.util.Locale.ROOT);
            if (!BUSINESS_TRACKS.contains(t)) {
                throw new ResearchException("Invalid launch track.", "VALIDATION_ERROR", 400);
            }
        }
        if (body.distributionFormat() != null && !body.distributionFormat().isBlank()) {
            String df = body.distributionFormat().trim().toLowerCase(java.util.Locale.ROOT);
            if (!DISTRIBUTION_FORMATS.contains(df)) {
                throw new ResearchException("Invalid distribution format.", "VALIDATION_ERROR", 400);
            }
        }
        if (body.budgetHours() != null && (body.budgetHours() < 1 || body.budgetHours() > 80)) {
            throw new ResearchException("Budget hours must be between 1 and 80.", "VALIDATION_ERROR", 400);
        }
        if (body.ideaSnapshot() != null && !body.ideaSnapshot().isEmpty()) {
            try {
                int len = mapper.writeValueAsBytes(body.ideaSnapshot()).length;
                if (len > MAX_SNAPSHOT_BYTES) {
                    throw new ResearchException("Idea snapshot exceeds size limit.", "VALIDATION_ERROR", 400);
                }
            } catch (ResearchException ex) {
                throw ex;
            } catch (Exception ex) {
                throw new ResearchException("Invalid idea snapshot.", "VALIDATION_ERROR", 400);
            }
        }
    }

    private static boolean isBusinessLaunchRequest(CreateRequest body) {
        if (body == null) return false;
        if ("business_launch".equalsIgnoreCase(body.type())) return true;
        if (body.track() != null && !body.track().isBlank()) return true;
        if (body.ideaId() != null && !body.ideaId().isBlank()) return true;
        return body.ideaSnapshot() != null && !body.ideaSnapshot().isEmpty();
    }

    private static UUID parseUuid(String raw) {
        if (raw == null || raw.isBlank()) return null;
        try {
            return UUID.fromString(raw.trim());
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }

    public record CreateRequest(
            @NotBlank String newsUrl,
            String title,
            String source,
            String type,
            Integer budgetMinutes,
            String pastedText,
            Boolean demo,
            Boolean save,
            String format,
            String ideaTitle,
            String whyNow,
            String ideaId,
            String track,
            Integer budgetHours,
            Boolean includeDistribution,
            String distributionFormat,
            Map<String, Object> ideaSnapshot
    ) {
    }
}

package com.gyanwire.ideas;

import com.gyanwire.auth.security.AuthUserPrincipal;
import com.gyanwire.controller.dto.StandardApiResponse;
import com.gyanwire.research.ResearchException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.UUID;

@RestController
public class IdeaCollectionController {

    private final IdeaCollectionService collections;

    public IdeaCollectionController(IdeaCollectionService collections) {
        this.collections = collections;
    }

    @GetMapping("/api/idea-collections")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> list() {
        return ResponseEntity.ok(StandardApiResponse.success("OK", collections.list(requireUser())));
    }

    @PostMapping("/api/idea-collections")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> create(@Valid @RequestBody CreateRequest body) {
        Map<String, Object> data = collections.create(
                requireUser(),
                body.url(),
                body.title(),
                body.industry(),
                body.signalType(),
                body.why(),
                body.source());
        String message = Boolean.TRUE.equals(data.get("created"))
                ? "Collection started."
                : "Already in my ideas.";
        return ResponseEntity.ok(StandardApiResponse.success(message, data));
    }

    @GetMapping("/api/idea-collections/{id}")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> get(@PathVariable UUID id) {
        return ResponseEntity.ok(StandardApiResponse.success("OK", collections.get(requireUser(), id)));
    }

    @DeleteMapping("/api/idea-collections/{id}")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> delete(@PathVariable UUID id) {
        return ResponseEntity.ok(StandardApiResponse.success("Removed.", collections.delete(requireUser(), id)));
    }

    private static UUID requireUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof AuthUserPrincipal principal)) {
            throw new ResearchException("Sign in to continue.", "AUTH_UNAUTHORIZED", 401);
        }
        return principal.id();
    }

    public record CreateRequest(
            @NotBlank @Size(max = 2000) String url,
            @Size(max = 300) String title,
            @Size(max = 80) String industry,
            @Size(max = 40) String signalType,
            @Size(max = 500) String why,
            @Size(max = 120) String source
    ) {
    }
}

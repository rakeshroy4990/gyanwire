package com.gyanwire.plans;

import com.gyanwire.auth.security.AuthUserPrincipal;
import com.gyanwire.controller.dto.StandardApiResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.Map;
import java.util.UUID;

@RestController
public class StoryBriefController {

    private final StoryBriefService briefs;

    public StoryBriefController(StoryBriefService briefs) {
        this.briefs = briefs;
    }

    @PostMapping("/api/story-briefs")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> open(@Valid @RequestBody OpenRequest body) {
        UUID ideaId = null;
        if (body.ideaId() != null && !body.ideaId().isBlank()) {
            try {
                ideaId = UUID.fromString(body.ideaId().trim());
            } catch (IllegalArgumentException ex) {
                ideaId = null;
            }
        }
        Map<String, Object> data = briefs.open(currentUserId(), ideaId, body.headline());
        String message = "ready".equals(data.get("status"))
                ? "OK"
                : "Couldn't find other pages for this headline.";
        return ResponseEntity.ok(StandardApiResponse.success(message, data));
    }

    private static UUID currentUserId() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof AuthUserPrincipal principal) {
            return principal.id();
        }
        return null;
    }

    public record OpenRequest(
            @NotBlank @Size(max = 300) String headline,
            String ideaId
    ) {
    }
}

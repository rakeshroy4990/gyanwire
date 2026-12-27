package com.gyanwire.tickertape;

import com.gyanwire.auth.security.AuthUserPrincipal;
import com.gyanwire.controller.dto.StandardApiResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Validated
@RestController
public class TickertapeMcpController {

    private final TickertapeMcpService tickertape;
    private final HoldingBriefService briefs;

    public TickertapeMcpController(TickertapeMcpService tickertape, HoldingBriefService briefs) {
        this.tickertape = tickertape;
        this.briefs = briefs;
    }

    public record BriefRequest(
            @NotEmpty @Size(max = 100)
            List<@NotBlank @Pattern(regexp = "^[A-Za-z0-9][A-Za-z0-9.\\-]{0,14}$") String> symbols,
            boolean cachedOnly
    ) {}

    @GetMapping("/api/integrations/tickertape/status")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> status() {
        return ResponseEntity.ok(StandardApiResponse.success("OK", tickertape.status(currentUser())));
    }

    @PostMapping("/api/integrations/tickertape/connect")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> connect() {
        return ResponseEntity.ok(StandardApiResponse.success("OK", tickertape.start(currentUser())));
    }

    @GetMapping("/api/integrations/tickertape/callback")
    public void callback(
            @RequestParam(required = false) String code,
            @RequestParam(required = false) String state,
            @RequestParam(name = "error", required = false) String error,
            HttpServletResponse response
    ) throws IOException {
        response.sendRedirect(tickertape.finish(code, state, error));
    }

    @GetMapping("/api/integrations/tickertape/data")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> data() {
        return ResponseEntity.ok(StandardApiResponse.success("OK", tickertape.saved(currentUser())));
    }

    @PostMapping("/api/integrations/tickertape/refresh")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> refresh() {
        return ResponseEntity.ok(StandardApiResponse.success("OK", tickertape.data(currentUser(), null)));
    }

    @PostMapping("/api/integrations/tickertape/brief")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> brief(@Valid @RequestBody BriefRequest body) {
        var result = body.cachedOnly() ? briefs.lookupSaved(currentUser(), body.symbols())
                : briefs.lookup(currentUser(), body.symbols());
        return ResponseEntity.ok(StandardApiResponse.success("OK", result));
    }

    @PostMapping("/api/integrations/tickertape/disconnect")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> disconnect() {
        tickertape.disconnect(currentUser());
        return ResponseEntity.ok(StandardApiResponse.success("Disconnected.", Map.of("connected", false)));
    }

    private static UUID currentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof AuthUserPrincipal principal) {
            return principal.id();
        }
        return null;
    }
}

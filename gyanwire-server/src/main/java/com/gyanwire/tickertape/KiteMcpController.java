package com.gyanwire.tickertape;

import com.gyanwire.auth.security.AuthUserPrincipal;
import com.gyanwire.controller.dto.StandardApiResponse;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.util.Map;
import java.util.UUID;

@RestController
public class KiteMcpController {

    private final KiteMcpService kite;

    public KiteMcpController(KiteMcpService kite) {
        this.kite = kite;
    }

    @GetMapping("/api/integrations/kite/status")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> status() {
        return ResponseEntity.ok(StandardApiResponse.success("OK", kite.status(currentUser())));
    }

    @PostMapping("/api/integrations/kite/connect")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> connect() {
        return ResponseEntity.ok(StandardApiResponse.success("OK", kite.start(currentUser())));
    }

    @GetMapping("/api/integrations/kite/callback")
    public void callback(
            @RequestParam(required = false) String code,
            @RequestParam(required = false) String state,
            @RequestParam(name = "error", required = false) String error,
            HttpServletResponse response
    ) throws IOException {
        response.sendRedirect(kite.finish(code, state, error));
    }

    @GetMapping("/api/integrations/kite/data")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> data() {
        return ResponseEntity.ok(StandardApiResponse.success("OK", kite.saved(currentUser())));
    }

    @PostMapping("/api/integrations/kite/refresh")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> refresh() {
        return ResponseEntity.ok(StandardApiResponse.success("OK", kite.data(currentUser())));
    }

    @PostMapping("/api/integrations/kite/disconnect")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> disconnect() {
        kite.disconnect(currentUser());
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

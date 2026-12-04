package com.gyanwire.tickertape;

import com.gyanwire.auth.security.AuthUserPrincipal;
import com.gyanwire.controller.dto.StandardApiResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import jakarta.servlet.http.HttpServletResponse;

import java.io.IOException;
import java.util.Map;
import java.util.UUID;

@Validated
@RestController
public class TickertapeMcpController {

    private final TickertapeMcpService tickertape;

    public TickertapeMcpController(TickertapeMcpService tickertape) {
        this.tickertape = tickertape;
    }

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

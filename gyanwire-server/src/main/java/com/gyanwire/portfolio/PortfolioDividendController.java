package com.gyanwire.portfolio;

import com.gyanwire.auth.security.AuthUserPrincipal;
import com.gyanwire.controller.dto.StandardApiResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.UUID;

@RestController
public class PortfolioDividendController {

    private final PortfolioDividendService dividends;

    public PortfolioDividendController(PortfolioDividendService dividends) {
        this.dividends = dividends;
    }

    @GetMapping("/api/portfolio/dividends")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> load(@RequestParam String broker) {
        try {
            return ResponseEntity.ok(StandardApiResponse.success("OK", dividends.load(currentUser(), broker)));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(StandardApiResponse.error(ex.getMessage(), "VALIDATION_ERROR"));
        }
    }

    @PutMapping("/api/portfolio/dividends")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> save(
            @RequestParam String broker,
            @RequestBody(required = false) Map<String, Object> body
    ) {
        try {
            return ResponseEntity.ok(StandardApiResponse.success("OK", dividends.save(currentUser(), broker, body)));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(StandardApiResponse.error(ex.getMessage(), "VALIDATION_ERROR"));
        }
    }

    private static UUID currentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof AuthUserPrincipal principal) {
            return principal.id();
        }
        return null;
    }
}

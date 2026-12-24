package com.gyanwire.tickertape;

import com.gyanwire.auth.security.AuthUserPrincipal;
import com.gyanwire.controller.dto.StandardApiResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import com.gyanwire.research.ResearchException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.constraints.Pattern;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

@Validated
@RestController
public class ShareHistoryController {

    private static final String SYMBOL = "^[A-Za-z0-9][A-Za-z0-9.\\-]{0,14}$";

    private final ShareHistoryService history;

    public ShareHistoryController(ShareHistoryService history) {
        this.history = history;
    }

    @GetMapping("/api/integrations/kite/history")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> kiteHistory() {
        return ok(history.list(currentUser(), "kite", null));
    }

    @GetMapping("/api/integrations/kite/history/{symbol}")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> kiteShareHistory(
            @PathVariable @Pattern(regexp = SYMBOL) String symbol,
            HttpServletRequest request
    ) {
        rejectRawSymbol(request);
        return ok(history.list(currentUser(), "kite", symbol));
    }

    @GetMapping("/api/integrations/tickertape/history")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> tickertapeHistory() {
        return ok(history.list(currentUser(), "tickertape", null));
    }

    @GetMapping("/api/integrations/tickertape/history/{symbol}")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> tickertapeShareHistory(
            @PathVariable @Pattern(regexp = SYMBOL) String symbol,
            HttpServletRequest request
    ) {
        rejectRawSymbol(request);
        return ok(history.list(currentUser(), "tickertape", symbol));
    }

    private static void rejectRawSymbol(HttpServletRequest request) {
        String uri = request == null ? "" : String.valueOf(request.getRequestURI());
        int slash = uri.lastIndexOf('/');
        String raw = slash < 0 ? uri : uri.substring(slash + 1);
        if (!raw.matches(SYMBOL)) {
            throw new ResearchException("Send a valid share symbol.", "VALIDATION_ERROR", 400);
        }
    }

    private static ResponseEntity<StandardApiResponse<Map<String, Object>>> ok(java.util.List<Map<String, Object>> events) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("events", events);
        return ResponseEntity.ok(StandardApiResponse.success("OK", body));
    }

    private static UUID currentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof AuthUserPrincipal principal) {
            return principal.id();
        }
        return null;
    }
}

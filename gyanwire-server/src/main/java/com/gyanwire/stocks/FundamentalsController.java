package com.gyanwire.stocks;

import com.gyanwire.controller.dto.StandardApiResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
public class FundamentalsController {

    private final FundamentalsService fundamentals;

    public FundamentalsController(FundamentalsService fundamentals) {
        this.fundamentals = fundamentals;
    }

    @GetMapping("/api/stocks/fundamentals")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> get(@RequestParam String symbol) {
        try {
            return ResponseEntity.ok(StandardApiResponse.success("OK", fundamentals.fundamentals(symbol)));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(
                    StandardApiResponse.error(ex.getMessage(), "VALIDATION_ERROR"));
        } catch (IllegalStateException ex) {
            return ResponseEntity.status(502).body(
                    StandardApiResponse.error(ex.getMessage(), "PROVIDER_ERROR"));
        }
    }
}

package com.gyanwire.stocks;

import com.gyanwire.controller.dto.StandardApiResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
public class StockInsightController {

    private final StockInsightService insights;

    public StockInsightController(StockInsightService insights) {
        this.insights = insights;
    }

    @GetMapping("/api/stocks/{symbol}/insight")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> insight(@PathVariable String symbol) {
        try {
            return ResponseEntity.ok(StandardApiResponse.success("OK", insights.insight(symbol)));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(
                    StandardApiResponse.error(ex.getMessage(), "VALIDATION_ERROR"));
        }
    }
}

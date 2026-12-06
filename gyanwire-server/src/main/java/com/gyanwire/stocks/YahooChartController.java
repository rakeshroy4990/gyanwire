package com.gyanwire.stocks;

import com.gyanwire.controller.dto.StandardApiResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
public class YahooChartController {

    private final YahooChartService charts;

    public YahooChartController(YahooChartService charts) {
        this.charts = charts;
    }

    @GetMapping("/api/stocks/chart")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> chart(
            @RequestParam String symbol,
            @RequestParam(defaultValue = "260") int days
    ) {
        try {
            List<Map<String, Object>> bars = charts.bars(symbol, days);
            return ResponseEntity.ok(StandardApiResponse.success("OK", Map.of(
                    "symbol", charts.normalizeSymbol(symbol),
                    "bars", bars
            )));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(
                    StandardApiResponse.error(ex.getMessage(), "VALIDATION_ERROR"));
        } catch (IllegalStateException ex) {
            return ResponseEntity.status(502).body(
                    StandardApiResponse.error(ex.getMessage(), "PROVIDER_ERROR"));
        }
    }
}

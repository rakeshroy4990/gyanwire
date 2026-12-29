package com.gyanwire.stocks;

import com.gyanwire.controller.dto.StandardApiResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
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
            YahooChartService.ChartRead read = charts.bars(symbol, days);
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("symbol", charts.normalizeSymbol(symbol));
            body.put("bars", read.bars());
            body.put("fromCache", read.fromCache());
            return ResponseEntity.ok(StandardApiResponse.success("OK", body));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(
                    StandardApiResponse.error(ex.getMessage(), "VALIDATION_ERROR"));
        } catch (IllegalStateException ex) {
            return ResponseEntity.status(502).body(
                    StandardApiResponse.error(ex.getMessage(), "PROVIDER_ERROR"));
        }
    }

    @GetMapping("/api/stocks/quote")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> quote(@RequestParam String symbol,
            @RequestParam(defaultValue = "false") boolean exactTrailing) {
        try {
            String normalized = charts.normalizeSymbol(symbol);
            String bare = normalized.replaceFirst("\\.(NS|BO)$", "");
            Map<String, Object> quote = new LinkedHashMap<>(exactTrailing ? charts.trailingDividendQuote(symbol) : charts.quote(symbol));
            quote.put("symbol", bare);
            return ResponseEntity.ok(StandardApiResponse.success("OK", quote));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(
                    StandardApiResponse.error(ex.getMessage(), "VALIDATION_ERROR"));
        } catch (IllegalStateException ex) {
            return ResponseEntity.status(502).body(
                    StandardApiResponse.error(ex.getMessage(), "PROVIDER_ERROR"));
        }
    }
}

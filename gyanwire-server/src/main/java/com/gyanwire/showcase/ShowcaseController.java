package com.gyanwire.showcase;

import com.gyanwire.controller.dto.StandardApiResponse;
import com.gyanwire.research.ResearchException;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Duration;
import java.util.List;
import java.util.Map;

@RestController
public class ShowcaseController {

    private final ShowcaseService showcase;

    public ShowcaseController(ShowcaseService showcase) {
        this.showcase = showcase;
    }

    @GetMapping("/api/public/showcase")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> showcase(
            @RequestParam(value = "limit", defaultValue = "3") int limit
    ) {
        if (limit < 1 || limit > ShowcaseService.MAX_ITEMS) {
            throw new ResearchException("limit must be between 1 and " + ShowcaseService.MAX_ITEMS + ".",
                    "VALIDATION_ERROR", 400);
        }
        List<Map<String, Object>> items = showcase.showcase(limit);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(Duration.ofMinutes(5)).cachePublic())
                .body(StandardApiResponse.success("Showcase.", Map.of("items", items)));
    }
}

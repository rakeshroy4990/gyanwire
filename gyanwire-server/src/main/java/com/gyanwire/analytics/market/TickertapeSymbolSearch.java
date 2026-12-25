package com.gyanwire.analytics.market;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.tickertape.BriefJsonClient;
import org.springframework.stereotype.Component;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Existing Tickertape stock search, used only when the NSE catalog has no match. */
@Component
public class TickertapeSymbolSearch implements SymbolResolveService.Tickertape {

    public record Hit(String symbol, String companyName, String exchange) {}

    private final BriefJsonClient pages;
    private final ObjectMapper mapper;

    public TickertapeSymbolSearch(BriefJsonClient pages, ObjectMapper mapper) {
        this.pages = pages;
        this.mapper = mapper;
    }

    @Override
    public List<Hit> search(String text) {
        if (text == null || text.isBlank()) {
            return List.of();
        }
        try {
            String url = "https://api.tickertape.in/stocks/search?text="
                    + URLEncoder.encode(text.trim(), StandardCharsets.UTF_8);
            String body = pages.get(url);
            if (body == null || body.isBlank()) {
                return List.of();
            }
            JsonNode root = mapper.readTree(body);
            if (!root.path("success").asBoolean(false)) {
                return List.of();
            }
            JsonNode results = root.path("data").path("searchResults");
            if (!results.isArray()) {
                return List.of();
            }
            List<Hit> hits = new ArrayList<>();
            for (JsonNode row : results) {
                JsonNode info = row.path("stock").path("info");
                String ticker = info.path("ticker").asText("").trim().toUpperCase(Locale.ROOT);
                String name = info.path("name").asText("").trim();
                String exchange = info.path("exchange").asText("NSE").trim().toUpperCase(Locale.ROOT);
                if (ticker.isBlank()) {
                    continue;
                }
                if (!exchange.isBlank() && !exchange.equals("NSE") && !exchange.equals("BSE")) {
                    continue;
                }
                hits.add(new Hit(ticker, name.isBlank() ? ticker : name, exchange.isBlank() ? "NSE" : exchange));
                if (hits.size() == 5) {
                    break;
                }
            }
            return hits;
        } catch (Exception ex) {
            return List.of();
        }
    }
}

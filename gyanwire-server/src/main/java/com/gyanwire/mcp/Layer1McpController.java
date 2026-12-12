package com.gyanwire.mcp;

import com.gyanwire.controller.dto.StandardApiResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Exposes live operational status for Layer 1 Commercial-Safe Open-Source MCP & Intelligence engines
 * so /mcp (McpServersPage.vue) displays license provenance and active transport mode.
 */
@RestController
public class Layer1McpController {

    private final McpStreamableClient mcp;
    private final String gatewayUrl;
    private final String gatewayToken;
    private final String arxivUrl;
    private final String pubmedUrl;
    private final String trendPulseUrl;
    private final String playwrightUrl;
    private final String excalidrawUrl;

    public Layer1McpController(
            McpStreamableClient mcp,
            @Value("${app.mcp.gateway-url:}") String gatewayUrl,
            @Value("${app.mcp.gateway-token:}") String gatewayToken,
            @Value("${app.mcp.arxiv-url:}") String arxivUrl,
            @Value("${app.mcp.pubmed-url:}") String pubmedUrl,
            @Value("${app.mcp.trend-pulse-url:}") String trendPulseUrl,
            @Value("${app.mcp.playwright-url:}") String playwrightUrl,
            @Value("${app.mcp.excalidraw-url:}") String excalidrawUrl
    ) {
        this.mcp = mcp;
        this.gatewayUrl = clean(gatewayUrl);
        this.gatewayToken = clean(gatewayToken);
        this.arxivUrl = clean(arxivUrl);
        this.pubmedUrl = clean(pubmedUrl);
        this.trendPulseUrl = clean(trendPulseUrl);
        this.playwrightUrl = clean(playwrightUrl);
        this.excalidrawUrl = clean(excalidrawUrl);
    }

    @GetMapping("/api/mcp/layer1/status")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> status() {
        List<Map<String, Object>> servers = new ArrayList<>();
        servers.add(entry(
                "arxiv", "arXiv Research Grounding", "Apache-2.0",
                "Stage 1 & 4", "https://github.com/blazickjp/arxiv-mcp-server",
                resolveMode(arxivUrl, "builtin_api"),
                "CC0 preprint metadata for AI, Space, IT, and Education stories.",
                "AI, Space, IT, and Education ideas need peer-adjacent proof—not an LLM inventing papers.",
                "Clickable arXiv preprint citations in Idea Studio and in the Buyer Proof deep-dive, under a commercial-safe CC0/Apache stack."));
        servers.add(entry(
                "pubmed", "PubMed Clinical Grounding", "Apache-2.0",
                "Stage 1 & 4", "https://github.com/cyanheads/pubmed-mcp-server",
                resolveMode(pubmedUrl, "builtin_api"),
                "US Govt public-domain biomedical literature via NCBI E-utilities.",
                "Health and clinical stories need public-domain literature so biomedical angles stay citeable and ToS-safe.",
                "PubMed / NCBI grounding in Stage 1–4 proof surfaces whenever a story warrants clinical evidence."));
        servers.add(entry(
                "trend-pulse", "Commercial-Safe Demand Pulse", "MIT",
                "Stage 2", "https://github.com/claude-world/trend-pulse",
                resolveMode(trendPulseUrl, "builtin_api"),
                "HN Algolia, Stack Overflow, Wikipedia, npm & PyPI trend lifecycle.",
                "Demand scores should reflect real public discussion and package adoption—not assumed market size.",
                "Live Demand Pulse plus a Trend Lifecycle badge (Rising / Steady / Early) on Idea Studio cards and plan deep-dives."));
        servers.add(entry(
                "playwright", "Playwright Public Pricing Audit", "Apache-2.0",
                "Stage 2 & 4", "https://github.com/microsoft/playwright-mcp",
                resolveMode(playwrightUrl, "optional_sidecar"),
                "Optional Docker sidecar for live public competitor pricing snapshots.",
                "Enable when you want Pricing & Competitors to use live public pages instead of static price anchors.",
                "Optional live competitor pricing snapshots for deep-dives and Blueprint pricing work—no scraped market-data feeds."));
        servers.add(entry(
                "excalidraw", "Excalidraw Whiteboard Studio", "MIT",
                "Stage 4", "https://github.com/yctimlin/mcp_excalidraw",
                resolveMode(excalidrawUrl, "builtin_client"),
                "Exports editable .excalidraw architecture boards from every Blueprint.",
                "Architecture should leave Gyanwire as something you can keep editing with your team.",
                "One-click editable .excalidraw boards from every Blueprint and inside the Starter Kit zip."));
        servers.add(entry(
                "pptx-studio", "Pitch Deck Exporter (PptxGenJS)", "MIT",
                "Stage 4", "https://github.com/gitbrent/PptxGenJS",
                "builtin_client",
                "1-click 7-slide editable PowerPoint (.pptx) deck per Week-1 Blueprint.",
                "Co-founders and early buyers need a deck, not a wall of plan text.",
                "A 7-slide editable .pptx pitch deck generated from each Week-1 Blueprint in one click."));
        servers.add(entry(
                "context-forge", "IBM ContextForge MCP Gateway", "Apache-2.0",
                "Gateway", "https://github.com/IBM/mcp-context-forge",
                resolveMode(gatewayUrl, "optional_sidecar"),
                "Optional governed MCP proxy (--profile intelligence) with rate limits & audit.",
                "Optional MCP sidecars should not hit the open internet ungoverned in production.",
                "A rate-limited, auditable MCP proxy for the intelligence profile—license-safe ops without changing product UX."));

        return ResponseEntity.ok(StandardApiResponse.success("OK", Map.of(
                "commercialSafe", true,
                "servers", servers)));
    }

    private String resolveMode(String url, String fallbackMode) {
        if (mcp != null && mcp.isConfigured(url)) {
            return mcp.isHealthy(url, gatewayToken) ? "mcp_connected" : "mcp_offline_fallback";
        }
        return fallbackMode;
    }

    private static Map<String, Object> entry(
            String id, String title, String license, String stage,
            String repoUrl, String mode, String description,
            String why, String gains
    ) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", id);
        m.put("title", title);
        m.put("license", license);
        m.put("commercialSafe", true);
        m.put("stage", stage);
        m.put("repoUrl", repoUrl);
        m.put("mode", mode);
        m.put("description", description);
        m.put("why", why);
        m.put("gains", gains);
        return m;
    }

    private static String clean(String v) {
        return v == null ? "" : v.trim();
    }
}

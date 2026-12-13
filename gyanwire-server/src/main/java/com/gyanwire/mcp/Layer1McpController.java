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

    public Layer1McpController(
            McpStreamableClient mcp,
            @Value("${app.mcp.gateway-url:}") String gatewayUrl,
            @Value("${app.mcp.gateway-token:}") String gatewayToken,
            @Value("${app.mcp.arxiv-url:}") String arxivUrl,
            @Value("${app.mcp.pubmed-url:}") String pubmedUrl,
            @Value("${app.mcp.trend-pulse-url:}") String trendPulseUrl,
            @Value("${app.mcp.playwright-url:}") String playwrightUrl,
            @Value("${app.mcp.excalidraw-url:}") String ignoredExcalidrawUrl
    ) {
        this.mcp = mcp;
        this.gatewayUrl = clean(gatewayUrl);
        this.gatewayToken = clean(gatewayToken);
        this.arxivUrl = clean(arxivUrl);
        this.pubmedUrl = clean(pubmedUrl);
        this.trendPulseUrl = clean(trendPulseUrl);
        this.playwrightUrl = clean(playwrightUrl);
        // Excalidraw export is browser-side (starterKitExport); URL is accepted for env compatibility only.
    }

    @GetMapping("/api/mcp/layer1/status")
    public ResponseEntity<StandardApiResponse<Map<String, Object>>> status() {
        List<Map<String, Object>> servers = new ArrayList<>();
        servers.add(entry(
                "arxiv", "arXiv Research Grounding", "Apache-2.0",
                "Stage 2 & 3", "https://github.com/blazickjp/arxiv-mcp-server",
                resolveMode(arxivUrl, "builtin_api"), "matters",
                "Built-in arXiv API by default; optional Apache-2.0 MCP if you set MCP_ARXIV_URL.",
                "AI, Space, IT, and Education ideas need real preprint citations—not invented papers.",
                "Clickable arXiv links in Idea Studio (Story Panel) and Buyer Proof deep-dives.",
                "Optional MCP repo"));
        servers.add(entry(
                "pubmed", "PubMed Clinical Grounding", "Apache-2.0",
                "Stage 2 & 3", "https://github.com/cyanheads/pubmed-mcp-server",
                resolveMode(pubmedUrl, "builtin_api"), "matters",
                "Built-in NCBI E-utilities by default; optional Apache-2.0 MCP if you set MCP_PUBMED_URL.",
                "Health stories need citeable public-domain literature so clinical angles stay grounded.",
                "PubMed / NCBI links in Idea Studio and Buyer Proof when the story warrants them.",
                "Optional MCP repo"));
        servers.add(entry(
                "trend-pulse", "Commercial-Safe Demand Pulse", "MIT",
                "Stage 2 & 3", "https://github.com/claude-world/trend-pulse",
                resolveMode(trendPulseUrl, "builtin_api"), "matters",
                "Built-in HN Algolia, Stack Overflow, Wikipedia, and npm. Optional MCP can add more public sources.",
                "Demand scores should reflect real public discussion and package adoption—not assumed market size.",
                "Live Demand Pulse and Trend Lifecycle (Rising wave / Steady demand / Early window) in Idea Studio and plan deep-dives.",
                "Optional MCP repo"));
        servers.add(entry(
                "playwright", "Playwright Public Pricing Audit", "Apache-2.0",
                "Not wired yet", "https://github.com/microsoft/playwright-mcp",
                optionalSidecarMode(), "enable",
                "Optional Docker sidecar (`--profile intelligence`). Product screens do not call it yet.",
                "Enable only if you are preparing the sidecar for a future live-pricing hook.",
                "Sidecar can run today; Pricing & Competitors still uses static anchors until that wiring ships.",
                "Sidecar repo"));
        servers.add(entry(
                "excalidraw", "Excalidraw Whiteboard Studio", "MIT",
                "Stage 4", "https://github.com/excalidraw/excalidraw",
                "builtin_client", "matters",
                "Browser-side export using the Excalidraw file format—not a live MCP connection.",
                "Architecture should leave Gyanwire as something you can keep editing with your team.",
                "One-click .excalidraw boards from Blueprint and inside the Starter Kit zip.",
                "Format / library"));
        servers.add(entry(
                "pptx-studio", "Pitch Deck Exporter (PptxGenJS)", "MIT",
                "Stage 4", "https://github.com/gitbrent/PptxGenJS",
                "builtin_client", "matters",
                "Browser-side PptxGenJS export—not a live MCP connection.",
                "Co-founders and early buyers need a deck, not a wall of plan text.",
                "A 7-slide editable .pptx from each Week-1 Blueprint in one click.",
                "Library"));
        servers.add(entry(
                "context-forge", "IBM ContextForge MCP Gateway", "Apache-2.0",
                "Optional ops", "https://github.com/IBM/mcp-context-forge",
                optionalSidecarMode(), "enable",
                "Optional standalone MCP gateway you can run with `--profile intelligence`.",
                "Enable when you want a self-hosted place to register and govern MCP servers yourself.",
                "Gateway process and health probe only—Gyanwire does not route Layer 1 calls through it today.",
                "Gateway repo"));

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

    /**
     * Optional sidecars that are not on the product request path.
     * Always report optional_sidecar — never mcp_connected / mcp_offline_fallback,
     * which would imply the app routes through them or has a fallback path.
     */
    private static String optionalSidecarMode() {
        return "optional_sidecar";
    }

    private static Map<String, Object> entry(
            String id, String title, String license, String stage,
            String repoUrl, String mode, String whyKind, String description,
            String why, String gains, String repoLabel
    ) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", id);
        m.put("title", title);
        m.put("license", license);
        m.put("commercialSafe", true);
        m.put("stage", stage);
        m.put("repoUrl", repoUrl);
        m.put("repoLabel", repoLabel);
        m.put("mode", mode);
        m.put("whyKind", whyKind);
        m.put("description", description);
        m.put("why", why);
        m.put("gains", gains);
        return m;
    }

    private static String clean(String v) {
        return v == null ? "" : v.trim();
    }
}

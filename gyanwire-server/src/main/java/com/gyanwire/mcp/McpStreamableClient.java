package com.gyanwire.mcp;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Lightweight, commercial-safe JSON-RPC 2.0 Streamable HTTP MCP client for operator-configured
 * open-source MCP servers (e.g., IBM ContextForge, arxiv-mcp-server, pubmed-mcp-server,
 * trend-pulse, playwright-mcp). Supports both JSON and SSE Streamable HTTP replies.
 */
@Component
public class McpStreamableClient {

    private static final int DEFAULT_TIMEOUT_MS = 3_000;
    private static final int HEALTH_TIMEOUT_MS = 1_200;

    private final ObjectMapper mapper;
    private final HttpClient http;
    private final AtomicLong seq = new AtomicLong(1);

    public McpStreamableClient(ObjectMapper mapper) {
        this.mapper = mapper;
        this.http = HttpClient.newBuilder()
                .connectTimeout(Duration.ofMillis(1_500))
                .followRedirects(HttpClient.Redirect.NORMAL)
                .build();
    }

    public boolean isConfigured(String endpointUrl) {
        return parseValidUri(endpointUrl) != null;
    }

    public boolean isHealthy(String endpointUrl, String bearerToken) {
        return listTools(endpointUrl, bearerToken, HEALTH_TIMEOUT_MS).isPresent();
    }

    public Optional<JsonNode> listTools(String endpointUrl, String bearerToken, int timeoutMs) {
        return rpc(endpointUrl, bearerToken, "tools/list", Map.of(), timeoutMs);
    }

    public Optional<JsonNode> callTool(
            String endpointUrl,
            String bearerToken,
            String toolName,
            Map<String, Object> arguments,
            int timeoutMs
    ) {
        if (toolName == null || toolName.isBlank()) {
            return Optional.empty();
        }
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("name", toolName.trim());
        params.put("arguments", arguments == null ? Map.of() : arguments);
        Optional<JsonNode> result = rpc(endpointUrl, bearerToken, "tools/call", params,
                timeoutMs > 0 ? timeoutMs : DEFAULT_TIMEOUT_MS);
        if (result.isEmpty()) {
            return Optional.empty();
        }
        JsonNode node = result.get();
        if (node.path("isError").asBoolean(false)) {
            return Optional.empty();
        }
        if (node.has("structuredContent") && !node.get("structuredContent").isNull()) {
            return Optional.of(node.get("structuredContent"));
        }
        if (node.has("structured") && !node.get("structured").isNull()) {
            return Optional.of(node.get("structured"));
        }
        JsonNode content = node.path("content");
        if (content.isArray() && !content.isEmpty()) {
            String text = content.get(0).path("text").asText("");
            if (!text.isBlank()) {
                try {
                    return Optional.of(mapper.readTree(text));
                } catch (Exception ignored) {
                    return Optional.of(node);
                }
            }
        }
        return Optional.of(node);
    }

    private Optional<JsonNode> rpc(
            String endpointUrl,
            String bearerToken,
            String method,
            Map<String, Object> params,
            int timeoutMs
    ) {
        URI uri = parseValidUri(endpointUrl);
        if (uri == null) {
            return Optional.empty();
        }
        try {
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("jsonrpc", "2.0");
            payload.put("id", seq.getAndIncrement());
            payload.put("method", method);
            payload.put("params", params == null ? Map.of() : params);

            HttpRequest.Builder req = HttpRequest.newBuilder(uri)
                    .timeout(Duration.ofMillis(Math.max(400, Math.min(timeoutMs, 10_000))))
                    .header("Content-Type", "application/json")
                    .header("Accept", "application/json, text/event-stream")
                    .header("User-Agent", "GyanwireMcpClient/1.0")
                    .POST(HttpRequest.BodyPublishers.ofString(
                            mapper.writeValueAsString(payload), StandardCharsets.UTF_8));
            if (bearerToken != null && !bearerToken.isBlank()) {
                req.header("Authorization", "Bearer " + bearerToken.trim());
            }

            HttpResponse<String> resp = http.send(req.build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (resp.statusCode() < 200 || resp.statusCode() >= 300 || resp.body() == null || resp.body().isBlank()) {
                return Optional.empty();
            }
            JsonNode root = parseJsonOrSse(resp.body());
            if (root == null || root.has("error") && !root.get("error").isNull()) {
                return Optional.empty();
            }
            JsonNode result = root.get("result");
            return result == null || result.isNull() ? Optional.empty() : Optional.of(result);
        } catch (Exception ignored) {
            return Optional.empty();
        }
    }

    JsonNode parseJsonOrSse(String body) {
        String trimmed = body == null ? "" : body.trim();
        if (trimmed.isEmpty()) {
            return null;
        }
        if (trimmed.startsWith("{")) {
            try {
                return mapper.readTree(trimmed);
            } catch (Exception ignored) {
                return null;
            }
        }
        JsonNode last = null;
        for (String line : trimmed.split("\\r?\\n")) {
            if (line.startsWith("data:")) {
                String json = line.substring(5).trim();
                if (!json.isEmpty() && !"[DONE]".equals(json)) {
                    try {
                        last = mapper.readTree(json);
                    } catch (Exception ignored) {
                        // skip non-JSON SSE heartbeat frames
                    }
                }
            }
        }
        return last;
    }

    private static URI parseValidUri(String endpointUrl) {
        if (endpointUrl == null || endpointUrl.isBlank()) {
            return null;
        }
        try {
            URI uri = URI.create(endpointUrl.trim());
            String scheme = uri.getScheme();
            if (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme)) {
                return null;
            }
            return uri.getHost() == null ? null : uri;
        } catch (Exception ex) {
            return null;
        }
    }
}

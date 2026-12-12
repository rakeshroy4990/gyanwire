package com.gyanwire.tickertape;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.research.ResearchException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class TickertapeMcpService {

    public static final String BROKER = "tickertape";

    private static final Logger log = LoggerFactory.getLogger(TickertapeMcpService.class);
    private static final Pattern CLOUD_FRONT_ID = Pattern.compile("Request ID:\\s*(\\S+)");
    private static final Set<String> SECRET_KEYS = Set.of(
            "access_token", "refresh_token", "code_verifier", "client_secret", "id_token", "accesstoken");
    private static final Pattern SYMBOL = Pattern.compile("^[A-Z0-9][A-Z0-9.\\-]{0,14}$");
    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() {};

    private final TickertapeTransport transport;
    private final TickertapeConnectionStore store;
    private final ObjectMapper mapper;
    private final String mcpUrl;
    private final String resource;
    private final String metadataUrl;
    private final String redirectUri;
    private final String authHost;
    private final String mcpHost;
    private final String uiOrigin;
    private final SecureRandom random = new SecureRandom();

    public TickertapeMcpService(
            TickertapeTransport transport,
            TickertapeConnectionStore store,
            ObjectMapper mapper,
            @Value("${app.tickertape.mcp-url}") String mcpUrl,
            @Value("${app.tickertape.resource}") String resource,
            @Value("${app.tickertape.metadata-url}") String metadataUrl,
            @Value("${app.tickertape.redirect-uri}") String redirectUri,
            @Value("${app.tickertape.auth-host}") String authHost,
            @Value("${app.tickertape.mcp-host}") String mcpHost,
            @Value("${app.ui.origin}") String uiOrigin
    ) {
        this.transport = transport;
        this.store = store;
        this.mapper = mapper;
        this.mcpUrl = mcpUrl;
        this.resource = resource;
        this.metadataUrl = metadataUrl;
        this.redirectUri = redirectUri;
        this.authHost = authHost;
        this.mcpHost = mcpHost;
        this.uiOrigin = uiOrigin;
    }

    public Map<String, Object> status(java.util.UUID userId) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("server", mcpUrl);
        if (userId == null) {
            body.put("connected", false);
            return body;
        }
        store.connection(userId, BROKER).ifPresentOrElse(connection -> {
            body.put("connected", true);
            body.put("scope", connection.scope());
        }, () -> body.put("connected", false));
        return body;
    }

    public Map<String, Object> start(java.util.UUID userId) {
        if (userId == null) {
            throw new ResearchException("Sign in to connect Tickertape.", "AUTH_UNAUTHORIZED", 401);
        }
        pin(mcpUrl, mcpHost);
        JsonNode metadata = readJson(transport.get(metadataUrl, Map.of()));
        String authorization = text(metadata, "authorization_endpoint");
        String token = text(metadata, "token_endpoint");
        String registration = text(metadata, "registration_endpoint");
        pin(authorization, authHost);
        pin(token, authHost);
        pin(registration, authHost);

        String clientId = store.clientId(redirectUri).orElseGet(() -> register(registration));
        String verifier = randomToken();
        String state = randomToken();
        String url = TickertapeOAuth.authorizeUrl(
                authorization, clientId, redirectUri, state, TickertapeOAuth.s256(verifier), resource);
        ensureAuthorizeReachable(url);
        store.saveState(state, userId, verifier, Instant.now().plusSeconds(600), redirectUri);
        return Map.of("authorizeUrl", url);
    }

    /**
     * The authorize URL redirects to www.tickertape.in/mcp/login. That page is the
     * CloudFront 403. Check the final page before the browser is sent there.
     */
    private void ensureAuthorizeReachable(String authorizeUrl) {
        TickertapeTransport.Exchange exchange = transport.get(authorizeUrl, Map.of(
                "Accept", "text/html,application/json",
                "User-Agent", "Mozilla/5.0"
        ));
        if (exchange.status() == 403 || cloudFrontBlock(exchange.body())) {
            logBlocked(authorizeUrl, exchange);
            throw new ResearchException(
                    "Tickertape blocked the connection. You can try again from this page.",
                    "TICKERTAPE_BLOCKED",
                    503);
        }
    }

    public String finish(String code, String state, String oauthError) {
        if (oauthError != null && !oauthError.isBlank()) return page("error=denied");
        if (code == null || code.isBlank() || state == null || state.isBlank()) return page("error=denied");
        var pending = store.takeState(state);
        if (pending.isEmpty()) return page("error=denied");
        try {
            String clientId = store.clientId(redirectUri).orElseThrow(() ->
                    new ResearchException("Tickertape client is missing.", "TICKERTAPE_CLIENT", 502));
            JsonNode metadata = readJson(transport.get(metadataUrl, Map.of()));
            String tokenEndpoint = text(metadata, "token_endpoint");
            pin(tokenEndpoint, authHost);
            TickertapeTransport.Exchange exchange = transport.post(
                    tokenEndpoint,
                    Map.of("Accept", "application/json"),
                    form(
                            "grant_type", "authorization_code",
                            "code", code,
                            "redirect_uri", pending.get().redirectUri(),
                            "client_id", clientId,
                            "code_verifier", pending.get().verifier(),
                            "resource", resource
                    ),
                    "application/x-www-form-urlencoded"
            );
            if (exchange.status() < 200 || exchange.status() >= 300) return page("error=failed");
            JsonNode token = readJson(exchange);
            String scope = token.path("scope").asText("");
            if (!scopeAllows(scope)) return page("error=failed");
            String access = token.path("access_token").asText("");
            if (access.isBlank()) return page("error=failed");
            String refresh = token.path("refresh_token").asText("");
            Instant expires = Instant.now().plusSeconds(token.path("expires_in").asLong(3600));
            store.saveConnection(pending.get().userId(), BROKER, access, refresh, expires, scope);
            downloadQuietly(pending.get().userId());
            return page("connected=1");
        } catch (RuntimeException ex) {
            return page("error=failed");
        }
    }

    /** Connect already succeeded. A failed download must not turn that into a failed login. */
    private void downloadQuietly(java.util.UUID userId) {
        try {
            data(userId, null);
        } catch (RuntimeException ignored) {
            // The page keeps the last saved copy. Refresh tries the download again.
        }
    }

    /** The saved copy only. Opening a page must not call Tickertape. */
    public Map<String, Object> saved(java.util.UUID userId) {
        if (userId == null) {
            throw new ResearchException("Sign in to connect Tickertape.", "AUTH_UNAUTHORIZED", 401);
        }
        if (store.connection(userId, BROKER).isEmpty()) {
            throw new ResearchException("Connect Tickertape to see this data.", "TICKERTAPE_DISCONNECTED", 409);
        }
        Optional<TickertapeConnectionStore.Snapshot> saved = store.snapshot(userId, BROKER, "");
        if (saved.isEmpty()) {
            Map<String, Object> empty = new LinkedHashMap<>();
            empty.put("connected", true);
            empty.put("server", mcpUrl);
            empty.put("tools", List.of());
            empty.put("results", List.of());
            empty.put("saved", false);
            return empty;
        }
        Map<String, Object> body = readMap(saved.get().payload());
        body.put("connected", true);
        body.put("server", mcpUrl);
        body.put("stale", false);
        body.put("needsReconnect", false);
        body.put("saved", true);
        body.put("savedAt", saved.get().fetchedAt().toString());
        body.remove("notice");
        return body;
    }

    public Map<String, Object> data(java.util.UUID userId, String symbol) {
        if (userId == null) {
            throw new ResearchException("Sign in to connect Tickertape.", "AUTH_UNAUTHORIZED", 401);
        }
        String ticker = normalizeSymbol(symbol);
        TickertapeConnectionStore.Connection connection = store.connection(userId, BROKER).orElseThrow(() ->
                new ResearchException("Connect Tickertape to see this data.", "TICKERTAPE_DISCONNECTED", 409));
        String clientId = store.clientId(redirectUri).orElse("");
        try {
            connection = ensureFresh(connection, clientId, userId);
            return storeFresh(userId, ticker, readTools(connection, ticker));
        } catch (ResearchException ex) {
            if (ex.getStatus() == 401 && !clientId.isBlank() && store.connection(userId, BROKER).isPresent()) {
                try {
                    connection = refresh(connection, clientId, userId);
                    return storeFresh(userId, ticker, readTools(connection, ticker));
                } catch (ResearchException again) {
                    return savedOrThrow(userId, ticker, again);
                }
            }
            return savedOrThrow(userId, ticker, ex);
        }
    }

    private Map<String, Object> storeFresh(java.util.UUID userId, String ticker, Map<String, Object> fresh) {
        Instant savedAt = Instant.now();
        fresh.put("stale", false);
        fresh.put("needsReconnect", false);
        fresh.put("savedAt", savedAt.toString());
        fresh.remove("notice");
        store.saveSnapshot(userId, BROKER, symbolKey(ticker), write(fresh), savedAt);
        return fresh;
    }

    private Map<String, Object> savedOrThrow(java.util.UUID userId, String ticker, ResearchException ex) {
        if (ex.getStatus() == 400 || store.connection(userId, BROKER).isEmpty()) throw ex;
        Optional<TickertapeConnectionStore.Snapshot> saved = store.snapshot(userId, BROKER, symbolKey(ticker));
        if (saved.isEmpty()) {
            if ("TICKERTAPE_BLOCKED".equals(ex.getErrorCode())) {
                throw new ResearchException(
                        "Tickertape blocked the download. Try again in a little while.",
                        "TICKERTAPE_BLOCKED",
                        503);
            }
            throw ex;
        }
        Map<String, Object> body = readMap(saved.get().payload());
        body.put("connected", true);
        body.put("stale", true);
        body.put("savedAt", saved.get().fetchedAt().toString());
        boolean reconnect = ex.getStatus() == 401
                || "TICKERTAPE_UNAUTHORIZED".equals(ex.getErrorCode())
                || "TICKERTAPE_SCOPE".equals(ex.getErrorCode());
        body.put("needsReconnect", reconnect);
        body.put("notice", reconnect
                ? "Tickertape needs you to connect again. The last saved copy is unchanged."
                : "Tickertape blocked this refresh. Showing the last saved copy.");
        return body;
    }

    private static String symbolKey(String ticker) {
        return ticker == null ? "" : ticker;
    }

    public void disconnect(java.util.UUID userId) {
        if (userId == null) {
            throw new ResearchException("Sign in to connect Tickertape.", "AUTH_UNAUTHORIZED", 401);
        }
        store.deleteConnection(userId, BROKER);
    }

    private Map<String, Object> readTools(TickertapeConnectionStore.Connection connection, String ticker) {
        int[] ids = {1};
        TickertapeTransport.Exchange initialized = mcp(connection.accessToken(), null, rpc(ids, "initialize", Map.of(
                "protocolVersion", "2025-03-26",
                "capabilities", Map.of(),
                "clientInfo", Map.of("name", "gyanwire", "version", "1")
        )));
        JsonNode initBody = rpcNode(initialized);
        if (initBody != null && initBody.has("error")) {
            throw new ResearchException("Tickertape could not start a session.", "TICKERTAPE_SESSION", 502);
        }
        String session = responseHeader(initialized, "mcp-session-id");
        transport.post(mcpUrl, mcpHeaders(connection.accessToken(), session), write(Map.of(
                "jsonrpc", "2.0",
                "method", "notifications/initialized"
        )), "application/json");

        JsonNode listed = rpcNode(mcp(connection.accessToken(), session, rpc(ids, "tools/list", Map.of())));
        JsonNode tools = listed == null ? null : listed.path("result").path("tools");
        if (tools == null || !tools.isArray()) {
            throw new ResearchException("Tickertape did not list its tools.", "TICKERTAPE_TOOLS", 502);
        }

        List<Map<String, Object>> toolRows = new ArrayList<>();
        List<Map<String, Object>> results = new ArrayList<>();
        for (JsonNode tool : tools) {
            String name = tool.path("name").asText("");
            String description = tool.path("description").asText("");
            Map<String, Object> schema = schema(tool.get("inputSchema"));
            TickertapeToolGate.CallPlan plan = TickertapeToolGate.plan(name, description, schema, ticker);
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("name", name);
            row.put("description", description);
            if (plan.kind() == TickertapeToolGate.Kind.BLOCKED) {
                row.put("status", "blocked");
                toolRows.add(row);
                continue;
            }
            if (plan.kind() == TickertapeToolGate.Kind.SKIP) {
                row.put("status", plan.argument() == null ? "unavailable" : "needs_symbol");
                toolRows.add(row);
                continue;
            }
            Map<String, Object> arguments = new LinkedHashMap<>();
            if (plan.kind() == TickertapeToolGate.Kind.CALL_SYMBOL) {
                arguments.put(plan.argument(), ticker);
            }
            row.put("status", "called");
            toolRows.add(row);
            results.add(callTool(connection.accessToken(), session, ids, name, arguments));
        }

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("connected", true);
        body.put("server", mcpUrl);
        body.put("tools", toolRows);
        body.put("results", results);
        return scrubMap(body, connection.accessToken(), connection.refreshToken());
    }

    private Map<String, Object> callTool(
            String access,
            String session,
            int[] ids,
            String name,
            Map<String, Object> arguments
    ) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("name", name);
        try {
            JsonNode rpc = rpcNode(mcp(access, session, rpc(ids, "tools/call", Map.of(
                    "name", name,
                    "arguments", arguments
            ))));
            JsonNode result = rpc == null ? null : rpc.get("result");
            if (rpc != null && rpc.has("error")) {
                row.put("ok", false);
                row.put("text", rpc.path("error").path("message").asText("Tickertape could not run this tool."));
                return row;
            }
            boolean isError = result != null && result.path("isError").asBoolean(false);
            row.put("ok", !isError);
            row.put("text", contentText(result));
            JsonNode structured = result == null ? null : result.get("structuredContent");
            if (structured == null && result != null) structured = result.get("structured");
            if (structured != null && !structured.isNull()) {
                row.put("data", mapper.convertValue(structured, Object.class));
            }
        } catch (ResearchException ex) {
            if ("TICKERTAPE_BLOCKED".equals(ex.getErrorCode())) throw ex;
            row.put("ok", false);
            row.put("text", ex.getMessage());
        }
        return row;
    }

    private TickertapeTransport.Exchange mcp(String access, String session, String body) {
        TickertapeTransport.Exchange exchange = transport.post(
                mcpUrl, mcpHeaders(access, session), body, "application/json");
        if (exchange.status() == 401) {
            throw new ResearchException("Tickertape session expired.", "TICKERTAPE_UNAUTHORIZED", 401);
        }
        if (exchange.status() == 403 || cloudFrontBlock(exchange.body())) {
            logBlocked(mcpUrl, exchange);
            throw new ResearchException(
                    "Tickertape blocked this refresh. The last saved copy is unchanged.",
                    "TICKERTAPE_BLOCKED",
                    503);
        }
        return exchange;
    }

    private void logBlocked(String requestedUrl, TickertapeTransport.Exchange exchange) {
        log.warn(
                "Tickertape blocked status={} requested={} final={} cf-id={} body={}",
                exchange.status(),
                pathOnly(requestedUrl),
                pathOnly(exchange.url()),
                cloudFrontId(exchange),
                snippet(exchange.body()));
    }

    private static String pathOnly(String url) {
        if (url == null || url.isBlank()) return "";
        try {
            URI uri = URI.create(url);
            if (uri.getScheme() == null || uri.getHost() == null) return "";
            String path = uri.getRawPath() == null ? "" : uri.getRawPath();
            return uri.getScheme() + "://" + uri.getHost() + path;
        } catch (IllegalArgumentException ex) {
            return "";
        }
    }

    private static String cloudFrontId(TickertapeTransport.Exchange exchange) {
        String header = headerValue(exchange.headers(), "x-amz-cf-id");
        if (!header.isBlank()) return header;
        if (exchange.body() == null) return "";
        Matcher matcher = CLOUD_FRONT_ID.matcher(exchange.body());
        return matcher.find() ? matcher.group(1) : "";
    }

    private static String headerValue(Map<String, List<String>> headers, String name) {
        if (headers == null) return "";
        for (Map.Entry<String, List<String>> entry : headers.entrySet()) {
            if (entry.getKey() != null && entry.getKey().equalsIgnoreCase(name)
                    && entry.getValue() != null && !entry.getValue().isEmpty()
                    && entry.getValue().get(0) != null) {
                return entry.getValue().get(0);
            }
        }
        return "";
    }

    private static String snippet(String body) {
        if (body == null || body.isBlank()) return "";
        String lower = body.toLowerCase(Locale.ROOT);
        for (String key : SECRET_KEYS) {
            if (lower.contains(key)) return "[redacted]";
        }
        String flat = body.replaceAll("\\s+", " ").trim();
        return flat.length() > 400 ? flat.substring(0, 400) : flat;
    }

    private static boolean cloudFrontBlock(String body) {
        if (body == null || body.isBlank()) return false;
        String text = body.toLowerCase(Locale.ROOT);
        return text.contains("cloudfront") || text.contains("request blocked") || text.contains("403 error");
    }

    private Map<String, String> mcpHeaders(String access, String session) {
        Map<String, String> headers = new LinkedHashMap<>();
        headers.put("Authorization", "Bearer " + access);
        headers.put("Accept", "application/json, text/event-stream");
        headers.put("MCP-Protocol-Version", "2025-03-26");
        if (session != null && !session.isBlank()) headers.put("Mcp-Session-Id", session);
        return headers;
    }

    private String register(String registrationEndpoint) {
        TickertapeTransport.Exchange exchange = transport.post(
                registrationEndpoint,
                Map.of("Accept", "application/json"),
                write(TickertapeOAuth.registrationBody(redirectUri)),
                "application/json"
        );
        if (exchange.status() < 200 || exchange.status() >= 300) {
            throw new ResearchException("Tickertape did not accept the connection.", "TICKERTAPE_REGISTER", 502);
        }
        String clientId = readJson(exchange).path("client_id").asText("");
        if (clientId.isBlank()) {
            throw new ResearchException("Tickertape did not accept the connection.", "TICKERTAPE_REGISTER", 502);
        }
        store.saveClient(redirectUri, clientId);
        return clientId;
    }

    private TickertapeConnectionStore.Connection ensureFresh(
            TickertapeConnectionStore.Connection connection,
            String clientId,
            java.util.UUID userId
    ) {
        if (connection.expiresAt() == null) return connection;
        if (connection.expiresAt().isAfter(Instant.now().plusSeconds(30))) return connection;
        if (clientId.isBlank() || connection.refreshToken() == null || connection.refreshToken().isBlank()) {
            return connection;
        }
        return refresh(connection, clientId, userId);
    }

    private TickertapeConnectionStore.Connection refresh(
            TickertapeConnectionStore.Connection connection,
            String clientId,
            java.util.UUID userId
    ) {
        JsonNode metadata = readJson(transport.get(metadataUrl, Map.of()));
        String tokenEndpoint = text(metadata, "token_endpoint");
        pin(tokenEndpoint, authHost);
        TickertapeTransport.Exchange exchange = transport.post(
                tokenEndpoint,
                Map.of("Accept", "application/json"),
                form(
                        "grant_type", "refresh_token",
                        "refresh_token", connection.refreshToken(),
                        "client_id", clientId,
                        "resource", resource
                ),
                "application/x-www-form-urlencoded"
        );
        if (exchange.status() < 200 || exchange.status() >= 300) {
            throw new ResearchException("Connect Tickertape again.", "TICKERTAPE_UNAUTHORIZED", 401);
        }
        JsonNode token = readJson(exchange);
        String scope = token.path("scope").asText(connection.scope());
        if (!scopeAllows(scope)) {
            store.deleteConnection(userId, BROKER);
            throw new ResearchException("Connect Tickertape again.", "TICKERTAPE_SCOPE", 401);
        }
        String access = token.path("access_token").asText("");
        if (access.isBlank()) {
            throw new ResearchException("Connect Tickertape again.", "TICKERTAPE_UNAUTHORIZED", 401);
        }
        String refresh = token.path("refresh_token").asText(connection.refreshToken());
        Instant expires = Instant.now().plusSeconds(token.path("expires_in").asLong(3600));
        store.saveConnection(userId, BROKER, access, refresh, expires, scope);
        return new TickertapeConnectionStore.Connection(access, refresh, expires, scope);
    }

    private static boolean scopeAllows(String scope) {
        if (scope == null || scope.isBlank()) return false;
        boolean market = false;
        boolean portfolio = false;
        for (String token : scope.split("\\s+")) {
            if ("trade".equals(token)) return false;
            if ("market_data".equals(token)) market = true;
            if ("portfolio".equals(token)) portfolio = true;
        }
        return market && portfolio;
    }

    private static String normalizeSymbol(String symbol) {
        if (symbol == null || symbol.isBlank()) return null;
        String ticker = symbol.trim().toUpperCase(Locale.ROOT);
        if (!SYMBOL.matcher(ticker).matches()) {
            throw new ResearchException("Enter a ticker such as INFY or AAPL.", "VALIDATION_ERROR", 400);
        }
        return ticker;
    }

    private String page(String query) {
        String origin = uiOrigin == null ? "" : uiOrigin.trim().replaceAll("/+$", "");
        if (origin.contains("\n") || origin.contains("\r")
                || !(origin.startsWith("https://") || origin.startsWith("http://localhost")
                || origin.startsWith("http://127.0.0.1"))) {
            throw new ResearchException("The return page is not configured.", "CONFIG", 500);
        }
        return origin + "/share-market/mcp?" + query;
    }

    private void pin(String url, String host) {
        try {
            TickertapeOAuth.requireHttpsHost(url, host);
        } catch (RuntimeException ex) {
            throw new ResearchException("Tickertape returned an unexpected address.", "TICKERTAPE_HOST", 502);
        }
    }

    private String rpc(int[] ids, String method, Map<String, Object> params) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("jsonrpc", "2.0");
        body.put("id", ids[0]++);
        body.put("method", method);
        body.put("params", params);
        return write(body);
    }

    private Map<String, Object> schema(JsonNode node) {
        if (node == null || !node.isObject()) return Map.of();
        return mapper.convertValue(node, MAP);
    }

    private static String contentText(JsonNode result) {
        if (result == null) return "";
        StringBuilder text = new StringBuilder();
        JsonNode content = result.get("content");
        if (content != null && content.isArray()) {
            for (JsonNode part : content) {
                if ("text".equals(part.path("type").asText()) || part.has("text")) {
                    if (!text.isEmpty()) text.append('\n');
                    text.append(part.path("text").asText(""));
                }
            }
        }
        return text.toString();
    }

    private JsonNode rpcNode(TickertapeTransport.Exchange exchange) {
        if (exchange.status() >= 400) {
            throw new ResearchException("Tickertape could not complete that request.", "TICKERTAPE_BAD_RESPONSE", 502);
        }
        return readBody(exchange.body());
    }

    private JsonNode readJson(TickertapeTransport.Exchange exchange) {
        if (exchange.status() == 403 || cloudFrontBlock(exchange.body())) {
            logBlocked(exchange.url(), exchange);
            throw new ResearchException(
                    "Tickertape blocked the connection. You can try again from this page.",
                    "TICKERTAPE_BLOCKED",
                    503);
        }
        if (exchange.status() >= 400) {
            throw new ResearchException("Tickertape could not complete that request.", "TICKERTAPE_BAD_RESPONSE", 502);
        }
        JsonNode node = readBody(exchange.body());
        if (node == null) {
            throw new ResearchException("Tickertape sent an unreadable response.", "TICKERTAPE_BAD_RESPONSE", 502);
        }
        return node;
    }

    private Map<String, Object> readMap(String payload) {
        try {
            Map<String, Object> body = mapper.readValue(payload, MAP);
            return body == null ? new LinkedHashMap<>() : new LinkedHashMap<>(body);
        } catch (JsonProcessingException ex) {
            throw new ResearchException("The saved Tickertape copy could not be read.", "TICKERTAPE_SNAPSHOT", 500);
        }
    }

    private JsonNode readBody(String body) {
        if (body == null || body.isBlank()) return null;
        try {
            String trimmed = body.strip();
            if (trimmed.startsWith("{")) return mapper.readTree(trimmed);
            JsonNode last = null;
            for (String line : body.split("\\R")) {
                String row = line.strip();
                if (!row.startsWith("data:")) continue;
                String payload = row.substring(5).strip();
                if (payload.isEmpty() || "[DONE]".equals(payload) || !payload.startsWith("{")) continue;
                last = mapper.readTree(payload);
            }
            return last;
        } catch (JsonProcessingException ex) {
            throw new ResearchException("Tickertape sent an unreadable response.", "TICKERTAPE_BAD_RESPONSE", 502);
        }
    }

    private String write(Object value) {
        try {
            return mapper.writeValueAsString(value);
        } catch (JsonProcessingException ex) {
            throw new ResearchException("Could not write the Tickertape request.", "TICKERTAPE_BAD_RESPONSE", 502);
        }
    }

    private static String text(JsonNode node, String field) {
        return node == null ? "" : node.path(field).asText("");
    }

    private String randomToken() {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String form(String... pairs) {
        StringBuilder body = new StringBuilder();
        for (int i = 0; i < pairs.length; i += 2) {
            if (!body.isEmpty()) body.append('&');
            body.append(URLEncoder.encode(pairs[i], StandardCharsets.UTF_8));
            body.append('=');
            body.append(URLEncoder.encode(pairs[i + 1] == null ? "" : pairs[i + 1], StandardCharsets.UTF_8));
        }
        return body.toString();
    }

    private static String responseHeader(TickertapeTransport.Exchange exchange, String name) {
        if (exchange.headers() == null) return null;
        for (Map.Entry<String, List<String>> entry : exchange.headers().entrySet()) {
            if (entry.getKey().equalsIgnoreCase(name) && entry.getValue() != null && !entry.getValue().isEmpty()) {
                return entry.getValue().get(0);
            }
        }
        return null;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> scrubMap(Map<String, Object> body, String access, String refresh) {
        return (Map<String, Object>) scrub(body, access, refresh);
    }

    private Object scrub(Object value, String access, String refresh) {
        if (value instanceof Map<?, ?> map) {
            Map<String, Object> copy = new LinkedHashMap<>();
            for (Map.Entry<?, ?> entry : map.entrySet()) {
                String key = String.valueOf(entry.getKey());
                if (SECRET_KEYS.contains(key.toLowerCase(Locale.ROOT))) continue;
                copy.put(key, scrub(entry.getValue(), access, refresh));
            }
            return copy;
        }
        if (value instanceof List<?> list) {
            List<Object> copy = new ArrayList<>();
            for (Object item : list) copy.add(scrub(item, access, refresh));
            return copy;
        }
        if (value instanceof String text) {
            String cleaned = text;
            if (access != null && !access.isBlank()) cleaned = cleaned.replace(access, "[redacted]");
            if (refresh != null && !refresh.isBlank()) cleaned = cleaned.replace(refresh, "[redacted]");
            return cleaned;
        }
        return value;
    }
}

package com.gyanwire.tickertape;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.research.ResearchException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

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

@Service
public class KiteMcpService {

    static final String BROKER = KiteOAuth.BROKER;
    private static final String USER_AGENT =
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
    private static final int HOLDINGS_PAGE = 500;
    private static final Set<String> SECRET_KEYS = Set.of(
            "access_token", "refresh_token", "code_verifier", "client_secret", "id_token", "accesstoken");
    private static final String STALE_NOTICE =
            "Kite blocked this refresh. The last saved copy is unchanged. Connect again to download a new copy.";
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

    public KiteMcpService(
            TickertapeTransport transport,
            TickertapeConnectionStore store,
            ObjectMapper mapper,
            @Value("${app.kite.mcp-url}") String mcpUrl,
            @Value("${app.kite.resource}") String resource,
            @Value("${app.kite.metadata-url}") String metadataUrl,
            @Value("${app.kite.redirect-uri}") String redirectUri,
            @Value("${app.kite.auth-host}") String authHost,
            @Value("${app.kite.mcp-host}") String mcpHost,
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
            throw new ResearchException("Sign in to connect Kite.", "AUTH_UNAUTHORIZED", 401);
        }
        pin(mcpUrl, mcpHost);
        JsonNode metadata = readJson(transport.get(metadataUrl, browserHeaders()));
        String authorization = text(metadata, "authorization_endpoint");
        String token = text(metadata, "token_endpoint");
        String registration = text(metadata, "registration_endpoint");
        pin(authorization, authHost);
        pin(token, authHost);
        pin(registration, authHost);

        String clientId = store.clientId(redirectUri).orElseGet(() -> register(registration));
        String verifier = randomToken();
        String state = randomToken();
        String url = KiteOAuth.authorizeUrl(
                authorization, clientId, redirectUri, state, TickertapeOAuth.s256(verifier), resource);
        store.saveState(state, userId, verifier, Instant.now().plusSeconds(600), redirectUri);
        return Map.of("authorizeUrl", url);
    }

    public String finish(String code, String state, String oauthError) {
        if (oauthError != null && !oauthError.isBlank()) return page("error=denied");
        if (code == null || code.isBlank() || state == null || state.isBlank()) return page("error=denied");
        var pending = store.takeState(state);
        if (pending.isEmpty()) return page("error=denied");
        try {
            String clientId = store.clientId(redirectUri).orElseThrow(() ->
                    new ResearchException("Kite client is missing.", "KITE_CLIENT", 502));
            JsonNode metadata = readJson(transport.get(metadataUrl, browserHeaders()));
            String tokenEndpoint = text(metadata, "token_endpoint");
            pin(tokenEndpoint, authHost);
            TickertapeTransport.Exchange exchange = transport.post(
                    tokenEndpoint,
                    browserHeaders(),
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
            String scope = acceptedScope(token.path("scope").asText(""));
            if (scope == null) return page("error=failed");
            String access = token.path("access_token").asText("");
            if (access.isBlank()) return page("error=failed");
            String refresh = token.path("refresh_token").asText("");
            Instant expires = token.path("expires_in").isNumber()
                    ? Instant.now().plusSeconds(token.path("expires_in").asLong())
                    : null;
            store.saveConnection(
                    pending.get().userId(),
                    BROKER,
                    access,
                    refresh.isBlank() ? null : refresh,
                    expires,
                    scope
            );
            downloadQuietly(pending.get().userId());
            return page("connected=1");
        } catch (RuntimeException ex) {
            return page("error=failed");
        }
    }

    /** Connect already succeeded. A failed download must not turn that into a failed login. */
    private void downloadQuietly(java.util.UUID userId) {
        try {
            data(userId);
        } catch (RuntimeException ignored) {
            // The page keeps the last saved copy. Refresh tries the download again.
        }
    }

    /** The saved copy only. Opening a page must not call Kite. */
    public Map<String, Object> saved(java.util.UUID userId) {
        if (userId == null) {
            throw new ResearchException("Sign in to connect Kite.", "AUTH_UNAUTHORIZED", 401);
        }
        if (store.connection(userId, BROKER).isEmpty()) {
            throw new ResearchException("Connect Kite to see this data.", "KITE_DISCONNECTED", 409);
        }
        Optional<TickertapeConnectionStore.Snapshot> saved = store.snapshot(userId, BROKER, "");
        if (saved.isEmpty()) {
            Map<String, Object> empty = new LinkedHashMap<>();
            empty.put("connected", true);
            empty.put("server", mcpUrl);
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

    public Map<String, Object> data(java.util.UUID userId) {
        if (userId == null) {
            throw new ResearchException("Sign in to connect Kite.", "AUTH_UNAUTHORIZED", 401);
        }
        TickertapeConnectionStore.Connection connection = store.connection(userId, BROKER).orElseThrow(() ->
                new ResearchException("Connect Kite to see this data.", "KITE_DISCONNECTED", 409));
        try {
            return storeFresh(userId, readTools(connection));
        } catch (ResearchException ex) {
            return savedOrThrow(userId, ex);
        }
    }

    public void disconnect(java.util.UUID userId) {
        if (userId == null) {
            throw new ResearchException("Sign in to connect Kite.", "AUTH_UNAUTHORIZED", 401);
        }
        store.deleteConnection(userId, BROKER);
    }

    private Map<String, Object> storeFresh(java.util.UUID userId, Map<String, Object> fresh) {
        Instant savedAt = Instant.now();
        fresh.put("stale", false);
        fresh.put("needsReconnect", false);
        fresh.put("savedAt", savedAt.toString());
        fresh.remove("notice");
        store.saveSnapshot(userId, BROKER, "", write(fresh), savedAt);
        return fresh;
    }

    private Map<String, Object> savedOrThrow(java.util.UUID userId, ResearchException ex) {
        if (store.connection(userId, BROKER).isEmpty()) throw ex;
        Optional<TickertapeConnectionStore.Snapshot> saved = store.snapshot(userId, BROKER, "");
        if (saved.isEmpty()) {
            if ("KITE_BLOCKED".equals(ex.getErrorCode())) {
                throw new ResearchException(
                        "Kite blocked the download. Try again in a little while.",
                        "KITE_BLOCKED",
                        503);
            }
            throw ex;
        }
        Map<String, Object> body = readMap(saved.get().payload());
        body.put("connected", true);
        body.put("stale", true);
        body.put("savedAt", saved.get().fetchedAt().toString());
        body.put("notice", STALE_NOTICE);
        // Expired access has no refresh grant — the website Refresh button must reconnect.
        body.put("needsReconnect", "KITE_UNAUTHORIZED".equals(ex.getErrorCode()));
        return body;
    }

    private Map<String, Object> readTools(TickertapeConnectionStore.Connection connection) {
        int[] ids = {1};
        TickertapeTransport.Exchange initialized = mcp(connection.accessToken(), null, rpc(ids, "initialize", Map.of(
                "protocolVersion", "2025-03-26",
                "capabilities", Map.of(),
                "clientInfo", Map.of("name", "gyanwire", "version", "1")
        )));
        JsonNode initBody = rpcNode(initialized);
        if (initBody != null && initBody.has("error")) {
            throw new ResearchException("Kite could not start a session.", "KITE_SESSION", 502);
        }
        String session = responseHeader(initialized, "mcp-session-id");
        transport.post(mcpUrl, mcpHeaders(connection.accessToken(), session), write(Map.of(
                "jsonrpc", "2.0",
                "method", "notifications/initialized"
        )), "application/json");

        JsonNode listed = rpcNode(mcp(connection.accessToken(), session, rpc(ids, "tools/list", Map.of())));
        JsonNode tools = listed == null ? null : listed.path("result").path("tools");
        if (tools == null || !tools.isArray()) {
            throw new ResearchException("Kite did not list its tools.", "KITE_TOOLS", 502);
        }

        boolean portfolio = false;
        boolean funds = false;
        boolean orders = false;
        for (JsonNode tool : tools) {
            String name = tool.path("name").asText("");
            if ("portfolio".equals(name)) portfolio = true;
            if ("mutual_funds".equals(name)) funds = true;
            if ("orders".equals(name)) orders = true;
        }
        if (!portfolio) {
            throw new ResearchException("Kite did not offer portfolio data.", "KITE_TOOLS", 502);
        }

        List<Map<String, Object>> results = new ArrayList<>();
        results.add(holdings(connection.accessToken(), session, ids));
        results.add(named(callTool(connection.accessToken(), session, ids, "portfolio", Map.of("mode", "positions")), "get_positions"));
        results.add(named(callTool(connection.accessToken(), session, ids, "portfolio", Map.of("mode", "margins")), "get_margins"));
        if (funds) {
            results.add(named(callTool(connection.accessToken(), session, ids, "mutual_funds", Map.of("mode", "holdings")), "get_mf_holdings"));
        }
        if (orders) {
            results.add(trades(connection.accessToken(), session, ids));
        }

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("connected", true);
        body.put("server", mcpUrl);
        body.put("results", results);
        return scrubMap(body, connection.accessToken(), connection.refreshToken());
    }

    private Map<String, Object> holdings(String access, String session, int[] ids) {
        List<Object> rows = new ArrayList<>();
        int from = 0;
        for (int page = 0; page < 10; page++) {
            Map<String, Object> row = callTool(access, session, ids, "portfolio", Map.of(
                    "mode", "holdings",
                    "type", "full",
                    "from", from,
                    "limit", HOLDINGS_PAGE
            ));
            row.put("name", "get_holdings");
            if (!Boolean.TRUE.equals(row.get("ok"))) {
                row.put("data", rows);
                return row;
            }
            Object data = row.get("data");
            List<?> batch = batchOf(data);
            rows.addAll(batch);
            int total = totalOf(data);
            boolean more = hasMore(data);
            from += Math.max(batch.size(), 1);
            if (!more || batch.isEmpty() || (total > 0 && rows.size() >= total)) break;
        }
        Map<String, Object> done = new LinkedHashMap<>();
        done.put("name", "get_holdings");
        done.put("ok", true);
        done.put("text", "");
        done.put("data", rows);
        return done;
    }

    private Map<String, Object> trades(String access, String session, int[] ids) {
        List<Object> rows = new ArrayList<>();
        int from = 0;
        for (int page = 0; page < 10; page++) {
            Map<String, Object> row = callTool(access, session, ids, "orders", Map.of(
                    "mode", "all_trades",
                    "from", from,
                    "limit", HOLDINGS_PAGE
            ));
            row.put("name", "get_trades");
            if (!Boolean.TRUE.equals(row.get("ok"))) {
                row.put("data", rows);
                return row;
            }
            Object data = row.get("data");
            List<?> batch = batchOf(data);
            if (batch.isEmpty()) {
                Object parsed = parseTradeText(row.get("text"));
                List<?> fromText = batchOf(parsed);
                if (!fromText.isEmpty()) {
                    data = parsed;
                    batch = fromText;
                }
            }
            rows.addAll(batch);
            int total = totalOf(data);
            boolean more = hasMore(data);
            from += Math.max(batch.size(), 1);
            if (!more || batch.isEmpty() || (total > 0 && rows.size() >= total)) break;
        }
        Map<String, Object> done = new LinkedHashMap<>();
        done.put("name", "get_trades");
        done.put("ok", true);
        done.put("text", "");
        done.put("data", rows);
        return done;
    }

    private static Map<String, Object> named(Map<String, Object> row, String name) {
        row.put("name", name);
        return row;
    }

    @SuppressWarnings("unchecked")
    private static List<?> batchOf(Object data) {
        if (data instanceof List<?> list) return list;
        if (data instanceof Map<?, ?> map && map.get("data") instanceof List<?> list) return list;
        return List.of();
    }

    private Object parseTradeText(Object text) {
        if (text == null) return null;
        String raw = String.valueOf(text).trim();
        if (!(raw.startsWith("{") || raw.startsWith("["))) return null;
        try {
            return mapper.readValue(raw, Object.class);
        } catch (Exception ex) {
            return null;
        }
    }

    private static boolean hasMore(Object data) {
        if (!(data instanceof Map<?, ?> map)) return false;
        Object pagination = map.get("pagination");
        if (!(pagination instanceof Map<?, ?> page)) return false;
        Object more = page.get("has_more");
        return Boolean.TRUE.equals(more);
    }

    private static int totalOf(Object data) {
        if (!(data instanceof Map<?, ?> map)) return 0;
        Object pagination = map.get("pagination");
        if (!(pagination instanceof Map<?, ?> page) || !(page.get("total") instanceof Number total)) return 0;
        return total.intValue();
    }

    private Map<String, Object> callTool(String access, String session, int[] ids, String name, Map<String, Object> arguments) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("name", name);
        if (!readOnlyCall(name, arguments)) {
            row.put("ok", false);
            row.put("text", "Kite refresh only reads the book.");
            return row;
        }
        try {
            JsonNode rpc = rpcNode(mcp(access, session, rpc(ids, "tools/call", Map.of(
                    "name", name,
                    "arguments", arguments
            ))));
            JsonNode result = rpc == null ? null : rpc.get("result");
            if (rpc != null && rpc.has("error")) {
                row.put("ok", false);
                row.put("text", rpc.path("error").path("message").asText("Kite could not run this tool."));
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
            if ("KITE_BLOCKED".equals(ex.getErrorCode()) || "KITE_UNAUTHORIZED".equals(ex.getErrorCode())) throw ex;
            row.put("ok", false);
            row.put("text", ex.getMessage());
        }
        return row;
    }

    private static boolean readOnlyCall(String name, Map<String, Object> arguments) {
        String mode = arguments == null ? "" : String.valueOf(arguments.getOrDefault("mode", ""));
        if ("portfolio".equals(name)) {
            return "holdings".equals(mode) || "positions".equals(mode) || "margins".equals(mode);
        }
        if ("mutual_funds".equals(name)) return "holdings".equals(mode);
        if ("orders".equals(name)) return "all_trades".equals(mode);
        return false;
    }

    private TickertapeTransport.Exchange mcp(String access, String session, String body) {
        TickertapeTransport.Exchange exchange = transport.post(
                mcpUrl, mcpHeaders(access, session), body, "application/json");
        if (exchange.status() == 401) {
            throw new ResearchException("Connect Kite again.", "KITE_UNAUTHORIZED", 401);
        }
        if (exchange.status() == 403 || blockedBody(exchange.body())) {
            throw new ResearchException(STALE_NOTICE, "KITE_BLOCKED", 503);
        }
        return exchange;
    }

    private String register(String registrationEndpoint) {
        TickertapeTransport.Exchange exchange = transport.post(
                registrationEndpoint,
                browserHeaders(),
                write(KiteOAuth.registrationBody(redirectUri)),
                "application/json"
        );
        if (exchange.status() < 200 || exchange.status() >= 300) {
            throw new ResearchException("Kite did not accept the connection.", "KITE_REGISTER", 502);
        }
        String clientId = readJson(exchange).path("client_id").asText("");
        if (clientId.isBlank()) {
            throw new ResearchException("Kite did not accept the connection.", "KITE_REGISTER", 502);
        }
        store.saveClient(redirectUri, clientId);
        return clientId;
    }

    private static String acceptedScope(String scope) {
        if (scope == null || scope.isBlank()) return KiteOAuth.SCOPE;
        if (KiteOAuth.SCOPE.equals(scope.trim())) return KiteOAuth.SCOPE;
        return null;
    }

    private String page(String query) {
        String origin = uiOrigin == null ? "" : uiOrigin.trim().replaceAll("/+$", "");
        if (origin.contains("\n") || origin.contains("\r")
                || !(origin.startsWith("https://") || origin.startsWith("http://localhost")
                || origin.startsWith("http://127.0.0.1"))) {
            throw new ResearchException("The return page is not configured.", "CONFIG", 500);
        }
        return origin + "/share-market/kite?" + query;
    }

    private void pin(String url, String host) {
        try {
            KiteOAuth.requireHttpsHost(url, host);
        } catch (RuntimeException ex) {
            throw new ResearchException("Kite returned an unexpected address.", "KITE_HOST", 502);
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

    private Map<String, String> browserHeaders() {
        Map<String, String> headers = new LinkedHashMap<>();
        headers.put("User-Agent", USER_AGENT);
        headers.put("Accept", "application/json");
        return headers;
    }

    private Map<String, String> mcpHeaders(String access, String session) {
        Map<String, String> headers = browserHeaders();
        headers.put("Authorization", "Bearer " + access);
        headers.put("Accept", "application/json, text/event-stream");
        headers.put("MCP-Protocol-Version", "2025-03-26");
        if (session != null && !session.isBlank()) headers.put("Mcp-Session-Id", session);
        return headers;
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
            throw new ResearchException("Kite could not complete that request.", "KITE_BAD_RESPONSE", 502);
        }
        return readBody(exchange.body());
    }

    private JsonNode readJson(TickertapeTransport.Exchange exchange) {
        if (exchange.status() >= 400) {
            throw new ResearchException("Kite could not complete that request.", "KITE_BAD_RESPONSE", 502);
        }
        JsonNode node = readBody(exchange.body());
        if (node == null) {
            throw new ResearchException("Kite sent an unreadable response.", "KITE_BAD_RESPONSE", 502);
        }
        return node;
    }

    private Map<String, Object> readMap(String payload) {
        try {
            Map<String, Object> body = mapper.readValue(payload, MAP);
            return body == null ? new LinkedHashMap<>() : new LinkedHashMap<>(body);
        } catch (JsonProcessingException ex) {
            throw new ResearchException("The saved Kite copy could not be read.", "KITE_SNAPSHOT", 500);
        }
    }

    private JsonNode readBody(String body) {
        if (body == null || body.isBlank()) return null;
        try {
            String trimmed = body.strip();
            if (trimmed.startsWith("{") || trimmed.startsWith("[")) return mapper.readTree(trimmed);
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
            throw new ResearchException("Kite sent an unreadable response.", "KITE_BAD_RESPONSE", 502);
        }
    }

    private String write(Object value) {
        try {
            return mapper.writeValueAsString(value);
        } catch (JsonProcessingException ex) {
            throw new ResearchException("Could not write the Kite request.", "KITE_BAD_RESPONSE", 502);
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

    private static boolean blockedBody(String body) {
        if (body == null || body.isBlank()) return false;
        String text = body.toLowerCase(Locale.ROOT);
        return text.contains("request blocked") || text.contains("403 error");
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

package com.gyanwire.tickertape;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.research.ResearchException;
import org.junit.jupiter.api.Test;

import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class KiteMcpServiceTest {

    private static final UUID USER = UUID.fromString("22222222-2222-2222-2222-222222222222");

    @Test
    void connectSavesKiteBesideTickertapeAndCallsOnlyReadTools() {
        Script script = new Script();
        MemoryStore store = new MemoryStore();
        store.saveConnection(USER, "tickertape", "tt-token", "tt-refresh", null, "market_data portfolio");
        KiteMcpService service = service(script, store);

        Map<String, Object> started = service.start(USER);
        String url = String.valueOf(started.get("authorizeUrl"));
        assertThat(URI.create(url).getHost()).isEqualTo("mcp.kite.trade");
        assertThat(url).startsWith("https://mcp.kite.trade/authorize?");
        assertThat(url).contains("scope=default");
        assertThat(url).contains("code_challenge_method=S256");
        assertThat(url).contains("resource=");
        assertThat(url).doesNotContain(store.lastVerifier);
        assertThat(script.registrationBody).contains("authorization_code");
        assertThat(script.registrationBody).doesNotContain("refresh_token");
        assertThat(script.registrationBody).contains("default");
        assertThat(script.authorizeGets).isZero();

        String state = query(url, "state");
        String back = service.finish("auth-code", state, null);
        assertThat(back).startsWith("http://localhost:5180/share-market/kite");
        assertThat(back).contains("connected=1");
        assertThat(script.tokenBody).contains("code=auth-code");
        assertThat(script.tokenBody).contains("code_verifier=" + store.lastVerifier);
        assertThat(script.tokenBody).doesNotContain("refresh_token");

        TickertapeConnectionStore.Connection kite = store.connection(USER, "kite").orElseThrow();
        assertThat(kite.accessToken()).isEqualTo("access-secret-token");
        assertThat(kite.refreshToken()).isNull();
        assertThat(kite.scope()).isEqualTo("default");
        assertThat(store.connection(USER, "tickertape")).isPresent();
        assertThat(store.snapshot(USER, "tickertape", "")).isEmpty();
        assertThat(store.snapshot(USER, "kite", "")).isPresent();

        assertThat(script.mcpBodies).anyMatch(body -> body.contains("\"name\":\"portfolio\"") && body.contains("\"mode\":\"holdings\""));
        assertThat(script.holdingPages).isEqualTo(2);
        assertThat(script.mcpBodies).anyMatch(body -> body.contains("\"name\":\"portfolio\"") && body.contains("\"mode\":\"positions\""));
        assertThat(script.mcpBodies).anyMatch(body -> body.contains("\"name\":\"portfolio\"") && body.contains("\"mode\":\"margins\""));
        assertThat(script.mcpBodies).anyMatch(body -> body.contains("\"name\":\"mutual_funds\"") && body.contains("\"mode\":\"holdings\""));
        assertThat(script.mcpBodies).anyMatch(body -> body.contains("\"name\":\"orders\"") && body.contains("\"mode\":\"all_trades\""));
        assertThat(script.mcpBodies).noneMatch(body -> body.contains("\"mode\":\"place\""));
        assertThat(script.mcpBodies).noneMatch(body -> body.contains("\"mode\":\"modify\""));
        assertThat(script.mcpBodies).noneMatch(body -> body.contains("\"mode\":\"cancel\""));
        assertThat(script.mcpBodies).noneMatch(body -> body.contains("\"name\":\"gtt\""));
        assertThat(script.mcpBodies).noneMatch(body -> body.contains("\"mode\":\"logout\""));
        assertThat(script.mcpBodies).filteredOn(body -> body.contains("\"name\":\"orders\""))
                .allMatch(body -> body.contains("\"mode\":\"all_trades\""));

        service.data(USER);
        assertThat(script.mcpBodies).noneMatch(body -> body.contains("\"mode\":\"place\""));
        assertThat(script.mcpBodies).noneMatch(body -> body.contains("\"mode\":\"modify\""));
        assertThat(script.mcpBodies).noneMatch(body -> body.contains("\"mode\":\"cancel\""));
        assertThat(script.mcpBodies).filteredOn(body -> body.contains("\"name\":\"orders\""))
                .allMatch(body -> body.contains("\"mode\":\"all_trades\""));
        assertThat(script.userAgent).contains("Mozilla");
        assertThat(script.userAgent).doesNotContain("Java");

        int calls = script.mcpBodies.size();
        Map<String, Object> saved = service.saved(USER);
        assertThat(saved).containsEntry("saved", true);
        assertThat(saved.toString()).doesNotContain("access-secret-token");
        assertThat(saved.get("results").toString()).contains("INFY");
        assertThat(saved.get("results").toString()).contains("TCS");
        assertThat(saved.get("results").toString()).contains("margins failed");
        assertThat(script.mcpBodies).hasSize(calls);
    }

    @Test
    void blankScopeIsStoredAsDefaultAndAnotherScopeIsRejected() {
        Script blank = new Script();
        blank.tokenScope = "";
        MemoryStore blankStore = new MemoryStore();
        KiteMcpService blankService = service(blank, blankStore);
        String state = query(String.valueOf(blankService.start(USER).get("authorizeUrl")), "state");
        assertThat(blankService.finish("auth-code", state, null)).contains("connected=1");
        assertThat(blankStore.connection(USER, "kite").orElseThrow().scope()).isEqualTo("default");

        Script other = new Script();
        other.tokenScope = "orders";
        MemoryStore otherStore = new MemoryStore();
        KiteMcpService otherService = service(other, otherStore);
        String otherState = query(String.valueOf(otherService.start(USER).get("authorizeUrl")), "state");
        assertThat(otherService.finish("auth-code", otherState, null)).contains("error=failed");
        assertThat(otherStore.connection(USER, "kite")).isEmpty();
    }

    @Test
    void foreignAuthorizeOrTokenHostIsRejectedBeforeTheBrowserIsSent() {
        Script evil = new Script();
        evil.authorizationEndpoint = "https://evil.example/oauth/authorize";
        assertThatThrownBy(() -> service(evil, new MemoryStore()).start(USER))
                .isInstanceOf(ResearchException.class);
        assertThat(evil.registrationBody).isNull();

        Script evilToken = new Script();
        evilToken.tokenEndpoint = "https://evil.example/oauth/token";
        assertThatThrownBy(() -> service(evilToken, new MemoryStore()).start(USER))
                .isInstanceOf(ResearchException.class);
        assertThat(evilToken.registrationBody).isNull();
    }

    @Test
    void cancelledReturnAndBlockedRefreshKeepTheLastCopy() {
        Script script = new Script();
        MemoryStore store = new MemoryStore();
        KiteMcpService service = service(script, store);
        assertThat(service.finish(null, "ignored", "access_denied")).contains("error=denied");

        String state = query(String.valueOf(service.start(USER).get("authorizeUrl")), "state");
        service.finish("auth-code", state, null);
        assertThat(store.saves).isEqualTo(1);
        String previous = store.snapshot(USER, "kite", "").orElseThrow().payload();

        script.blocked = true;
        Map<String, Object> again = service.data(USER);
        assertThat(again).containsEntry("stale", true);
        assertThat(again).containsEntry("needsReconnect", false);
        assertThat(again.get("notice").toString()).contains("last saved copy");
        assertThat(again.get("notice").toString()).containsIgnoringCase("connect");
        assertThat(store.snapshot(USER, "kite", "").orElseThrow().payload()).isEqualTo(previous);
        assertThat(store.saves).isEqualTo(1);

        service.disconnect(USER);
        assertThat(store.connection(USER, "kite")).isEmpty();
        assertThat(store.snapshot(USER, "kite", "")).isPresent();
    }

    @Test
    void expiredSessionDoesNotUseARefreshToken() {
        Script script = new Script();
        MemoryStore store = new MemoryStore();
        KiteMcpService service = service(script, store);
        String state = query(String.valueOf(service.start(USER).get("authorizeUrl")), "state");
        service.finish("auth-code", state, null);

        script.unauthorized = true;
        Map<String, Object> again = service.data(USER);
        assertThat(again).containsEntry("stale", true);
        assertThat(again).containsEntry("needsReconnect", true);
        assertThat(again.get("notice").toString()).containsIgnoringCase("connect");
        assertThat(script.tokenBody).doesNotContain("refresh_token");
        assertThat(script.tokenBody).contains("authorization_code");
        assertThat(store.saves).isEqualTo(1);
    }

    @Test
    void aBlockedFirstDownloadLeavesTheConnectionAndNoSnapshot() {
        Script script = new Script();
        script.blocked = true;
        MemoryStore store = new MemoryStore();
        KiteMcpService service = service(script, store);
        String state = query(String.valueOf(service.start(USER).get("authorizeUrl")), "state");

        assertThat(service.finish("auth-code", state, null)).contains("connected=1");
        assertThat(store.connection(USER, "kite")).isPresent();
        assertThat(store.snapshot(USER, "kite", "")).isEmpty();
        assertThatThrownBy(() -> service.data(USER))
                .isInstanceOf(ResearchException.class)
                .extracting("errorCode")
                .isEqualTo("KITE_BLOCKED");
    }

    private static KiteMcpService service(Script script, MemoryStore store) {
        return new KiteMcpService(
                script,
                store,
                new ObjectMapper(),
                "https://mcp.kite.trade/mcp",
                "https://mcp.kite.trade/mcp",
                "https://mcp.kite.trade/.well-known/oauth-authorization-server",
                "http://localhost:8080/api/integrations/kite/callback",
                "mcp.kite.trade",
                "mcp.kite.trade",
                "http://localhost:5180"
        );
    }

    private static String query(String url, String name) {
        String raw = URI.create(url).getRawQuery();
        for (String part : raw.split("&")) {
            String[] pair = part.split("=", 2);
            if (pair[0].equals(name)) {
                return URLDecoder.decode(pair[1], StandardCharsets.UTF_8);
            }
        }
        throw new AssertionError("missing " + name);
    }

    static final class Script implements TickertapeTransport {
        String authorizationEndpoint = "https://mcp.kite.trade/authorize";
        String tokenEndpoint = "https://mcp.kite.trade/token";
        String tokenScope = "default";
        String registrationBody;
        String tokenBody;
        final List<String> mcpBodies = new ArrayList<>();
        int authorizeGets;
        int holdingPages;
        String userAgent = "";
        boolean blocked;
        boolean unauthorized;

        @Override
        public TickertapeTransport.Exchange get(String url, Map<String, String> headers) {
            if (url.contains("/authorize")) authorizeGets++;
            if (url.contains("oauth-authorization-server")) {
                String json = """
                        {"issuer":"https://mcp.kite.trade","authorization_endpoint":"%s","token_endpoint":"%s","registration_endpoint":"https://mcp.kite.trade/register"}
                        """.formatted(authorizationEndpoint, tokenEndpoint);
                return json(200, json);
            }
            throw new AssertionError("unexpected GET " + url);
        }

        @Override
        public TickertapeTransport.Exchange post(String url, Map<String, String> headers, String body, String contentType) {
            if (url.contains("/register")) {
                registrationBody = body;
                return json(201, "{\"client_id\":\"kite-cid\"}");
            }
            if (url.contains("/token")) {
                tokenBody = body;
                return json(200, """
                        {"access_token":"access-secret-token","expires_in":3600,"scope":"%s"}
                        """.formatted(tokenScope));
            }
            if (url.contains("/mcp")) {
                String agent = header(headers, "User-Agent");
                if (agent != null) userAgent = agent;
                if (unauthorized) {
                    return new TickertapeTransport.Exchange(401, Map.of(), "no bearer token");
                }
                if (blocked) {
                    return new TickertapeTransport.Exchange(403, Map.of(), "Request blocked");
                }
                mcpBodies.add(body == null ? "" : body);
                if (body != null && body.contains("notifications/initialized")) {
                    return new TickertapeTransport.Exchange(202, Map.of(), "");
                }
                if (body != null && body.contains("tools/list")) {
                    return json(200, """
                            {"jsonrpc":"2.0","id":2,"result":{"tools":[
                              {"name":"portfolio","description":"Portfolio","inputSchema":{"type":"object","required":["mode"]}},
                              {"name":"mutual_funds","description":"Mutual funds","inputSchema":{"type":"object","required":["mode"]}},
                              {"name":"orders","description":"Orders","inputSchema":{"type":"object","required":["mode"]}},
                              {"name":"gtt","description":"GTT orders","inputSchema":{"type":"object","required":["mode"]}}
                            ]}}
                            """);
                }
                if (body != null && body.contains("\"name\":\"portfolio\"") && body.contains("\"mode\":\"holdings\"")) {
                    holdingPages++;
                    if (holdingPages == 1) {
                        return json(200, """
                                {"jsonrpc":"2.0","id":3,"result":{"content":[{"type":"text","text":"INFY"}],"structuredContent":{"data":[{"tradingsymbol":"INFY","exchange":"NSE","quantity":2,"average_price":10,"last_price":12,"pnl":4}],"pagination":{"has_more":true,"total":2,"returned":1}},"isError":false}}
                                """);
                    }
                    return json(200, """
                            {"jsonrpc":"2.0","id":4,"result":{"content":[{"type":"text","text":"TCS"}],"structuredContent":{"data":[{"tradingsymbol":"TCS","exchange":"NSE","quantity":1,"average_price":10,"last_price":11,"pnl":1}],"pagination":{"has_more":false,"total":2,"returned":1}},"isError":false}}
                            """);
                }
                if (body != null && body.contains("\"mode\":\"margins\"")) {
                    return json(200, """
                            {"jsonrpc":"2.0","id":5,"result":{"content":[{"type":"text","text":"margins failed"}],"isError":true}}
                            """);
                }
                if (body != null && body.contains("\"name\":\"portfolio\"") && body.contains("\"mode\":\"positions\"")) {
                    return json(200, """
                            {"jsonrpc":"2.0","id":6,"result":{"content":[{"type":"text","text":"ok"}],"structuredContent":{"data":[{"tradingsymbol":"INFY","view":"net","quantity":2,"product":"CNC","pnl":4}]},"isError":false}}
                            """);
                }
                if (body != null && body.contains("\"name\":\"mutual_funds\"")) {
                    return json(200, """
                            {"jsonrpc":"2.0","id":7,"result":{"content":[{"type":"text","text":"ok"}],"structuredContent":{"data":[]},"isError":false}}
                            """);
                }
                if (body != null && body.contains("\"name\":\"orders\"") && body.contains("\"mode\":\"all_trades\"")) {
                    return json(200, """
                            {"jsonrpc":"2.0","id":8,"result":{"content":[{"type":"text","text":"ok"}],"structuredContent":{"data":[],"pagination":{"has_more":false,"total":0,"returned":0}},"isError":false}}
                            """);
                }
                return new TickertapeTransport.Exchange(200, Map.of("mcp-session-id", List.of("sess")), """
                        {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":"2025-03-26","capabilities":{}}}
                        """);
            }
            throw new AssertionError("unexpected POST " + url);
        }

        private static TickertapeTransport.Exchange json(int status, String body) {
            return new TickertapeTransport.Exchange(status, Map.of("content-type", List.of("application/json")), body);
        }

        private static String header(Map<String, String> headers, String name) {
            if (headers == null) return null;
            for (Map.Entry<String, String> entry : headers.entrySet()) {
                if (entry.getKey().equalsIgnoreCase(name)) return entry.getValue();
            }
            return null;
        }
    }

    static final class MemoryStore implements TickertapeConnectionStore {
        String lastVerifier;
        private final Map<String, String> clients = new LinkedHashMap<>();
        private final Map<String, TickertapeConnectionStore.PendingAuth> states = new LinkedHashMap<>();
        private final Map<String, TickertapeConnectionStore.Connection> connections = new LinkedHashMap<>();
        private final Map<String, TickertapeConnectionStore.Snapshot> snapshots = new LinkedHashMap<>();
        int saves;

        @Override
        public Optional<String> clientId(String redirectUri) {
            return Optional.ofNullable(clients.get(redirectUri));
        }

        @Override
        public void saveClient(String redirectUri, String clientId) {
            clients.put(redirectUri, clientId);
        }

        @Override
        public void saveState(String state, UUID userId, String verifier, Instant expiresAt, String redirectUri) {
            lastVerifier = verifier;
            states.put(state, new TickertapeConnectionStore.PendingAuth(userId, verifier, expiresAt, redirectUri));
        }

        @Override
        public Optional<TickertapeConnectionStore.PendingAuth> takeState(String state) {
            TickertapeConnectionStore.PendingAuth pending = states.remove(state);
            if (pending == null || pending.expiresAt().isBefore(Instant.now())) return Optional.empty();
            return Optional.of(pending);
        }

        @Override
        public void saveConnection(UUID userId, String broker, String accessToken, String refreshToken, Instant expiresAt, String scope) {
            connections.put(userId + "|" + broker, new TickertapeConnectionStore.Connection(accessToken, refreshToken, expiresAt, scope));
        }

        @Override
        public Optional<TickertapeConnectionStore.Connection> connection(UUID userId, String broker) {
            return Optional.ofNullable(connections.get(userId + "|" + broker));
        }

        @Override
        public void deleteConnection(UUID userId, String broker) {
            connections.remove(userId + "|" + broker);
        }

        @Override
        public void saveSnapshot(UUID userId, String broker, String symbol, String payload, Instant fetchedAt) {
            saves++;
            snapshots.put(userId + "|" + broker + "|" + symbol, new TickertapeConnectionStore.Snapshot(payload, fetchedAt));
        }

        @Override
        public Optional<TickertapeConnectionStore.Snapshot> snapshot(UUID userId, String broker, String symbol) {
            return Optional.ofNullable(snapshots.get(userId + "|" + broker + "|" + symbol));
        }
    }
}

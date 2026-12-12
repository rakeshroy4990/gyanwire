package com.gyanwire.tickertape;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.gyanwire.research.ResearchException;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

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

class TickertapeMcpServiceTest {

    private static final UUID USER = UUID.fromString("11111111-1111-1111-1111-111111111111");

    @Test
    void connectReadsPortfolioAndNeverCallsAnOrderTool() {
        Script script = new Script();
        MemoryStore store = new MemoryStore();
        TickertapeMcpService service = service(script, store);

        Map<String, Object> started = service.start(USER);
        String url = String.valueOf(started.get("authorizeUrl"));
        assertThat(url).contains("scope=market_data");
        assertThat(url).doesNotContain("trade");
        assertThat(url).doesNotContain(store.lastVerifier);
        assertThat(script.registrationBody).contains("market_data portfolio");
        assertThat(script.registrationBody).doesNotContain("trade");

        String state = query(url, "state");
        String back = service.finish("auth-code", state, null);
        assertThat(back).startsWith("http://localhost:5180/share-market/mcp");
        assertThat(back).contains("connected=1");
        assertThat(script.tokenBody).contains("code=auth-code");
        assertThat(script.tokenBody).contains("code_verifier=" + store.lastVerifier);
        assertThat(store.connection(USER, "tickertape")).isPresent();
        assertThat(store.snapshot(USER, "tickertape", "")).isPresent();
        assertThat(store.saves).isEqualTo(1);
        assertThat(script.mcpBodies).anyMatch(body -> body.contains("notifications/initialized"));
        assertThat(script.mcpBodies).anyMatch(body -> body.contains("get_portfolio"));
        assertThat(script.mcpBodies).noneMatch(body -> body.contains("get_quote"));
        assertThat(script.mcpBodies).noneMatch(body -> body.contains("place_order"));
        assertThat(script.sessionOnList).isTrue();

        int calls = script.mcpBodies.size();
        Map<String, Object> saved = service.saved(USER);
        assertThat(saved).containsEntry("saved", true);
        assertThat(saved.toString()).doesNotContain("access-secret-token");
        assertThat(saved.toString()).doesNotContain("refresh-secret");
        assertThat(saved.get("results").toString()).contains("INFY 10 shares");
        assertThat(script.mcpBodies).hasSize(calls);

        service.data(USER, "aapl");
        assertThat(script.mcpBodies).anyMatch(body -> body.contains("get_quote") && body.contains("AAPL"));
    }

    @Test
    void aBlockedDownloadOnConnectDoesNotRetryUntilRefresh() {
        Script script = new Script();
        script.blocked = true;
        MemoryStore store = new MemoryStore();
        TickertapeMcpService service = service(script, store);
        String state = query(String.valueOf(service.start(USER).get("authorizeUrl")), "state");

        String back = service.finish("auth-code", state, null);

        assertThat(back).contains("connected=1");
        assertThat(store.connection(USER, "tickertape")).isPresent();
        assertThat(store.snapshot(USER, "tickertape", "")).isEmpty();
        assertThat(store.saves).isZero();
        Map<String, Object> saved = service.saved(USER);
        assertThat(saved).containsEntry("saved", false);
        assertThat(script.mcpBodies).isEmpty();
        assertThatThrownBy(() -> service.data(USER, null))
                .isInstanceOf(ResearchException.class)
                .extracting("errorCode")
                .isEqualTo("TICKERTAPE_BLOCKED");
    }

    @Test
    void blockedRefreshKeepsTheSavedCopyAndHidesTheCloudFrontPage() {
        Script script = new Script();
        MemoryStore store = new MemoryStore();
        TickertapeMcpService service = service(script, store);
        String state = query(String.valueOf(service.start(USER).get("authorizeUrl")), "state");
        service.finish("auth-code", state, null);

        assertThat(store.saves).isEqualTo(1);
        script.blocked = true;
        Map<String, Object> again = service.data(USER, null);
        assertThat(again).containsEntry("stale", true);
        assertThat(again).containsEntry("needsReconnect", false);
        assertThat(again.get("notice").toString()).contains("last saved copy");
        assertThat(again.get("results").toString()).contains("INFY 10 shares");
        assertThat(again.toString()).doesNotContain("CloudFront");
        assertThat(again.toString()).doesNotContain("3FDOdhX2");
        assertThat(store.saves).isEqualTo(1);
        service.disconnect(USER);
        assertThat(store.snapshot(USER, "tickertape", "")).isPresent();
    }

    @Test
    void connectStaysPutWhenCloudFrontBlocksTheAuthorizePage() {
        Script script = new Script();
        script.blockAuthorize = true;
        MemoryStore store = new MemoryStore();
        TickertapeMcpService service = service(script, store);

        ResearchException blocked = org.assertj.core.api.Assertions.catchThrowableOfType(
                () -> service.start(USER), ResearchException.class);

        assertThat(blocked.getStatus()).isEqualTo(503);
        assertThat(blocked.getErrorCode()).isEqualTo("TICKERTAPE_BLOCKED");
        assertThat(blocked.getMessage()).doesNotContain("CloudFront");
        assertThat(blocked.getMessage()).doesNotContain("Request ID");
        assertThat(blocked.getMessage()).doesNotContain("403 ERROR");
        assertThat(store.stateSaves).isZero();
    }

    @Test
    void blockedAuthorizeLogsStatusFinalUrlAndCloudFrontRequestId() {
        Logger logger = (Logger) LoggerFactory.getLogger(TickertapeMcpService.class);
        Level previous = logger.getLevel();
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
        logger.setLevel(Level.WARN);
        try {
            Script script = new Script();
            script.blockAuthorize = true;
            TickertapeMcpService service = service(script, new MemoryStore());

            assertThatThrownBy(() -> service.start(USER)).isInstanceOf(ResearchException.class);

            assertThat(appender.list).anySatisfy(event -> {
                String message = event.getFormattedMessage();
                assertThat(message).contains("status=403");
                assertThat(message).contains("https://www.tickertape.in/mcp/login");
                assertThat(message).contains("JwFWIukSxJYZDUIf-tcOliwrGh2S-TghivH33IcGQNM2HDDqRPqdBQ==");
                assertThat(message).doesNotContain("secret-session");
                assertThat(message).doesNotContain("code_verifier");
                assertThat(message).doesNotContain("access-secret-token");
            });
        } finally {
            logger.detachAppender(appender);
            logger.setLevel(previous);
        }
    }

    @Test
    void mismatchedReturnDoesNotStoreAToken() {
        Script script = new Script();
        MemoryStore store = new MemoryStore();
        TickertapeMcpService service = service(script, store);
        service.start(USER);

        String back = service.finish("auth-code", "missing-state", null);
        assertThat(back).contains("error=denied");
        assertThat(script.tokenBody).isNull();
        assertThat(store.connection(USER, "tickertape")).isEmpty();

        String cancelled = service.finish(null, "ignored", "access_denied");
        assertThat(cancelled).contains("error=denied");
    }

    @Test
    void rejectsATradeScopedTokenAndAForeignAuthorizationHost() {
        Script script = new Script();
        script.tokenScope = "market_data portfolio trade";
        MemoryStore store = new MemoryStore();
        TickertapeMcpService service = service(script, store);
        String state = query(String.valueOf(service.start(USER).get("authorizeUrl")), "state");
        assertThat(service.finish("auth-code", state, null)).contains("error=failed");
        assertThat(store.connection(USER, "tickertape")).isEmpty();

        Script evil = new Script();
        evil.authorizationEndpoint = "https://evil.example/oauth/authorize";
        TickertapeMcpService poisoned = service(evil, new MemoryStore());
        assertThatThrownBy(() -> poisoned.start(USER)).isInstanceOf(ResearchException.class);
        assertThat(evil.registrationBody).isNull();
    }

    @Test
    void statusHidesTokensAndQuoteSymbolIsChecked() {
        Script script = new Script();
        MemoryStore store = new MemoryStore();
        TickertapeMcpService service = service(script, store);
        assertThat(service.status(null)).containsEntry("connected", false);
        assertThatThrownBy(() -> service.start(null)).isInstanceOf(ResearchException.class);

        String state = query(String.valueOf(service.start(USER).get("authorizeUrl")), "state");
        service.finish("auth-code", state, null);
        Map<String, Object> status = service.status(USER);
        assertThat(status).containsEntry("connected", true);
        assertThat(status).doesNotContainKeys("accessToken", "access_token", "refresh_token");

        assertThatThrownBy(() -> service.data(USER, "DROP TABLE")).isInstanceOf(ResearchException.class);
        service.disconnect(USER);
        assertThat(service.status(USER)).containsEntry("connected", false);
        assertThatThrownBy(() -> service.data(USER, null)).isInstanceOf(ResearchException.class);
    }

    private static TickertapeMcpService service(Script script, MemoryStore store) {
        return new TickertapeMcpService(
                script,
                store,
                new ObjectMapper(),
                "https://mcp.tickertape.in/mcp",
                "https://mcp.tickertape.in/mcp",
                "https://auth.api.tickertape.in/.well-known/oauth-authorization-server",
                "http://localhost:8080/api/integrations/tickertape/callback",
                "auth.api.tickertape.in",
                "mcp.tickertape.in",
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
        String authorizationEndpoint = "https://auth.api.tickertape.in/oauth/authorize";
        String tokenScope = "market_data portfolio";
        String registrationBody;
        String tokenBody;
        final List<String> mcpBodies = new ArrayList<>();
        boolean sessionOnList;
        boolean blocked;
        boolean blockAuthorize;

        @Override
        public TickertapeTransport.Exchange get(String url, Map<String, String> headers) {
            if (url.contains("oauth-authorization-server")) {
                String json = """
                        {"issuer":"https://auth.api.tickertape.in","authorization_endpoint":"%s","token_endpoint":"https://auth.api.tickertape.in/oauth/token","registration_endpoint":"https://auth.api.tickertape.in/oauth/register"}
                        """.formatted(authorizationEndpoint);
                return json(200, json);
            }
            if (url.contains("/oauth/authorize")) {
                if (blockAuthorize) {
                    return new TickertapeTransport.Exchange(
                            403,
                            Map.of("x-amz-cf-id", List.of("JwFWIukSxJYZDUIf-tcOliwrGh2S-TghivH33IcGQNM2HDDqRPqdBQ==")),
                            """
                            <!DOCTYPE HTML><html><head><title>403 ERROR</title></head><body>
                            The request could not be satisfied. Request blocked.
                            Generated by cloudfront (CloudFront)
                            Request ID: JwFWIukSxJYZDUIf-tcOliwrGh2S-TghivH33IcGQNM2HDDqRPqdBQ==
                            </body></html>
                            """,
                            "https://www.tickertape.in/mcp/login?session=secret-session");
                }
                return new TickertapeTransport.Exchange(400, Map.of(), "");
            }
            throw new AssertionError("unexpected GET " + url);
        }

        @Override
        public TickertapeTransport.Exchange post(String url, Map<String, String> headers, String body, String contentType) {
            if (url.contains("/oauth/register")) {
                registrationBody = body;
                return json(201, "{\"client_id\":\"cid\"}");
            }
            if (url.contains("/oauth/token")) {
                tokenBody = body;
                return json(200, """
                        {"access_token":"access-secret-token","refresh_token":"refresh-secret","expires_in":3600,"scope":"%s"}
                        """.formatted(tokenScope));
            }
            if (url.contains("/mcp")) {
                if (blocked) {
                    return new TickertapeTransport.Exchange(403, Map.of(), """
                            <!DOCTYPE HTML><html><head><title>403 ERROR</title></head><body>
                            The request could not be satisfied. Request blocked.
                            Generated by cloudfront (CloudFront)
                            Request ID: 3FDOdhX2OxTqnP_QIFhtsK_fhT7lfpDw9DCTl2-TGhcALo70aDbAig==
                            </body></html>
                            """);
                }
                mcpBodies.add(body == null ? "" : body);
                if (body != null && body.contains("notifications/initialized")) {
                    return new TickertapeTransport.Exchange(202, Map.of(), "");
                }
                if (body != null && body.contains("tools/list")) {
                    sessionOnList = "sess".equals(header(headers, "Mcp-Session-Id"));
                    return json(200, """
                            {"jsonrpc":"2.0","id":2,"result":{"tools":[
                              {"name":"get_portfolio","description":"Holdings","inputSchema":{"type":"object","properties":{}}},
                              {"name":"get_quote","description":"Quote","inputSchema":{"type":"object","properties":{"symbol":{"type":"string"}},"required":["symbol"]}},
                              {"name":"place_order","description":"Place a US equity order","inputSchema":{"type":"object","properties":{}}}
                            ]}}
                            """);
                }
                if (body != null && body.contains("get_quote")) {
                    return json(200, """
                            {"jsonrpc":"2.0","id":4,"result":{"content":[{"type":"text","text":"AAPL 100"}],"isError":false}}
                            """);
                }
                if (body != null && body.contains("get_portfolio")) {
                    return json(200, """
                            {"jsonrpc":"2.0","id":3,"result":{"content":[{"type":"text","text":"INFY 10 shares"}],"structuredContent":{"symbol":"INFY","quantity":10},"isError":false}}
                            """);
                }
                return new TickertapeTransport.Exchange(200, Map.of("mcp-session-id", List.of("sess")), """
                        {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":"2025-03-26","capabilities":{}}}
                        """);
            }
            throw new AssertionError("unexpected POST " + url);
        }

        private static String header(Map<String, String> headers, String name) {
            if (headers == null) return null;
            for (Map.Entry<String, String> entry : headers.entrySet()) {
                if (entry.getKey().equalsIgnoreCase(name)) return entry.getValue();
            }
            return null;
        }

        private static TickertapeTransport.Exchange json(int status, String body) {
            return new TickertapeTransport.Exchange(status, Map.of("content-type", List.of("application/json")), body);
        }
    }

    static final class MemoryStore implements TickertapeConnectionStore {
        String lastVerifier;
        private final Map<String, String> clients = new LinkedHashMap<>();
        private final Map<String, PendingAuth> states = new LinkedHashMap<>();
        int stateSaves;
        private final Map<String, Connection> connections = new LinkedHashMap<>();
        private final Map<String, Snapshot> snapshots = new LinkedHashMap<>();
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
            stateSaves++;
            this.states.put(state, new PendingAuth(userId, verifier, expiresAt, redirectUri));
        }

        @Override
        public Optional<PendingAuth> takeState(String state) {
            PendingAuth pending = states.remove(state);
            if (pending == null || pending.expiresAt().isBefore(Instant.now())) return Optional.empty();
            return Optional.of(pending);
        }

        @Override
        public void saveConnection(UUID userId, String broker, String accessToken, String refreshToken, Instant expiresAt, String scope) {
            connections.put(userId + "|" + broker, new Connection(accessToken, refreshToken, expiresAt, scope));
        }

        @Override
        public Optional<Connection> connection(UUID userId, String broker) {
            return Optional.ofNullable(connections.get(userId + "|" + broker));
        }

        @Override
        public void deleteConnection(UUID userId, String broker) {
            connections.remove(userId + "|" + broker);
        }

        @Override
        public void saveSnapshot(UUID userId, String broker, String symbol, String payload, Instant fetchedAt) {
            saves++;
            snapshots.put(userId + "|" + broker + "|" + symbol, new Snapshot(payload, fetchedAt));
        }

        @Override
        public Optional<Snapshot> snapshot(UUID userId, String broker, String symbol) {
            return Optional.ofNullable(snapshots.get(userId + "|" + broker + "|" + symbol));
        }
    }
}

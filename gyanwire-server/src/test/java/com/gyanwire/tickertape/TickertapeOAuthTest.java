package com.gyanwire.tickertape;

import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class TickertapeOAuthTest {

    @Test
    void usesTheRfc7636ChallengeVector() {
        assertThat(TickertapeOAuth.s256("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"))
                .isEqualTo("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    }

    @Test
    void authorizeUrlAsksOnlyForReadScopes() {
        String url = TickertapeOAuth.authorizeUrl(
                "https://auth.api.tickertape.in/oauth/authorize",
                "cid",
                "http://localhost:8080/api/integrations/tickertape/callback",
                "state-1",
                "challenge",
                "https://mcp.tickertape.in/mcp"
        );
        assertThat(url).startsWith("https://auth.api.tickertape.in/oauth/authorize?");
        assertThat(url).contains("response_type=code");
        assertThat(url).contains("client_id=cid");
        assertThat(url).contains("state=state-1");
        assertThat(url).contains("code_challenge=challenge");
        assertThat(url).contains("code_challenge_method=S256");
        assertThat(url).contains("resource=");
        assertThat(url).containsAnyOf("scope=market_data+portfolio", "scope=market_data%20portfolio");
        assertThat(url).doesNotContain("trade");
    }

    @Test
    void registrationIsAPublicClientWithReadScopes() {
        Map<String, Object> body = TickertapeOAuth.registrationBody(
                "http://localhost:8080/api/integrations/tickertape/callback");
        assertThat(body.get("scope")).isEqualTo("market_data portfolio");
        assertThat(body.get("token_endpoint_auth_method")).isEqualTo("none");
        assertThat(body.get("redirect_uris")).isEqualTo(
                java.util.List.of("http://localhost:8080/api/integrations/tickertape/callback"));
        assertThat(body.values().toString()).doesNotContain("trade");
    }

    @Test
    void rejectsAnAuthorizationHostThatIsNotTickertape() {
        assertThatThrownBy(() -> TickertapeOAuth.requireHttpsHost(
                "https://evil.example/oauth/authorize",
                "auth.api.tickertape.in"
        )).isInstanceOf(IllegalArgumentException.class);
        TickertapeOAuth.requireHttpsHost(
                "https://auth.api.tickertape.in/oauth/authorize",
                "auth.api.tickertape.in"
        );
    }
}

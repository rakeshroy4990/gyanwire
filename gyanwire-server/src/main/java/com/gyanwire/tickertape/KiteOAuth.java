package com.gyanwire.tickertape;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Public-client OAuth for the hosted Kite MCP server. Scope is default, and there is no refresh grant. */
public final class KiteOAuth {

    public static final String SCOPE = "default";
    public static final String BROKER = "kite";

    private KiteOAuth() {}

    public static String authorizeUrl(
            String endpoint,
            String clientId,
            String redirectUri,
            String state,
            String challenge,
            String resource
    ) {
        return endpoint + "?" + String.join("&",
                form("response_type", "code"),
                form("client_id", clientId),
                form("redirect_uri", redirectUri),
                form("scope", SCOPE),
                form("state", state),
                form("code_challenge", challenge),
                form("code_challenge_method", "S256"),
                form("resource", resource)
        );
    }

    public static Map<String, Object> registrationBody(String redirectUri) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("client_name", "Gyanwire");
        body.put("redirect_uris", List.of(redirectUri));
        body.put("grant_types", List.of("authorization_code"));
        body.put("response_types", List.of("code"));
        body.put("token_endpoint_auth_method", "none");
        body.put("scope", SCOPE);
        return body;
    }

    public static void requireHttpsHost(String url, String host) {
        URI uri = URI.create(url);
        if (!"https".equalsIgnoreCase(uri.getScheme())
                || uri.getHost() == null
                || !uri.getHost().equalsIgnoreCase(host)) {
            throw new IllegalArgumentException("Unexpected Kite host.");
        }
    }

    private static String form(String name, String value) {
        return URLEncoder.encode(name, StandardCharsets.UTF_8) + "="
                + URLEncoder.encode(value == null ? "" : value, StandardCharsets.UTF_8);
    }
}

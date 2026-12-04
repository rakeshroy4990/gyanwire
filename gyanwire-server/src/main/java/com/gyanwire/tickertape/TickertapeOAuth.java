package com.gyanwire.tickertape;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Public-client OAuth helpers. The requested scope is market data and portfolio. */
public final class TickertapeOAuth {

    public static final String SCOPE = "market_data portfolio";

    private TickertapeOAuth() {}

    public static String s256(String verifier) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(verifier.getBytes(StandardCharsets.US_ASCII));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(digest);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 is required.", ex);
        }
    }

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
        body.put("grant_types", List.of("authorization_code", "refresh_token"));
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
            throw new IllegalArgumentException("Unexpected Tickertape host.");
        }
    }

    private static String form(String name, String value) {
        return URLEncoder.encode(name, StandardCharsets.UTF_8) + "="
                + URLEncoder.encode(value == null ? "" : value, StandardCharsets.UTF_8);
    }
}

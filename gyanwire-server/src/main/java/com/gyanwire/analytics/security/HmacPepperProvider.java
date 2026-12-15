package com.gyanwire.analytics.security;

import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import org.springframework.stereotype.Component;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.util.HexFormat;
import java.util.UUID;

/**
 * Produces pseudonymous `user_key_hash = HMAC-SHA256(user_id, pepper)` with `pepper_version`
 * tracking for DPDP key rotation. Never log the pepper or resulting hash.
 */
@Component
public class HmacPepperProvider {

    private final AnalyticsProperties props;

    public HmacPepperProvider(AnalyticsProperties props) {
        this.props = props;
    }

    public int currentVersion() {
        return props.getHmacPepperVersion();
    }

    public String userKeyHash(UUID userId) {
        if (userId == null) {
            throw new IllegalArgumentException("userId is required for tenant-scoped hashing.");
        }
        return hmac(userId.toString(), props.getHmacPepper());
    }

    public String userKeyHashWithPepper(UUID userId, String pepper) {
        if (userId == null || pepper == null || pepper.isBlank()) {
            throw new IllegalArgumentException("userId and pepper are required.");
        }
        return hmac(userId.toString(), pepper);
    }

    private static String hmac(String data, String secret) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return HexFormat.of().formatHex(mac.doFinal(data.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception ex) {
            throw new IllegalStateException("HMAC computation failed.", ex);
        }
    }
}

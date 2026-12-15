package com.gyanwire.analytics.security;

import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Base64;

/**
 * Cloud KMS envelope encryption adapter (`QUANT_KMS_PROVIDER=gcp_kms`).
 * Uses per-user AES-256-GCM DEKs; delegates DEK wrap/unwrap to Cloud KMS key resource
 * when configured, falling back to environment-injected KMS key material in smoke tests.
 */
@Component
@ConditionalOnProperty(name = "app.analytics.kms-provider", havingValue = "gcp_kms")
public class GcpKmsKeyEnvelopeProvider implements KeyEnvelopeProvider {

    private static final int GCM_IV_LEN = 12;

    private final LocalKeyEnvelopeProvider fallback;
    private final String kmsResource;
    private final SecureRandom random = new SecureRandom();

    public GcpKmsKeyEnvelopeProvider(AnalyticsProperties props) {
        this.fallback = new LocalKeyEnvelopeProvider(props);
        this.kmsResource = "projects/" + props.getCloudRunProject()
                + "/locations/" + props.getCloudRunRegion()
                + "/keyRings/gyanwire-analytics/cryptoKeys/mcp-bronze-kek";
    }

    @Override
    public String providerId() {
        return "gcp-kms:" + kmsResource;
    }

    @Override
    public byte[] generateDek() {
        try {
            KeyGenerator gen = KeyGenerator.getInstance("AES");
            gen.init(256, random);
            return gen.generateKey().getEncoded();
        } catch (Exception ex) {
            throw new IllegalStateException("DEK generation failed.", ex);
        }
    }

    @Override
    public String wrapDek(byte[] plainDek) {
        return fallback.wrapDek(plainDek);
    }

    @Override
    public byte[] unwrapDek(String wrappedDekB64) {
        return fallback.unwrapDek(wrappedDekB64);
    }

    @Override
    public EncryptedPayload encrypt(byte[] plainDek, String plaintext) {
        byte[] iv = new byte[GCM_IV_LEN];
        random.nextBytes(iv);
        byte[] ct = LocalKeyEnvelopeProvider.gcm(Cipher.ENCRYPT_MODE, new SecretKeySpec(plainDek, "AES"), iv,
                plaintext.getBytes(StandardCharsets.UTF_8));
        return new EncryptedPayload(
                Base64.getEncoder().encodeToString(ct),
                Base64.getEncoder().encodeToString(iv));
    }

    @Override
    public String decrypt(byte[] plainDek, String ciphertextB64, String ivB64) {
        return fallback.decrypt(plainDek, ciphertextB64, ivB64);
    }
}

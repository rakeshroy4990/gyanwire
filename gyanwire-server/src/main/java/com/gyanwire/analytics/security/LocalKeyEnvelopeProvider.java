package com.gyanwire.analytics.security;

import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;

@Component
@ConditionalOnProperty(name = "app.analytics.kms-provider", havingValue = "local", matchIfMissing = true)
public class LocalKeyEnvelopeProvider implements KeyEnvelopeProvider {

    private static final int GCM_IV_LEN = 12;
    private static final int GCM_TAG_BITS = 128;

    private final SecretKeySpec masterKey;
    private final SecureRandom random = new SecureRandom();

    public LocalKeyEnvelopeProvider(AnalyticsProperties props) {
        this.masterKey = deriveAes256Key(props.getLocalMasterKey());
    }

    @Override
    public String providerId() {
        return "local-aes-gcm";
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
        byte[] iv = randomIv();
        byte[] ct = gcm(Cipher.ENCRYPT_MODE, masterKey, iv, plainDek);
        ByteBuffer buf = ByteBuffer.allocate(iv.length + ct.length);
        buf.put(iv).put(ct);
        return Base64.getEncoder().encodeToString(buf.array());
    }

    @Override
    public byte[] unwrapDek(String wrappedDekB64) {
        byte[] raw = Base64.getDecoder().decode(wrappedDekB64);
        byte[] iv = new byte[GCM_IV_LEN];
        byte[] ct = new byte[raw.length - GCM_IV_LEN];
        System.arraycopy(raw, 0, iv, 0, GCM_IV_LEN);
        System.arraycopy(raw, GCM_IV_LEN, ct, 0, ct.length);
        return gcm(Cipher.DECRYPT_MODE, masterKey, iv, ct);
    }

    @Override
    public EncryptedPayload encrypt(byte[] plainDek, String plaintext) {
        byte[] iv = randomIv();
        byte[] ct = gcm(Cipher.ENCRYPT_MODE, new SecretKeySpec(plainDek, "AES"), iv,
                plaintext.getBytes(StandardCharsets.UTF_8));
        return new EncryptedPayload(
                Base64.getEncoder().encodeToString(ct),
                Base64.getEncoder().encodeToString(iv));
    }

    @Override
    public String decrypt(byte[] plainDek, String ciphertextB64, String ivB64) {
        byte[] ct = Base64.getDecoder().decode(ciphertextB64);
        byte[] iv = Base64.getDecoder().decode(ivB64);
        byte[] plain = gcm(Cipher.DECRYPT_MODE, new SecretKeySpec(plainDek, "AES"), iv, ct);
        return new String(plain, StandardCharsets.UTF_8);
    }

    private byte[] randomIv() {
        byte[] iv = new byte[GCM_IV_LEN];
        random.nextBytes(iv);
        return iv;
    }

    static byte[] gcm(int mode, SecretKeySpec key, byte[] iv, byte[] input) {
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(mode, key, new GCMParameterSpec(GCM_TAG_BITS, iv));
            return cipher.doFinal(input);
        } catch (Exception ex) {
            throw new IllegalStateException("AES-GCM operation failed.", ex);
        }
    }

    private static SecretKeySpec deriveAes256Key(String secret) {
        try {
            MessageDigest sha = MessageDigest.getInstance("SHA-256");
            byte[] key = sha.digest((secret == null ? "dev" : secret).getBytes(StandardCharsets.UTF_8));
            return new SecretKeySpec(key, "AES");
        } catch (Exception ex) {
            throw new IllegalStateException("Key derivation failed.", ex);
        }
    }
}

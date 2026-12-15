package com.gyanwire.analytics.security;

/**
 * Per-user envelope encryption for Bronze MCP `payload_json` cells (AES-256-GCM).
 * Deleting a user's wrapped DEK cryptographically shreds archived Bronze payloads immediately.
 */
public interface KeyEnvelopeProvider {

    record EncryptedPayload(String ciphertextB64, String ivB64) {}

    String providerId();

    byte[] generateDek();

    String wrapDek(byte[] plainDek);

    byte[] unwrapDek(String wrappedDekB64);

    EncryptedPayload encrypt(byte[] plainDek, String plaintext);

    String decrypt(byte[] plainDek, String ciphertextB64, String ivB64);
}

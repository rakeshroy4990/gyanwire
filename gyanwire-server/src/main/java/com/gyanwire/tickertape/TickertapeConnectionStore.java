package com.gyanwire.tickertape;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

public interface TickertapeConnectionStore {

    Optional<String> clientId(String redirectUri);

    void saveClient(String redirectUri, String clientId);

    void saveState(String state, UUID userId, String verifier, Instant expiresAt, String redirectUri);

    Optional<PendingAuth> takeState(String state);

    void saveConnection(UUID userId, String accessToken, String refreshToken, Instant expiresAt, String scope);

    Optional<Connection> connection(UUID userId);

    void deleteConnection(UUID userId);

    void saveSnapshot(UUID userId, String symbol, String payload, Instant fetchedAt);

    Optional<Snapshot> snapshot(UUID userId, String symbol);

    record PendingAuth(UUID userId, String verifier, Instant expiresAt, String redirectUri) {}

    record Connection(String accessToken, String refreshToken, Instant expiresAt, String scope) {}

    record Snapshot(String payload, Instant fetchedAt) {}
}

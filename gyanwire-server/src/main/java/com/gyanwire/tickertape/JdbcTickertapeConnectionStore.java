package com.gyanwire.tickertape;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public class JdbcTickertapeConnectionStore implements TickertapeConnectionStore {

    private final JdbcTemplate jdbc;
    private final ApplicationEventPublisher events;

    public JdbcTickertapeConnectionStore(JdbcTemplate jdbc, ApplicationEventPublisher events) {
        this.jdbc = jdbc;
        this.events = events;
    }

    @Override
    public Optional<String> clientId(String redirectUri) {
        List<String> rows = jdbc.query(
                "SELECT client_id FROM tickertape_oauth_clients WHERE redirect_uri = ?",
                (rs, row) -> rs.getString(1),
                redirectUri
        );
        return rows.stream().findFirst();
    }

    @Override
    public void saveClient(String redirectUri, String clientId) {
        jdbc.update("""
                INSERT INTO tickertape_oauth_clients (redirect_uri, client_id)
                VALUES (?, ?)
                ON CONFLICT (redirect_uri) DO UPDATE SET client_id = EXCLUDED.client_id
                """, redirectUri, clientId);
    }

    @Override
    public void saveState(String state, UUID userId, String verifier, Instant expiresAt, String redirectUri) {
        jdbc.update("""
                INSERT INTO tickertape_oauth_states (state, user_id, code_verifier, redirect_uri, expires_at)
                VALUES (?, ?, ?, ?, ?)
                """, state, userId, verifier, redirectUri, Timestamp.from(expiresAt));
    }

    @Override
    public Optional<PendingAuth> takeState(String state) {
        List<PendingAuth> rows = jdbc.query("""
                DELETE FROM tickertape_oauth_states
                WHERE state = ?
                RETURNING user_id, code_verifier, expires_at, redirect_uri
                """, (rs, row) -> new PendingAuth(
                rs.getObject("user_id", UUID.class),
                rs.getString("code_verifier"),
                rs.getTimestamp("expires_at").toInstant(),
                rs.getString("redirect_uri")
        ), state);
        if (rows.isEmpty()) return Optional.empty();
        PendingAuth pending = rows.get(0);
        if (pending.expiresAt().isBefore(Instant.now())) return Optional.empty();
        return Optional.of(pending);
    }

    @Override
    public void saveConnection(UUID userId, String broker, String accessToken, String refreshToken, Instant expiresAt, String scope) {
        jdbc.update("""
                INSERT INTO tickertape_connections (user_id, broker, access_token, refresh_token, expires_at, scope)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT (user_id, broker) DO UPDATE SET
                    access_token = EXCLUDED.access_token,
                    refresh_token = EXCLUDED.refresh_token,
                    expires_at = EXCLUDED.expires_at,
                    scope = EXCLUDED.scope,
                    updated_at = now()
                """, userId, broker, accessToken, refreshToken, expiresAt == null ? null : Timestamp.from(expiresAt), scope);
    }

    @Override
    public Optional<Connection> connection(UUID userId, String broker) {
        List<Connection> rows = jdbc.query("""
                SELECT access_token, refresh_token, expires_at, scope
                FROM tickertape_connections
                WHERE user_id = ? AND broker = ?
                """, (rs, row) -> {
            Timestamp expires = rs.getTimestamp("expires_at");
            return new Connection(
                    rs.getString("access_token"),
                    rs.getString("refresh_token"),
                    expires == null ? null : expires.toInstant(),
                    rs.getString("scope")
            );
        }, userId, broker);
        return rows.stream().findFirst();
    }

    @Override
    public void deleteConnection(UUID userId, String broker) {
        jdbc.update("DELETE FROM tickertape_connections WHERE user_id = ? AND broker = ?", userId, broker);
    }

    @Override
    public void saveSnapshot(UUID userId, String broker, String symbol, String payload, Instant fetchedAt) {
        String sym = symbol == null ? "" : symbol;
        String previous = snapshot(userId, broker, sym).map(Snapshot::payload).orElse(null);
        jdbc.update("""
                INSERT INTO tickertape_snapshots (user_id, broker, symbol, payload, fetched_at)
                VALUES (?, ?, ?, ?::jsonb, ?)
                ON CONFLICT (user_id, broker, symbol) DO UPDATE SET
                    payload = EXCLUDED.payload,
                    fetched_at = EXCLUDED.fetched_at
                """, userId, broker, sym, payload, Timestamp.from(fetchedAt));
        if (events != null) {
            events.publishEvent(new McpSnapshotCapturedEvent(userId, broker, sym, payload, fetchedAt));
            if (sym.isEmpty()) {
                events.publishEvent(new ShareBookRefreshedEvent(userId, broker, previous, payload, fetchedAt));
            }
        }
    }

    @Override
    public Optional<Snapshot> snapshot(UUID userId, String broker, String symbol) {
        List<Snapshot> rows = jdbc.query("""
                SELECT payload::text, fetched_at
                FROM tickertape_snapshots
                WHERE user_id = ? AND broker = ? AND symbol = ?
                """, (rs, row) -> new Snapshot(
                rs.getString(1),
                rs.getTimestamp(2).toInstant()
        ), userId, broker, symbol == null ? "" : symbol);
        return rows.stream().findFirst();
    }
}

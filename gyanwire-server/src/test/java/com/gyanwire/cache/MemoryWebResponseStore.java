package com.gyanwire.cache;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/** JSON round-trip store for tests. Same shape as the database copy. */
public final class MemoryWebResponseStore implements WebResponseStore {

    private final ObjectMapper mapper = new ObjectMapper();
    private final ConcurrentHashMap<String, String> rows = new ConcurrentHashMap<>();

    @Override
    public void remember(String key, Object payload) {
        if (key == null || key.isBlank() || payload == null) return;
        try {
            rows.put(key, mapper.writeValueAsString(payload));
        } catch (Exception ignored) {
            // Match the live store: a bad payload is a miss, not a failure.
        }
    }

    @Override
    public <T> Optional<T> recall(String key, TypeReference<T> type) {
        String json = key == null ? null : rows.get(key);
        if (json == null || json.isBlank() || type == null) return Optional.empty();
        try {
            return Optional.of(mapper.readValue(json, type));
        } catch (Exception ignored) {
            return Optional.empty();
        }
    }
}

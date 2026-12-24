package com.gyanwire.tickertape;

import java.time.Instant;
import java.util.UUID;

/** Full-book snapshot replace. previousPayload is null on the first save. */
public record ShareBookRefreshedEvent(
        UUID userId,
        String broker,
        String previousPayload,
        String payloadJson,
        Instant fetchedAt
) {}

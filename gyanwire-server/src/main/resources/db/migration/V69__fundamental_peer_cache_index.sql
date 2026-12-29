-- Discover same-industry cached company snapshots without scanning all price history.
CREATE INDEX IF NOT EXISTS web_response_fundamental_peers_idx
    ON web_response_cache (lower(btrim(payload->>'sector')), lower(btrim(payload->>'industry')), fetched_at DESC, cache_key)
    WHERE cache_key LIKE '/api/analytics/fundamentals?symbol=%';

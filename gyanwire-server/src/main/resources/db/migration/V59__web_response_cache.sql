-- Last successful response for a Largest Holdings web call.
-- A failed refresh must keep this row so the page can still show figures.

CREATE TABLE IF NOT EXISTS web_response_cache (
    cache_key   TEXT PRIMARY KEY,
    payload     JSONB NOT NULL,
    fetched_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

SELECT gyanwire_lock('web_response_cache');

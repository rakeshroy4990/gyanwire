-- Keep the broker fill id so a later refresh does not record the same trade twice.

ALTER TABLE share_history_events
    ADD COLUMN IF NOT EXISTS source_id TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_share_history_events_source
    ON share_history_events (user_id, broker, source_id)
    WHERE source_id <> '';

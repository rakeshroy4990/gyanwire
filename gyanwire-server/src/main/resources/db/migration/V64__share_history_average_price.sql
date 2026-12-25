-- Keep the holding average on a sell so a later fill can still compute P&L.

ALTER TABLE share_history_events
    ADD COLUMN IF NOT EXISTS average_price DOUBLE PRECISION;

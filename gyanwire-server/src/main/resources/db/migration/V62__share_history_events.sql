-- Buy and sell rows inferred when a later broker refresh changes share quantity.

CREATE TABLE IF NOT EXISTS share_history_events (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    broker TEXT NOT NULL,
    symbol TEXT NOT NULL,
    side TEXT NOT NULL,
    quantity DOUBLE PRECISION NOT NULL,
    price DOUBLE PRECISION,
    pnl DOUBLE PRECISION,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT share_history_events_broker_chk CHECK (broker IN ('kite', 'tickertape')),
    CONSTRAINT share_history_events_side_chk CHECK (side IN ('buy', 'sell'))
);

CREATE INDEX IF NOT EXISTS idx_share_history_events_book
    ON share_history_events (user_id, broker, recorded_at DESC);

CREATE INDEX IF NOT EXISTS idx_share_history_events_symbol
    ON share_history_events (user_id, broker, symbol, recorded_at DESC);

SELECT gyanwire_lock('share_history_events');

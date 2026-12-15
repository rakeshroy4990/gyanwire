-- Last calculated dividends for a user's share-market MCP book (Kite / Tickertape).
-- Quantity × dividend per share is stored so Overview can show the last total on refresh.

CREATE TABLE IF NOT EXISTS portfolio_dividends (
    user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    broker     TEXT NOT NULL,
    payload    JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, broker),
    CONSTRAINT portfolio_dividends_broker_chk CHECK (broker IN ('kite', 'tickertape'))
);

SELECT gyanwire_lock('portfolio_dividends');

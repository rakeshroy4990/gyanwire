-- Last successful Tickertape download. A blocked refresh must not delete it.

CREATE TABLE IF NOT EXISTS tickertape_snapshots (
    user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    symbol TEXT NOT NULL DEFAULT '',
    payload JSONB NOT NULL,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, symbol)
);

SELECT gyanwire_lock('tickertape_snapshots');

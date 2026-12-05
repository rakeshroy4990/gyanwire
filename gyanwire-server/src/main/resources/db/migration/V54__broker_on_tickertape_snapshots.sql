-- One saved connection and download per broker. Existing rows are Tickertape.
-- Idempotent so a partial earlier attempt does not fail the next startup.

ALTER TABLE tickertape_connections
    ADD COLUMN IF NOT EXISTS broker TEXT NOT NULL DEFAULT 'tickertape';

ALTER TABLE tickertape_snapshots
    ADD COLUMN IF NOT EXISTS broker TEXT NOT NULL DEFAULT 'tickertape';

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'tickertape_connections'::regclass
          AND contype = 'p'
          AND pg_get_constraintdef(oid) NOT LIKE '%broker%'
    ) THEN
        ALTER TABLE tickertape_connections DROP CONSTRAINT tickertape_connections_pkey;
        ALTER TABLE tickertape_connections ADD PRIMARY KEY (user_id, broker);
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'tickertape_snapshots'::regclass
          AND contype = 'p'
          AND pg_get_constraintdef(oid) NOT LIKE '%broker%'
    ) THEN
        ALTER TABLE tickertape_snapshots DROP CONSTRAINT tickertape_snapshots_pkey;
        ALTER TABLE tickertape_snapshots ADD PRIMARY KEY (user_id, broker, symbol);
    END IF;
END $$;

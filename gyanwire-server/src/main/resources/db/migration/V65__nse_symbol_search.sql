-- Search columns for the NSE symbol and company-name catalog.

ALTER TABLE securities
    ADD COLUMN IF NOT EXISTS compact_name TEXT NOT NULL DEFAULT '';

ALTER TABLE securities
    ADD COLUMN IF NOT EXISTS core_name TEXT NOT NULL DEFAULT '';

ALTER TABLE securities
    ADD COLUMN IF NOT EXISTS search_vector tsvector;

CREATE INDEX IF NOT EXISTS idx_securities_search_vector
    ON securities USING GIN (search_vector);

CREATE INDEX IF NOT EXISTS idx_securities_compact_name
    ON securities (compact_name);

SELECT gyanwire_lock('securities');
SELECT gyanwire_lock('symbol_history');

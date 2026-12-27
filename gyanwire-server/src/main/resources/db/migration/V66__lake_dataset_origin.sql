ALTER TABLE lake_datasets
    ADD COLUMN data_origin TEXT NOT NULL DEFAULT 'UNKNOWN',
    ADD COLUMN provider TEXT NOT NULL DEFAULT '',
    ADD COLUMN effective_at TIMESTAMPTZ,
    ADD CONSTRAINT lake_datasets_data_origin_allowed
        CHECK (data_origin IN ('UNKNOWN', 'DEMO', 'VERIFIED_MARKET')),
    ADD CONSTRAINT lake_datasets_verified_provenance_required
        CHECK (data_origin <> 'VERIFIED_MARKET' OR (btrim(provider) <> '' AND effective_at IS NOT NULL));

-- Version 53 was already recorded when this script was inserted, and Flyway
-- repair updated that checksum without running these statements. This repeat
-- creates the Exa tables on databases that skipped them. Fresh databases
-- already have the tables from V53.

CREATE TABLE IF NOT EXISTS exa_oauth_clients (
    redirect_uri TEXT PRIMARY KEY,
    client_id TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS exa_oauth_states (
    state TEXT PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    code_verifier TEXT NOT NULL,
    redirect_uri TEXT NOT NULL,
    return_path TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS exa_connections (
    user_id UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    access_token TEXT NOT NULL,
    refresh_token TEXT,
    expires_at TIMESTAMPTZ,
    scope TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

SELECT gyanwire_lock('exa_oauth_clients');
SELECT gyanwire_lock('exa_oauth_states');
SELECT gyanwire_lock('exa_connections');

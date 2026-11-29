-- A collection exists only when someone chooses to keep a story.
-- Generating ideas or a plan does not insert a row here.

CREATE TABLE IF NOT EXISTS idea_collections (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users (id),
    news_url TEXT NOT NULL,
    url_hash TEXT NOT NULL,
    run_hash TEXT NOT NULL,
    title TEXT NOT NULL,
    industry TEXT,
    signal_type TEXT,
    why TEXT,
    source TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, url_hash)
);

CREATE INDEX IF NOT EXISTS idea_collections_user_updated_idx
    ON idea_collections (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idea_runs_user_url_hash_idx
    ON idea_runs (user_id, url_hash);

CREATE INDEX IF NOT EXISTS action_plans_user_url_hash_idx
    ON action_plans (user_id, news_url_hash);

SELECT gyanwire_lock('idea_collections');

-- MP4 renders of the news-short motion film (huashu-motion worker). One active job per user.
CREATE TABLE IF NOT EXISTS motion_renders (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    status TEXT NOT NULL,
    spec_json JSONB NOT NULL,
    file_path TEXT NULL,
    error TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ NULL,
    CONSTRAINT motion_renders_status_chk CHECK (status IN ('queued', 'running', 'ready', 'failed'))
);

CREATE INDEX IF NOT EXISTS motion_renders_user_idx ON motion_renders (user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS motion_renders_one_active_idx
    ON motion_renders (user_id) WHERE status IN ('queued', 'running');

SELECT gyanwire_lock('motion_renders');

CREATE TABLE IF NOT EXISTS story_briefs (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users (id),
    idea_id UUID NULL REFERENCES ideas (id) ON DELETE SET NULL,
    headline_hash TEXT NOT NULL,
    headline TEXT NOT NULL,
    brief_json JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS story_briefs_user_headline_idx
    ON story_briefs (user_id, headline_hash);

CREATE INDEX IF NOT EXISTS story_briefs_user_idea_idx
    ON story_briefs (user_id, idea_id);

SELECT gyanwire_lock('story_briefs');

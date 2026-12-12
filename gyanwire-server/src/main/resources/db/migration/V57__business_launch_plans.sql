ALTER TABLE action_plans
    ADD COLUMN IF NOT EXISTS idea_id UUID NULL,
    ADD COLUMN IF NOT EXISTS plan_track TEXT NULL,
    ADD COLUMN IF NOT EXISTS idea_snapshot_json JSONB NULL,
    ADD COLUMN IF NOT EXISTS visual_graph_json JSONB NULL,
    ADD COLUMN IF NOT EXISTS deliverables_json JSONB NULL,
    ADD COLUMN IF NOT EXISTS distribution_format TEXT NULL;

CREATE INDEX IF NOT EXISTS action_plans_idea_idx ON action_plans (idea_id) WHERE idea_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS action_plan_step_dossiers (
    plan_id UUID NOT NULL REFERENCES action_plans (id) ON DELETE CASCADE,
    step_key TEXT NOT NULL,
    dossier_json JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (plan_id, step_key)
);

SELECT gyanwire_lock('action_plan_step_dossiers');

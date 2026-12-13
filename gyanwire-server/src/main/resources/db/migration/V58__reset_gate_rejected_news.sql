-- Clear news items previously downgraded by the overly strict India-only gate prompt.
-- NewsQueryService.refreshRulesScores() re-detects signal_type and score automatically on next browse,
-- and the updated NewsClassifier re-scores visible rows cleanly.
UPDATE news_items
SET signal_type = 'other',
    scored_by = 'rules',
    opportunity_score = 0
WHERE scored_by = 'gate_rejected';

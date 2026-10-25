-- GitHub feed: more searched (stars) and downloaded (forks) packs, plus
-- rotation-friendly duplicates so claimPack cycles queries instead of
-- always landing the same mega-repos.

INSERT INTO research_industry_subs (industry_id, name, label, sort_order)
SELECT i.id, 'Downloads', 'Most forked / downloaded', 15
FROM research_industries i
WHERE i.name = 'GitHub'
ON CONFLICT (industry_id, name) DO UPDATE
SET label = EXCLUDED.label,
    sort_order = EXCLUDED.sort_order,
    deleted = FALSE,
    updated_at = NOW();

UPDATE research_industry_subs
SET label = 'Most searched / starred',
    updated_at = NOW()
WHERE name = 'Stars'
  AND industry_id = (SELECT id FROM research_industries WHERE name = 'GitHub');

-- Trending: recently updated among popular repos (sort=updated in the client).
UPDATE news_query_packs
SET query = 'stars:>1000',
    signal_type = 'updated',
    window_days = 30
WHERE industry = 'GitHub' AND sub = 'Trending';

-- Stars: keep a high floor and add a wider searched band for rotation.
UPDATE news_query_packs
SET query = 'stars:>20000',
    signal_type = 'stars'
WHERE industry = 'GitHub' AND sub = 'Stars';

-- Single-topic queries only. GitHub Search returns 422 for some
-- "topic:A OR topic:B qualifier" shapes, which blocked fork packs from ingesting.
INSERT INTO news_query_packs (industry, sub, signal_type, query, window_days, region)
SELECT v.industry, v.sub, v.signal_type, v.query, v.window_days, v.region
FROM (VALUES
    ('GitHub', 'Stars', 'stars', 'stars:>5000', 30, 'GLOBAL'),
    ('GitHub', 'Downloads', 'forks', 'forks:>10000', 30, 'GLOBAL'),
    ('GitHub', 'Downloads', 'forks', 'forks:>2000', 30, 'GLOBAL'),
    ('GitHub', NULL, 'forks', 'forks:>5000', 30, 'GLOBAL'),
    ('GitHub', 'AI', 'stars', 'topic:machine-learning stars:>1000', 30, 'GLOBAL'),
    ('GitHub', 'AI', 'forks', 'topic:llm forks:>500', 30, 'GLOBAL'),
    ('GitHub', 'AI', 'forks', 'topic:generative-ai forks:>500', 30, 'GLOBAL'),
    ('GitHub', 'DevTools', 'stars', 'topic:cli stars:>1000', 30, 'GLOBAL'),
    ('GitHub', 'DevTools', 'stars', 'topic:devtools stars:>1000', 30, 'GLOBAL'),
    ('GitHub', 'DevTools', 'forks', 'topic:developer-tools forks:>500', 30, 'GLOBAL'),
    ('GitHub', 'Web', 'stars', 'topic:web stars:>3000', 30, 'GLOBAL'),
    ('GitHub', 'Web', 'forks', 'topic:javascript forks:>2000', 30, 'GLOBAL'),
    ('GitHub', 'Web', 'forks', 'topic:typescript forks:>2000', 30, 'GLOBAL'),
    ('GitHub', 'Data', 'forks', 'topic:database forks:>500', 30, 'GLOBAL'),
    ('GitHub', 'Data', 'forks', 'topic:data-science forks:>500', 30, 'GLOBAL'),
    ('GitHub', 'Mobile', 'forks', 'topic:android forks:>500', 30, 'GLOBAL'),
    ('GitHub', 'Mobile', 'forks', 'topic:ios forks:>500', 30, 'GLOBAL'),
    ('GitHub', 'Mobile', 'forks', 'topic:flutter forks:>500', 30, 'GLOBAL')
) AS v(industry, sub, signal_type, query, window_days, region)
WHERE NOT EXISTS (
    SELECT 1 FROM news_query_packs p
    WHERE p.industry = v.industry
      AND p.sub IS NOT DISTINCT FROM v.sub
      AND p.query = v.query
);

-- Split any legacy OR topic packs left from V41/V43 into single-topic rows.
UPDATE news_query_packs
SET query = 'topic:machine-learning stars:>1000'
WHERE industry = 'GitHub' AND sub = 'AI'
  AND query LIKE '% OR %';

INSERT INTO news_query_packs (industry, sub, signal_type, query, window_days, region)
SELECT 'GitHub', 'AI', 'stars', q, 30, 'GLOBAL'
FROM (VALUES ('topic:llm stars:>1000'), ('topic:generative-ai stars:>1000')) AS t(q)
WHERE NOT EXISTS (
    SELECT 1 FROM news_query_packs p
    WHERE p.industry = 'GitHub' AND p.sub = 'AI' AND p.query = t.q
);

UPDATE news_query_packs
SET query = 'topic:javascript stars:>1000'
WHERE industry = 'GitHub' AND sub = 'Web'
  AND query LIKE '% OR %';

INSERT INTO news_query_packs (industry, sub, signal_type, query, window_days, region)
SELECT 'GitHub', 'Web', 'stars', q, 30, 'GLOBAL'
FROM (VALUES ('topic:typescript stars:>1000'), ('topic:web stars:>1000')) AS t(q)
WHERE NOT EXISTS (
    SELECT 1 FROM news_query_packs p
    WHERE p.industry = 'GitHub' AND p.sub = 'Web' AND p.query = t.q
);

UPDATE news_query_packs
SET query = 'topic:developer-tools stars:>1000'
WHERE industry = 'GitHub' AND sub = 'DevTools'
  AND query LIKE '% OR %';

INSERT INTO news_query_packs (industry, sub, signal_type, query, window_days, region)
SELECT 'GitHub', 'DevTools', 'stars', q, 30, 'GLOBAL'
FROM (VALUES ('topic:cli stars:>1000'), ('topic:devtools stars:>1000')) AS t(q)
WHERE NOT EXISTS (
    SELECT 1 FROM news_query_packs p
    WHERE p.industry = 'GitHub' AND p.sub = 'DevTools' AND p.query = t.q
);

UPDATE news_query_packs
SET query = 'topic:database stars:>1000'
WHERE industry = 'GitHub' AND sub = 'Data'
  AND query LIKE '% OR %';

INSERT INTO news_query_packs (industry, sub, signal_type, query, window_days, region)
SELECT 'GitHub', 'Data', 'stars', 'topic:data-science stars:>1000', 30, 'GLOBAL'
WHERE NOT EXISTS (
    SELECT 1 FROM news_query_packs p
    WHERE p.industry = 'GitHub' AND p.sub = 'Data' AND p.query = 'topic:data-science stars:>1000'
);

UPDATE news_query_packs
SET query = 'topic:android stars:>1000'
WHERE industry = 'GitHub' AND sub = 'Mobile'
  AND query LIKE '% OR %';

INSERT INTO news_query_packs (industry, sub, signal_type, query, window_days, region)
SELECT 'GitHub', 'Mobile', 'stars', q, 30, 'GLOBAL'
FROM (VALUES ('topic:ios stars:>1000'), ('topic:flutter stars:>1000')) AS t(q)
WHERE NOT EXISTS (
    SELECT 1 FROM news_query_packs p
    WHERE p.industry = 'GitHub' AND p.sub = 'Mobile' AND p.query = t.q
);

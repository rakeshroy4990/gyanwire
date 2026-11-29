-- Education research section: exams, EdTech, skills, higher education, and campus hiring.

INSERT INTO research_industries (name, label, sort_order)
VALUES ('Education', 'Education products', 8)
ON CONFLICT (name) DO UPDATE
SET label = EXCLUDED.label,
    sort_order = EXCLUDED.sort_order,
    deleted = FALSE,
    updated_at = NOW();

INSERT INTO research_industry_subs (industry_id, name, label, sort_order)
SELECT i.id, s.name, s.label, s.sort_order
FROM research_industries i
JOIN (
    VALUES
        ('Education', 'Exams', 'Exams products', 10),
        ('Education', 'EdTech', 'EdTech products', 20),
        ('Education', 'Skills', 'Skills products', 30),
        ('Education', 'Higher Ed', 'Higher Ed products', 40),
        ('Education', 'Jobs', 'Jobs products', 50)
) AS s(industry_name, name, label, sort_order)
  ON i.name = s.industry_name
ON CONFLICT (industry_id, name) DO UPDATE
SET label = EXCLUDED.label,
    sort_order = EXCLUDED.sort_order,
    deleted = FALSE,
    updated_at = NOW();

INSERT INTO news_sources (industry, sub, kind, name, url_template, region, weight, enabled, last_error)
VALUES
    ('Education', NULL, 'search_feed', 'Google News', 'https://news.google.com/rss/search?q={query}&hl=en-IN&gl=IN&ceid=IN:en', 'IN', 1.20, TRUE, NULL),
    ('Education', NULL, 'search_feed', 'Google News World', 'https://news.google.com/rss/search?q={query}&hl=en-US&gl=US&ceid=US:en', 'GLOBAL', 1.15, TRUE, NULL);

INSERT INTO news_query_packs (industry, sub, signal_type, query, window_days, region)
VALUES
    ('Education', NULL, 'regulation', '(CAT OR JEE OR NEET OR UPSC OR "board exam") (notification OR "admit card" OR syllabus OR pattern) India when:30d', 30, 'IN'),
    ('Education', NULL, 'launch', '(EdTech OR "online course" OR coaching) (launches OR unveils OR "rolls out" OR raises) India when:30d', 30, 'IN'),
    ('Education', NULL, 'approval', '(UGC OR AICTE OR NTA OR NIRF) (notification OR guidelines OR approves) India when:30d', 30, 'IN'),
    ('Education', 'Exams', 'regulation', '(CAT OR JEE OR NEET OR UPSC OR "board exam") (notification OR "admit card" OR syllabus OR pattern) India when:30d', 30, 'IN'),
    ('Education', 'Exams', 'regulation', '("admit card" OR "answer key" OR "exam pattern") (CAT OR JEE OR NEET OR UPSC) India when:30d', 30, 'IN'),
    ('Education', 'EdTech', 'launch', '(EdTech OR Unacademy OR "Physics Wallah" OR Adda247 OR "online course") (launches OR unveils OR "rolls out") India when:30d', 30, 'IN'),
    ('Education', 'EdTech', 'funding', '(EdTech OR coaching OR "online course") (raises OR funding OR "series a") India when:30d', 30, 'IN'),
    ('Education', 'Skills', 'launch', '(apprenticeship OR "Skill India" OR NSDC OR "short course") (launches OR scheme OR notification) India when:30d', 30, 'IN'),
    ('Education', 'Skills', 'approval', '("skill development" OR NSDC OR apprenticeship) (guidelines OR approves OR scheme) India when:30d', 30, 'IN'),
    ('Education', 'Higher Ed', 'approval', '(UGC OR AICTE OR NTA OR university) (notification OR guidelines OR approves) India when:30d', 30, 'IN'),
    ('Education', 'Higher Ed', 'regulation', '("higher education" OR admission OR NIRF) (notification OR guidelines OR "rolls out") India when:30d', 30, 'IN'),
    ('Education', 'Jobs', 'launch', '("campus placement" OR "campus hiring" OR "placement season") (launches OR starts OR notification) India when:30d', 30, 'IN'),
    ('Education', 'Jobs', 'approval', '("hiring scheme" OR "job scheme" OR "campus placement") (notification OR approves OR launches) India when:30d', 30, 'IN'),

    ('Education', NULL, 'regulation', '(CAT OR JEE OR NEET OR UPSC OR "board exam") (notification OR "admit card" OR syllabus OR pattern) when:30d', 30, 'GLOBAL'),
    ('Education', NULL, 'launch', '(EdTech OR "online course" OR coaching) (launches OR unveils OR "rolls out") when:30d', 30, 'GLOBAL'),
    ('Education', NULL, 'approval', '(university OR "higher education") (notification OR guidelines OR approves) when:30d', 30, 'GLOBAL'),
    ('Education', 'Exams', 'regulation', '(CAT OR JEE OR NEET OR UPSC OR "board exam") (notification OR "admit card" OR syllabus) when:30d', 30, 'GLOBAL'),
    ('Education', 'EdTech', 'launch', '(EdTech OR "online course" OR coaching) (launches OR unveils OR "rolls out") when:30d', 30, 'GLOBAL'),
    ('Education', 'Skills', 'launch', '(apprenticeship OR "skill development" OR "short course") (launches OR scheme OR notification) when:30d', 30, 'GLOBAL'),
    ('Education', 'Higher Ed', 'approval', '(UGC OR AICTE OR university OR "higher education") (notification OR guidelines OR approves) when:30d', 30, 'GLOBAL'),
    ('Education', 'Jobs', 'launch', '("campus placement" OR "campus hiring" OR "placement season") (launches OR starts OR notification) when:30d', 30, 'GLOBAL');

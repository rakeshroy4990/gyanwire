-- MedicalXpress pubDates end in "EST"/"EDT", which the parser rejected, so every row was
-- stored as date_estimated with published_at = first fetch. The feed is polled hourly and
-- only carries recent items, so that stamp is close to the real date; browse hides
-- date_estimated rows, which left Medical sub chips (e.g. Paediatrics) empty.
UPDATE news_items i
SET date_estimated = FALSE
FROM news_sources s
WHERE s.id = i.source_id
  AND s.name = 'MedicalXpress'
  AND i.date_estimated = TRUE
  AND i.sample = FALSE;

BEGIN;

CREATE TEMP TABLE news_excerpt_cleanup ON COMMIT DROP AS
SELECT n.id, n.paragraphs_json AS original,
  (
    SELECT COALESCE(jsonb_agg(item.value ORDER BY item.ord), '[]'::jsonb)
    FROM jsonb_array_elements(n.paragraphs_json) WITH ORDINALITY AS item(value, ord)
    WHERE lower(trim(item.value #>> '{}')) NOT IN ('share article', 'print article', 'copy link', 'read more', 'listen to this article')
      AND NOT (
        item.ord = jsonb_array_length(n.paragraphs_json)
        AND jsonb_array_length(regexp_split_to_array(trim(item.value #>> '{}'), '\s+')) <= 8
        AND trim(item.value #>> '{}') !~ '[.!?]$'
      )
  ) AS cleaned
FROM news_articles n
WHERE n.status IN ('published', 'archived');

CREATE TEMP TABLE news_excerpt_positions ON COMMIT DROP AS
SELECT id, old_index,
  (row_number() OVER (PARTITION BY id ORDER BY old_index) - 1)::int AS new_index
FROM (
  SELECT c.id, (item.ord - 1)::int AS old_index
  FROM news_excerpt_cleanup c
  CROSS JOIN LATERAL jsonb_array_elements(c.original) WITH ORDINALITY AS item(value, ord)
  WHERE lower(trim(item.value #>> '{}')) NOT IN ('share article', 'print article', 'copy link', 'read more', 'listen to this article')
    AND NOT (
      item.ord = jsonb_array_length(c.original)
      AND jsonb_array_length(regexp_split_to_array(trim(item.value #>> '{}'), '\s+')) <= 8
      AND trim(item.value #>> '{}') !~ '[.!?]$'
    )
) kept;

DELETE FROM sentences s
USING news_excerpt_cleanup c
WHERE s.article_id = c.id
  AND s.paragraph_index > 0
  AND NOT EXISTS (
    SELECT 1 FROM news_excerpt_positions p
    WHERE p.id = s.article_id AND p.old_index = s.paragraph_index - 1
  );

UPDATE sentences s
SET paragraph_index = p.new_index + 1
FROM news_excerpt_positions p
WHERE s.article_id = p.id AND s.paragraph_index = p.old_index + 1;

UPDATE news_articles n
SET paragraphs_json = c.cleaned
FROM news_excerpt_cleanup c
WHERE n.id = c.id;

COMMIT;

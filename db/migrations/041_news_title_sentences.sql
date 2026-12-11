BEGIN;

-- Give every published News title its own sentence so the reader can open
-- the same translation and word-level analysis used for article paragraphs.
UPDATE sentences body
SET paragraph_index = body.paragraph_index + 100000
WHERE body.article_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM sentences title
    WHERE title.article_id = body.article_id AND title.id = body.article_id || '-title'
  );

UPDATE sentences
SET paragraph_index = paragraph_index - 99999
WHERE article_id IS NOT NULL AND paragraph_index >= 100000;

INSERT INTO sentences (id, article_id, paragraph_index, sentence_index, source_text)
SELECT n.id || '-title', n.id, 0, 0, n.title
FROM news_articles n
WHERE NOT EXISTS (SELECT 1 FROM sentences s WHERE s.id = n.id || '-title');

COMMIT;

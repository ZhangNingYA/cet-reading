BEGIN;

DELETE FROM reading_progress
WHERE board = 'news'
  AND item_id IN ('news-bbad1fdd7855bb90a2a3', 'news-fed82a17f3cf17233a84', 'news-49779bbb09e2252902f9');

WITH deleted AS (
  DELETE FROM news_articles
  WHERE id IN ('news-bbad1fdd7855bb90a2a3', 'news-fed82a17f3cf17233a84', 'news-49779bbb09e2252902f9')
  RETURNING batch_at
)
UPDATE news_batches
SET status = 'partial', attempts = 0, started_at = NOW(), finished_at = NULL,
    reason = '学习材料调整，待补充替换文章', audit_json = '{}'
WHERE scheduled_at IN (SELECT DISTINCT batch_at FROM deleted);

COMMIT;

BEGIN;

WITH archived AS (
  UPDATE news_articles
  SET status = 'archived'
  WHERE id IN (
    'news-d3fe8c969f80c5cfb01c', 'news-250d98a437a30bdcf8c6', 'news-0ebdd6c0b5ac2edeaf65',
    'news-e097ff2496c35b01b672', 'news-d5e43b983d8fc989ff6c', 'news-b04e2ca0a28c99ef31ff',
    'news-98b1fb3176c46fbed648', 'news-b739ae2fa8b4c735dde8', 'news-6ebffd81253ee23f91d0',
    'news-c2e8245f98f08a47d04e', 'news-2d63c86cfffcea1fe8b2'
  )
  AND status = 'published'
  RETURNING batch_at
)
UPDATE news_batches
SET status = 'partial', attempts = 0, started_at = NOW(), finished_at = NULL,
    reason = '学习材料调整，待补充替换文章'
WHERE scheduled_at IN (SELECT DISTINCT batch_at FROM archived);

COMMIT;

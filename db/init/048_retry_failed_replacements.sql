BEGIN;

UPDATE news_batches
SET status = 'partial', attempts = 0, finished_at = NULL,
    reason = '学习材料调整，待补充替换文章'
WHERE scheduled_at IN (
  '2026-12-06T03:00:00Z'::timestamptz,
  '2026-12-05T03:00:00Z'::timestamptz,
  '2026-12-04T22:00:00Z'::timestamptz
)
AND status IN ('partial', 'failed');

COMMIT;

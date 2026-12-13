BEGIN;

UPDATE news_batches
SET status = 'partial', attempts = 0, finished_at = NULL,
    reason = '学习材料调整，待补充替换文章'
WHERE reason LIKE '学习材料调整%'
  AND status IN ('partial', 'failed');

COMMIT;

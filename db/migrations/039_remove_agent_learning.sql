BEGIN;

-- Remove the Agent learning and News subsystem from databases created before
-- the feature was removed from the source schema.
DELETE FROM reading_progress WHERE board = 'news';
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'analysis_priority_target' AND column_name = 'source_type'
  ) THEN
    DELETE FROM analysis_priority_target WHERE source_type = 'news';
  END IF;
END $$;

DROP TABLE IF EXISTS learning_progress_archive;
DROP TABLE IF EXISTS learning_progress;
DROP TABLE IF EXISTS learning_profiles;
DROP TABLE IF EXISTS learning_images;
DROP TABLE IF EXISTS learning_legacy_archive;
DROP TABLE IF EXISTS learning_runs;
DROP TABLE IF EXISTS learning_candidates;
DROP TABLE IF EXISTS learning_state;

ALTER TABLE sentences DROP CONSTRAINT IF EXISTS sentences_one_owner;
DROP INDEX IF EXISTS sentences_article_position;
DELETE FROM sentences WHERE paper_id IS NULL;
ALTER TABLE sentences DROP COLUMN IF EXISTS article_id;
ALTER TABLE sentences ALTER COLUMN paper_id SET NOT NULL;

DROP TABLE IF EXISTS analysis_news_priorities;
DROP TABLE IF EXISTS news_articles;
DROP TABLE IF EXISTS news_batches;

ALTER TABLE analysis_priority_target DROP CONSTRAINT IF EXISTS analysis_priority_target_source_type_check;
ALTER TABLE analysis_priority_target DROP COLUMN IF EXISTS source_type;
DO $$
BEGIN
  IF to_regclass('public.analysis_priority_target') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conname = 'analysis_priority_target_paper_id_fkey'
         AND conrelid = 'public.analysis_priority_target'::regclass
     ) THEN
    ALTER TABLE analysis_priority_target
      ADD CONSTRAINT analysis_priority_target_paper_id_fkey
      FOREIGN KEY (paper_id) REFERENCES papers(id) ON DELETE CASCADE;
  END IF;
END $$;

ALTER TABLE reading_progress DROP CONSTRAINT IF EXISTS reading_progress_board_check;
DO $$
BEGIN
  IF to_regclass('public.reading_progress') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conname = 'reading_progress_board_check'
         AND conrelid = 'public.reading_progress'::regclass
     ) THEN
    ALTER TABLE reading_progress
      ADD CONSTRAINT reading_progress_board_check CHECK (board IN ('cet4', 'cet6', 'postgraduate'));
  END IF;
END $$;

COMMIT;

BEGIN;

ALTER TABLE news_articles
  ADD COLUMN IF NOT EXISTS study_profile TEXT NOT NULL DEFAULT 'guided',
  ADD COLUMN IF NOT EXISTS study_reason TEXT NOT NULL DEFAULT '';

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'news_articles_study_profile') THEN
    ALTER TABLE news_articles ADD CONSTRAINT news_articles_study_profile
      CHECK (study_profile IN ('daily', 'guided', 'challenge'));
  END IF;
END $$;

COMMIT;

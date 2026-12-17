BEGIN;

CREATE TABLE IF NOT EXISTS reading_completions (
  board TEXT NOT NULL CHECK (board IN ('cet4', 'cet6', 'postgraduate', 'news')),
  item_id TEXT NOT NULL,
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (board, item_id)
);

COMMIT;

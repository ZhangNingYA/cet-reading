BEGIN;

ALTER TABLE reading_progress DROP CONSTRAINT IF EXISTS reading_progress_board_check;
ALTER TABLE reading_progress
  ADD CONSTRAINT reading_progress_board_check
  CHECK (board IN ('cet4', 'cet6', 'postgraduate', 'news'));

COMMIT;

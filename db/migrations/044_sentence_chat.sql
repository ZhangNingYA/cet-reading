BEGIN;

CREATE TABLE IF NOT EXISTS sentence_chat_messages (
  id BIGSERIAL PRIMARY KEY,
  sentence_id TEXT NOT NULL REFERENCES sentences(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 16000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS sentence_chat_messages_sentence
  ON sentence_chat_messages (sentence_id, created_at, id);

COMMIT;

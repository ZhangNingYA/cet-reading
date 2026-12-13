import type { Pool } from 'pg';
import type { SentenceChatContext, SentenceChatMessage } from '@cet-reading/contracts/sentence-chat';
import { pool } from './store.js';

type SentenceChatMessageRow = SentenceChatMessage & { createdAt: string };

export async function getSentenceChatContext(sentenceId: string, db: Pick<Pool, 'query'> = pool): Promise<SentenceChatContext | null> {
  const result = await db.query<SentenceChatContext>(
    `WITH target AS (
       SELECT paper_id, article_id, section_id FROM sentences WHERE id = $1
     ), ordered AS (
       SELECT s.id, s.source_text, s.article_id, s.paper_id, s.section_id,
              LAG(s.source_text) OVER w AS previous_sentence,
              LEAD(s.source_text) OVER w AS next_sentence
       FROM sentences s
       LEFT JOIN papers p ON p.id = s.paper_id
       LEFT JOIN news_articles n ON n.id = s.article_id
       CROSS JOIN target t
       WHERE ((t.paper_id IS NOT NULL AND s.paper_id = t.paper_id AND s.section_id IS NOT DISTINCT FROM t.section_id)
          OR (t.article_id IS NOT NULL AND s.article_id = t.article_id))
         AND ((p.id IS NOT NULL AND p.status = 'published' AND p.content_state = 'local')
           OR (n.id IS NOT NULL AND n.status = 'published'))
         AND NOT EXISTS (
           SELECT 1 FROM shared_paper_sections shared
           WHERE shared.paper_id = s.paper_id AND shared.section_id = s.section_id
         )
       WINDOW w AS (PARTITION BY s.paper_id, s.article_id, s.section_id ORDER BY s.paragraph_index, s.sentence_index)
     )
     SELECT o.id AS "sentenceId", COALESCE(p.title, n.title) AS title, ps.title AS "sectionTitle",
            o.previous_sentence AS "previousSentence", o.source_text AS "currentSentence",
            o.next_sentence AS "nextSentence"
     FROM ordered o
     LEFT JOIN papers p ON p.id = o.paper_id
     LEFT JOIN news_articles n ON n.id = o.article_id
     LEFT JOIN paper_sections ps ON ps.id = o.section_id
     WHERE o.id = $1`,
    [sentenceId],
  );
  return result.rows[0] ?? null;
}

export async function getSentenceChatMessages(sentenceId: string, db: Pick<Pool, 'query'> = pool): Promise<SentenceChatMessageRow[]> {
  const result = await db.query<SentenceChatMessageRow>(
    `SELECT role, content, created_at AS "createdAt"
     FROM sentence_chat_messages WHERE sentence_id = $1 ORDER BY created_at, id`,
    [sentenceId],
  );
  return result.rows;
}

export async function saveSentenceChatExchange(sentenceId: string, question: string, answer: string, db: Pick<Pool, 'query'> = pool) {
  await db.query(
    `INSERT INTO sentence_chat_messages (sentence_id, role, content)
     VALUES ($1, 'user', $2), ($1, 'assistant', $3)`,
    [sentenceId, question, answer],
  );
}

export async function clearSentenceChatMessages(sentenceId: string, db: Pick<Pool, 'query'> = pool) {
  await db.query('DELETE FROM sentence_chat_messages WHERE sentence_id = $1', [sentenceId]);
}

export async function listSentenceChatStatus(sentenceIds: string[], db: Pick<Pool, 'query'> = pool) {
  if (!sentenceIds.length) return [];
  const result = await db.query<{ sentenceId: string }>(
    `SELECT DISTINCT sentence_id AS "sentenceId"
     FROM sentence_chat_messages WHERE sentence_id = ANY($1::text[])`,
    [sentenceIds],
  );
  return result.rows.map(row => row.sentenceId);
}

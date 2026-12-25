import type { FastifyInstance } from 'fastify';
import { NEWS_HOURS, newsDay, newsSlot } from '@cet-reading/contracts/news';
import { contextHash, sourceHash } from '@cet-reading/contracts';
import type { PaperView, SentenceView } from '@cet-reading/contracts/exam';
import { presentPaper, readingContent } from '@cet-reading/contracts/shared-reading';
import { getCachedAnalysis, getStoredPaper, pool } from './store.js';

const path = '/api/sentence';
type Target =
  | { source: 'news'; date: string; article: number }
  | { source: 'cet4' | 'cet6'; date: string; set: number; section: string; passage: number };

function positive(value: string | undefined) {
  return value === undefined ? 1 : /^[1-9]\d{0,3}$/.test(value) ? Number(value) : 0;
}

function parseQuery(query: Record<string, string>) {
  if (Object.values(query).some(value => typeof value !== 'string')) return null;
  const { source = 'news', direction = 'current' } = query;
  const sentence = positive(query.sentence);
  if (!sentence || !['current', 'previous', 'next'].includes(direction)) return null;
  let target: Target;
  if (source === 'news') {
    const date = query.date ?? newsDay(new Date());
    const article = positive(query.article);
    if (!article || article > NEWS_HOURS.length) return null;
    try { newsSlot(date, NEWS_HOURS[article - 1]); } catch { return null; }
    target = { source, date, article };
  } else if (source === 'cet4' || source === 'cet6') {
    const { date, section = 'reading' } = query;
    const set = positive(query.set);
    const passage = positive(query.passage);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(date) || !set || !passage ||
        !['reading', 'matching', 'cloze', 'writing'].includes(section)) return null;
    target = { source, date, set, section, passage };
  } else return null;
  if (Object.keys(query).some(key => !Object.hasOwn(target, key) && key !== 'sentence' && key !== 'direction')) return null;
  return { target, sentence, direction };
}

type Entry = Pick<SentenceView, 'id' | 'source' | 'sectionId'>;
type Paper = Pick<PaperView, 'id' | 'title' | 'reference_paper_id' | 'sections' | 'sentences' | 'variant'>;
type Passage = {
  id: string; title: string; sectionId: string | null;
  contextTitle: string; sentences: Entry[]; selectedSection: string | null;
};

async function findPassage(target: Target): Promise<Passage | undefined> {
  if (target.source === 'news') {
    const result = await pool.query<{ id: string; title: string; sentences: Entry[] }>(
      `SELECT n.id,n.title,
              (SELECT json_agg(json_build_object('id',s.id,'source',s.source_text,'sectionId',NULL)
                               ORDER BY s.paragraph_index,s.sentence_index)
                 FROM sentences s WHERE s.article_id=n.id) AS sentences
         FROM news_articles n WHERE n.batch_at=$1 AND n.status='published'
         ORDER BY n.selection_kind,n.published_at DESC,n.id LIMIT 1`,
      [newsSlot(target.date, NEWS_HOURS[target.article - 1])],
    );
    const news = result.rows[0];
    if (!news) return;
    return { ...news, sentences: news.sentences ?? [], contextTitle: news.title, sectionId: null, selectedSection: null };
  }

  const [year, month] = target.date.split('-').map(Number);
  const edition = await pool.query<{ id: string }>(
    `SELECT id FROM papers WHERE exam_level=$1 AND year=$2 AND month=$3 AND set_no=$4
       AND NOT is_demo AND status='published' AND content_state='local'`,
    [target.source.toUpperCase(), year, month, target.set],
  );
  if (!edition.rows.length) return;
  const paper: Paper | null = await getStoredPaper(edition.rows[0].id);
  if (!paper) return;
  const reference: Paper | null = paper.reference_paper_id ? await getStoredPaper(paper.reference_paper_id) : null;
  return paperPassage(paper, reference, target.section, target.passage);
}

export function paperPassage(paper: Paper, reference: Paper | null, kind: string, number: number): Passage | undefined {
  const section = paper.sections.filter(item => item.kind === kind)[number - 1];
  if (!section) return;
  const visible = presentPaper(paper, reference);
  // The same passage can have a different position in the original set.
  if (reference && visible.sections.find(item => item.id === section.id)?.reference) {
    const content = readingContent(section);
    const original = reference.sections.find(item => readingContent(item) === content);
    if (!original) return;
    return { id: paper.id, title: paper.title, sectionId: section.id, contextTitle: reference.title,
      sentences: reference.sentences, selectedSection: original.id };
  }
  return { id: paper.id, title: paper.title, sectionId: section.id, contextTitle: paper.title,
    sentences: visible.sentences, selectedSection: section.id };
}

export function registerSentenceApi(app: FastifyInstance, store = { findPassage, getCachedAnalysis }) {
  app.get<{ Querystring: Record<string, string> }>(path, async (request, reply) => {
    reply.header('Access-Control-Allow-Origin', '*').header('Cache-Control', 'no-store');
    const input = parseQuery(request.query);
    if (!input) return reply.code(400).send({ error: 'invalid_parameters' });
    const { target, sentence, direction } = input;
    const passage = await store.findPassage(target);
    if (!passage) return reply.code(404).send({ error: 'passage_not_found' });
    const entries = passage.sentences.filter(item => item.sectionId === passage.selectedSection);
    const total = entries.length;
    const number = sentence + (direction === 'next' ? 1 : direction === 'previous' ? -1 : 0);
    if (sentence > total || number < 1 || number > total) {
      return reply.code(404).send({ error: 'sentence_not_found', total });
    }
    const entry = entries[number - 1];
    // Navigation stays within a passage, but cache context spans the whole visible paper.
    const index = passage.sentences.indexOf(entry);
    const hash = contextHash({
      title: passage.contextTitle,
      previousSentence: passage.sentences[index - 1]?.source ?? null,
      nextSentence: passage.sentences[index + 1]?.source ?? null,
    });
    const analysis = await store.getCachedAnalysis(entry.id, sourceHash(entry.source), hash, entry.source,
      target.source === 'news' ? 'news' : 'paper');
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(target)) params.set(key, String(value));
    const link = (n: number) => {
      params.set('sentence', String(n));
      return path + '?' + params;
    };
    return {
      ...target, id: passage.id, title: passage.title, sectionId: passage.sectionId,
      sentenceId: entry.id, sentence: number, total, text: entry.source,
      analysis: analysis ?? null, status: analysis ? 'ready' : 'not_cached',
      previous: number > 1 ? link(number - 1) : null,
      next: number < total ? link(number + 1) : null,
    };
  });
}

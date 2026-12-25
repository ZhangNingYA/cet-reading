import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { tsImport } from 'tsx/esm/api';
import { contextHash, sourceHash } from '../../packages/contracts/dist/index.js';

const { registerSentenceApi, paperPassage } = await tsImport('../../apps/api/src/sentence-api.ts', import.meta.url);
const url = '/api/sentence';
const news = {
  id: 'article', title: 'Headline', contextTitle: 'Headline', sectionId: null, selectedSection: null,
  sentences: ['Headline', 'First.', 'Last.'].map((source, i) => ({ id: String(i), source, sectionId: null })),
};

function server(t, findPassage, getCachedAnalysis = async () => undefined) {
  const app = Fastify();
  registerSentenceApi(app, { findPassage, getCachedAnalysis });
  t.after(() => app.close());
  return app;
}

test('news title is first and links preserve date and slot without carrying direction', async t => {
  const app = server(t, async target => {
    assert.deepEqual(target, { source: 'news', date: '2026-12-25', article: 2 });
    return news;
  }, async (id, hash, context, text, kind) => {
    assert.equal(kind, 'news');
    return { translation: '翻译', tokens: [] };
  });
  const response = await app.inject(url + '?date=2026-12-25&article=2&sentence=2&direction=previous');
  assert.equal(response.headers['access-control-allow-origin'], '*');
  const first = response.json();
  assert.equal(first.text, 'Headline');
  assert.equal(first.previous, null);
  assert.equal(first.status, 'ready');
  assert.equal(first.analysis.translation, '翻译');
  const second = (await app.inject(first.next)).json();
  assert.equal(second.sentence, 2);
  assert.equal(second.text, 'First.');
  assert.equal((await app.inject(second.previous)).json().sentence, 1);
  assert.equal((await app.inject(second.next)).json().next, null);
});

test('shared CET reading uses the original section, with full-paper cache context and passage-only navigation', async t => {
  const section = (id, text) => ({ id, kind: 'reading', paragraphs: [text], questions: [] });
  const original = { id: 'a', title: 'Original', sections: [section('r1', 'One.'), section('r2', 'Two.')],
    sentences: [{ sectionId: 'r1', source: 'One.', id: 'first' }, { sectionId: 'r2', source: 'Two.', id: 'second' }] };
  const paper = { id: 'b', title: 'Other', reference_paper_id: 'a', sections: [section('r3', 'Two.')], sentences: [] };
  const app = server(t, async target => {
    assert.deepEqual(target, { source: 'cet6', date: '2023-03', set: 3, section: 'reading', passage: 1 });
    return paperPassage(paper, original, target.section, target.passage);
  }, async (...args) => {
    assert.deepEqual(args, ['second', sourceHash('Two.'), contextHash({
      title: 'Original', previousSentence: 'One.', nextSentence: null,
    }), 'Two.', 'paper']);
  });
  const result = (await app.inject(url + '?source=cet6&date=2023-03&set=3')).json();
  assert.equal(result.sectionId, 'r3');
  assert.equal(result.sentenceId, 'second');
  assert.equal(result.status, 'not_cached');
  assert.equal(result.analysis, null);
  assert.equal(result.total, 1);
  assert.equal(result.previous, null);
  assert.equal(result.next, null);
});

test('CET4 accepts explicit passage selection and returns 404 for missing passages or out-of-range moves', async t => {
  const app = server(t, async target => {
    if (target.source === 'news') return news;
    assert.deepEqual(target, { source: 'cet4', date: '2026-06', set: 2, section: 'reading', passage: 2 });
    return undefined;
  });
  assert.equal((await app.inject(url + '?source=cet4&date=2026-06&set=2&passage=2')).statusCode, 404);
  for (const query of ['direction=previous', 'sentence=3&direction=next', 'sentence=4&direction=previous']) {
    assert.equal((await app.inject(url + '?' + query)).statusCode, 404);
  }
  const second = (await app.inject(url + '?direction=next')).json();
  assert.equal(second.sentence, 2);
  assert.equal(second.article, 1);
});

test('invalid or ambiguous parameters are rejected before looking up data', async t => {
  const app = server(t, () => assert.fail('unexpected lookup'));
  for (const query of ['date=2026-02-29', 'article=4', 'set=2', 'sentence=0', 'sentence=2.5',
    'sentence=1&sentence=2', 'direction=back', 'source=cet4', 'source=cet6&date=2026-13',
    'source=cet4&date=2025-12&article=2', 'regenerate=true', 'source=other']) {
    assert.equal((await app.inject(url + '?' + query)).statusCode, 400, query);
  }
});

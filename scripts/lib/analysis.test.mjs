import assert from 'node:assert/strict';
import test from 'node:test';
import { buildAnalysis, buildNewsAnalysis, hasWordTokens, tokenize, validateAnalysis, validateNewsAnalysis } from '@cet-reading/contracts';
import { readConfig } from '@cet-reading/contracts/config';
import { source, tokens, raw } from './fixtures/analysis.mjs';
const word = {
  kind: 'word', expression: 'attribute', meaning: '把……归因于', usage: '此处用作及物动词。',
  ranges: [{ tokenStart: 1, tokenEnd: 2 }],
};
const phrase = {
  kind: 'phrase', expression: 'attribute … to …', meaning: '把……归因于……', usage: 'attribute A to B。',
  ranges: [{ tokenStart: 1, tokenEnd: 2 }, { tokenStart: 3, tokenEnd: 4 }],
};

test('only English letter tokens qualify for word-by-word analysis', () => {
  assert.equal(hasWordTokens('选择与陈述相对应的段落。'), false);
  assert.equal(hasWordTokens('_________________________'), false);
  assert.equal(hasWordTokens('2025-12'), false);
  assert.equal(hasWordTokens('Choose paragraph 4.'), true);
});

test('reports expected and received word indexes to guide model repair', () => {
  const incomplete = raw();
  incomplete.words[0].index = 2;
  assert.throws(() => buildAnalysis(source, incomplete), /expected indexes \[0, 1, 2, 3, 4, 5\], received \[2, 1, 2, 3, 4, 5\]/);
});

test('supports both selected words and discontinuous collocations tied to source tokens', () => {
  const analysis = buildAnalysis(source, raw([word, phrase]));
  assert.deepEqual(analysis.vocabulary, [word, phrase]);
  assert.deepEqual(validateAnalysis(source, analysis), analysis);
});

test('news analysis annotates every word for click-to-meaning lookup', () => {
  const newsSource = 'AI changes jobs quickly.';
  const words = tokenize(newsSource).filter(token => token.kind === 'word');
  const analysis = buildNewsAnalysis(newsSource, {
    translation: '人工智能快速改变工作岗位。',
    words: words.map(word => ({ index: word.index, lemma: word.text.toLowerCase(), pos: '词汇', contextMeaning: `${word.text} 的语境释义` })),
    vocabulary: [],
  });
  assert.equal(analysis.tokens.filter(token => token.kind === 'word').every(token => token.contextMeaning), true);
  assert.deepEqual(validateNewsAnalysis(newsSource, analysis), analysis);
});

test('accepts no key vocabulary and reads old cached analyses without the new field', () => {
  const analysis = buildAnalysis(source, raw());
  assert.deepEqual(analysis.vocabulary, []);
  const { vocabulary, ...legacy } = analysis;
  assert.deepEqual(validateAnalysis(source, legacy), legacy);
  const incomplete = raw();
  delete incomplete.vocabulary;
  assert.throws(() => buildAnalysis(source, incomplete), /vocabulary/);
});

test('rejects fabricated token positions, overlapping ranges and mislabeled words/phrases', () => {
  for (const invalid of [
    { ...phrase, ranges: [{ tokenStart: 1, tokenEnd: 100 }] },
    { ...phrase, ranges: [{ tokenStart: 3, tokenEnd: 2 }] },
    { ...phrase, ranges: [{ tokenStart: 1, tokenEnd: 4 }, { tokenStart: 3, tokenEnd: 4 }] },
    { ...phrase, ranges: [{ tokenStart: 1, tokenEnd: 2 }] },
    { ...word, ranges: [{ tokenStart: 1, tokenEnd: 4 }] },
  ]) {
    assert.throws(() => buildAnalysis(source, raw([invalid])), /Vocabulary/);
    const cached = { ...buildAnalysis(source, raw()), vocabulary: [invalid] };
    assert.throws(() => validateAnalysis(source, cached), /Vocabulary/);
  }
});

test('rejects an empty token range used for an implied grammar component', () => {
  const analysis = raw([word]);
  analysis.grammar.components = [{ role: 'subject', tokenStart: 0, tokenEnd: 0, explanation: '省略的主语。' }];
  assert.throws(() => buildAnalysis(source, analysis), /tokenEnd/);
});

test('requires actual grammar analysis instead of silently inventing a main clause or predicate', () => {
  for (const field of ['clauses', 'components']) {
    const incomplete = raw();
    incomplete.grammar[field] = [];
    assert.throws(() => buildAnalysis(source, incomplete), new RegExp(field));
  }
});

test('rejects generic grammar explanations in both new answers and old cached results', () => {
  for (const [field, explanation] of [
    ['clauses', '句子主要成分'], ['clauses', ' 句子主要成分。 '],
    ['components', '句子主干'], ['components', '主语部分'], ['components', '作用'],
  ]) {
    const answer = raw(); answer.grammar[field][0].explanation = explanation;
    assert.throws(() => buildAnalysis(source, answer), /placeholder/);
    const cached = buildAnalysis(source, raw()); cached.grammar[field][0].explanation = explanation;
    assert.throws(() => validateAnalysis(source, cached), /placeholder/);
  }
});

test('rejects grammar ranges outside the source or containing only punctuation, including cached results', () => {
  for (const range of [
    { tokenStart: 0, tokenEnd: tokens.length + 1 },
    { tokenStart: tokens.length - 1, tokenEnd: tokens.length },
    { tokenStart: 3, tokenEnd: 2 },
  ]) {
    const answer = raw(); Object.assign(answer.grammar.clauses[0], range);
    assert.throws(() => buildAnalysis(source, answer), /Grammar range/);
    const cached = buildAnalysis(source, raw()); Object.assign(cached.grammar.clauses[0], range);
    assert.throws(() => validateAnalysis(source, cached), /Grammar range/);
  }
});

test('versions grammar prompts while allowing validated results from both earlier versions', () => {
  const config = readConfig({ AI_DRY_RUN: 'true', PROMPT_VERSION: 'custom-v2' });
  assert.equal(config.promptVersion, 'custom-v2-vocabulary-v1-grammar-v2');
  assert.deepEqual(config.cachePromptVersions, [config.promptVersion, 'custom-v2-vocabulary-v1', 'custom-v2']);
});

test('configures a separate high-reasoning model for regeneration', () => {
  const config = readConfig({
    AI_DRY_RUN: 'false', AI_MODEL: 'fast-model', AI_API_URL: 'https://model.test/v1', AI_API_KEY: 'test-key',
  });
  assert.equal(config.regenerationModel, 'gpt-6.1-sol');
  assert.equal(config.regenerationReasoningEffort, 'xhigh');
});

test('allows both generation and repair to finish inside a bounded three-minute budget', () => {
  const config = readConfig({ AI_DRY_RUN: 'true' });
  assert.equal(config.requestTimeoutMs, 180000);
  assert.equal(config.leaseSeconds, 210);
  assert.throws(() => readConfig({ AI_DRY_RUN: 'true', JOB_LEASE_SECONDS: '194' }), /lease.*timeout/);
  assert.throws(() => readConfig({ AI_DRY_RUN: 'true', AI_REQUEST_TIMEOUT_MS: '180001' }), /180000/);
  assert.equal(readConfig({ AI_DRY_RUN: 'true', AI_REQUEST_TIMEOUT_MS: '90000', JOB_LEASE_SECONDS: '120' }).leaseSeconds, 120);
  assert.equal(readConfig({ AI_DRY_RUN: 'true', AI_REQUEST_TIMEOUT_MS: '45000' }).requestTimeoutMs, 45000);
});

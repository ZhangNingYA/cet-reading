import { createHash } from 'node:crypto';
import { z } from 'zod';
import { hasWordTokens, tokenize } from './tokens.js';
export { hasWordTokens, tokenize } from './tokens.js';

export const BaseTokenSchema = z.object({
  index: z.number().int().nonnegative(),
  text: z.string().min(1),
  kind: z.enum(['word', 'punctuation']),
  charStart: z.number().int().nonnegative(),
  charEnd: z.number().int().positive(),
});

export const TokenSchema = BaseTokenSchema.extend({
  lemma: z.string().optional(),
  pos: z.string().optional(),
  contextMeaning: z.string().optional(),
}).strict();

const RangeSchema = z.object({
  tokenStart: z.number().int().nonnegative(),
  tokenEnd: z.number().int().positive(),
  explanation: z.string().min(1),
});

const FinalGrammarSchema = z.object({
  sentenceType: z.string().min(1),
  tense: z.string().min(1),
  voice: z.string().min(1),
  clauses: z.array(RangeSchema.extend({ type: z.string().min(1) }).strict()).min(1),
  components: z.array(RangeSchema.extend({
    role: z.enum(['subject', 'predicate', 'object', 'complement', 'modifier', 'connector']),
  }).strict()).min(1),
}).strict();

export const AIWordSchema = z.object({
  index: z.number().int().nonnegative(),
  lemma: z.string().min(1),
  pos: z.string().min(1),
  contextMeaning: z.string().min(1),
}).strict();

export const VocabularyItemSchema = z.object({
  kind: z.enum(['word', 'phrase']),
  expression: z.string().min(1).max(160),
  meaning: z.string().min(1).max(300),
  usage: z.string().min(1).max(300),
  ranges: z.array(z.object({
    tokenStart: z.number().int().nonnegative(),
    tokenEnd: z.number().int().positive(),
  }).strict()).min(1).max(3),
}).strict();

export const AIAnalysisSchema = z.object({
  translation: z.string().min(1),
  pattern: z.string().min(1),
  grammar: z.object({
    sentenceType: z.string().min(1),
    tense: z.string().min(1),
    voice: z.string().min(1),
    clauses: z.array(RangeSchema.extend({ type: z.string().min(1) }).strict()).min(1),
    components: z.array(RangeSchema.extend({ role: z.string().min(1) }).strict()).min(1),
  }).strict(),
  words: z.array(AIWordSchema).min(1),
  vocabulary: z.array(VocabularyItemSchema).max(6),
  keyPoints: z.array(z.string().min(1)).min(1),
}).strict();

export const SentenceAnalysisSchema = z.object({
  translation: z.string().min(1),
  pattern: z.string().min(1),
  grammar: FinalGrammarSchema,
  tokens: z.array(TokenSchema).min(1),
  vocabulary: z.array(VocabularyItemSchema).max(6).optional(),
  keyPoints: z.array(z.string().min(1)).min(1),
}).strict();

// News articles use a lighter reading aid. Keep this separate from the exam
// analysis contract so paper intensive reading continues to include grammar
// and sentence-pattern explanations.
export const NewsAIAnalysisSchema = z.object({
  translation: z.string().min(1),
  words: z.array(AIWordSchema).min(1),
  vocabulary: z.array(VocabularyItemSchema).max(6),
}).strict();

export const NewsSentenceAnalysisSchema = z.object({
  translation: z.string().min(1),
  tokens: z.array(TokenSchema).min(1),
  vocabulary: z.array(VocabularyItemSchema).max(6),
}).strict();

export const QuestionAnalysisSchema = z.object({
  questionType: z.enum(['reading', 'matching']),
  questionTranslation: z.string().min(1),
  focus: z.string().min(1),
  options: z.array(z.object({
    key: z.string().min(1),
    translation: z.string().min(1),
    analysis: z.string().min(1),
    correct: z.boolean(),
  }).strict()).min(2),
  correctAnswer: z.string().min(1),
  evidence: z.array(z.object({
    location: z.string().min(1),
    excerpt: z.string().min(1),
    explanation: z.string().min(1),
  }).strict()).min(1),
  reasoning: z.string().min(1),
  traps: z.array(z.string().min(1)).min(1),
  steps: z.array(z.string().min(1)).min(1),
}).strict();

export type BaseToken = z.infer<typeof BaseTokenSchema>;
export type Token = z.infer<typeof TokenSchema>;
export type AIAnalysis = z.infer<typeof AIAnalysisSchema>;
export type SentenceAnalysis = z.infer<typeof SentenceAnalysisSchema>;
export type NewsAIAnalysis = z.infer<typeof NewsAIAnalysisSchema>;
export type NewsSentenceAnalysis = z.infer<typeof NewsSentenceAnalysisSchema>;
export type QuestionAnalysis = z.infer<typeof QuestionAnalysisSchema>;
export type JobStatus = 'pending' | 'running' | 'succeeded' | 'failed';
export type AnalysisMode = 'demo' | 'ai';

export function sourceHash(source: string): string {
  return createHash('sha256').update(source).digest('hex');
}

export function contextHash(context: { title: string; previousSentence: string | null; nextSentence: string | null; contentKind?: 'paper' | 'news' }): string {
  // The source kind is carried in context_json for prompt routing, while the
  // cache identity stays compatible with existing sentence context hashes.
  return sourceHash(JSON.stringify({
    title: context.title,
    previousSentence: context.previousSentence,
    nextSentence: context.nextSentence,
  }));
}

function ensureChineseTranslation(translation: string, source: string) {
  if ((translation.match(/\p{Script=Han}/gu) ?? []).length < 2 ||
      /MYMEMORY|AVAILABLE FREE TRANSLATIONS|\b(?:undefined|null)\b|^\s*(?:ERROR|WARNING)\s*:/i.test(translation) ||
      translation.includes(source)) {
    throw new Error('Translation is an error message or untranslated source');
  }
}

function ensureVocabularyRanges(tokens: BaseToken[], vocabulary: z.infer<typeof VocabularyItemSchema>[] = []) {
  for (const [itemIndex, item] of vocabulary.entries()) {
    let previousEnd = -1;
    let wordCount = 0;
    for (const range of item.ranges) {
      if (range.tokenStart >= range.tokenEnd || range.tokenEnd > tokens.length || range.tokenStart < previousEnd) {
        throw new Error(`Vocabulary ranges must be ordered, non-overlapping and inside the source; vocabulary[${itemIndex}] (${item.expression}), ranges=${JSON.stringify(item.ranges)}`);
      }
      wordCount += tokens.slice(range.tokenStart, range.tokenEnd).filter(token => token.kind === 'word').length;
      previousEnd = range.tokenEnd;
    }
    if (item.kind === 'word' ? wordCount !== 1 : wordCount < 2) {
      throw new Error(`Vocabulary must match one source word or a phrase of at least two words; vocabulary[${itemIndex}] (${item.expression}), kind=${item.kind}, actualWords=${wordCount}, ranges=${JSON.stringify(item.ranges)}`);
    }
  }
}

function ensureGrammarRanges(tokens: BaseToken[], grammar: SentenceAnalysis['grammar']) {
  const placeholders = new Set([
    '句子主要成分', '句子主干', '主语部分', '谓语及其补充成分',
    '成分作用', '作用', '主句', '从句类型',
  ]);
  const ranges = [
    ...grammar.clauses.map((range, index) => ({ range, path: `grammar.clauses[${index}]` })),
    ...grammar.components.map((range, index) => ({ range, path: `grammar.components[${index}]` })),
  ];
  for (const { range, path } of ranges) {
    if (range.tokenStart >= range.tokenEnd || range.tokenEnd > tokens.length ||
        !tokens.slice(range.tokenStart, range.tokenEnd).some(token => token.kind === 'word')) {
      throw new Error(`Grammar range [${range.tokenStart}, ${range.tokenEnd}) must contain a source word and stay inside the ${tokens.length} source tokens; field=${path}`);
    }
    const explanation = range.explanation.replace(/[\s，。！？、：；,.!?:;]/gu, '');
    if (!explanation || placeholders.has(explanation)) {
      throw new Error(`Grammar explanation must describe the actual source words and their role, not a placeholder; field=${path}.explanation`);
    }
  }
}

export function buildAnalysis(source: string, raw: unknown): SentenceAnalysis {
  const ai = AIAnalysisSchema.parse(raw);
  const baseTokens = tokenize(source);
  const expectedWordIndexes = baseTokens.filter((token) => token.kind === 'word').map((token) => token.index);
  const receivedWordIndexes = ai.words.map((word) => word.index);
  if (new Set(receivedWordIndexes).size !== expectedWordIndexes.length ||
      expectedWordIndexes.some((index) => !receivedWordIndexes.includes(index)) ||
      receivedWordIndexes.some((index) => !expectedWordIndexes.includes(index))) {
    throw new Error(`AI word explanations do not match source word tokens: expected indexes [${expectedWordIndexes.join(', ')}], received [${receivedWordIndexes.join(', ')}]`);
  }
  const words = new Map(ai.words.map((word) => [word.index, word]));
  const tokens = baseTokens.map((token) => {
    if (token.kind === 'punctuation') return token;
    const word = words.get(token.index);
    if (!word) throw new Error(`AI did not explain word token ${token.index}`);
    return { ...token, lemma: word.lemma, pos: word.pos, contextMeaning: word.contextMeaning };
  });
  if (words.size !== baseTokens.filter((token) => token.kind === 'word').length) {
    throw new Error('AI word explanations do not match the source word count');
  }
  const normaliseRole = (role: string) => {
    const value = role.trim().toLowerCase().replaceAll('_', ' ');
    if (value.includes('subject') || value.includes('主语')) return 'subject' as const;
    if (value.includes('predicate') || value.includes('谓语')) return 'predicate' as const;
    if (value.includes('object complement') || value.includes('object-complement') || value.includes('宾语补足')) return 'complement' as const;
    if (value.includes('object') || value.includes('宾语')) return 'object' as const;
    if (value.includes('complement') || value.includes('补语') || value.includes('表语')) return 'complement' as const;
    if (value.includes('connector') || value.includes('连接')) return 'connector' as const;
    return 'modifier' as const;
  };
  const clauses = ai.grammar.clauses;
  const components = ai.grammar.components.map((component) => ({ ...component, role: normaliseRole(component.role) }));
  ensureGrammarRanges(baseTokens, { ...ai.grammar, clauses, components });
  ensureChineseTranslation(ai.translation, source);
  ensureVocabularyRanges(baseTokens, ai.vocabulary);
  return SentenceAnalysisSchema.parse({
    translation: ai.translation,
    pattern: ai.pattern,
    grammar: { ...ai.grammar, clauses, components },
    tokens,
    vocabulary: ai.vocabulary,
    keyPoints: ai.keyPoints,
  });
}

export function validateAnalysis(source: string, value: unknown): SentenceAnalysis {
  const analysis = SentenceAnalysisSchema.parse(value);
  const expected = tokenize(source);
  if (analysis.tokens.length !== expected.length) throw new Error('Token count does not match the source');
  for (const [index, token] of analysis.tokens.entries()) {
    const base = expected[index]!;
    for (const field of ['index', 'text', 'kind', 'charStart', 'charEnd'] as const) {
      if (token[field] !== base[field]) throw new Error(`Token ${index} does not match the source`);
    }
  }
  ensureChineseTranslation(analysis.translation, source);
  ensureGrammarRanges(expected, analysis.grammar);
  ensureVocabularyRanges(expected, analysis.vocabulary);
  return analysis;
}

export function buildNewsAnalysis(source: string, raw: unknown): NewsSentenceAnalysis {
  const ai = NewsAIAnalysisSchema.parse(raw);
  const baseTokens = tokenize(source);
  const expectedWordIndexes = baseTokens.filter((token) => token.kind === 'word').map((token) => token.index);
  const receivedWordIndexes = ai.words.map((word) => word.index);
  if (new Set(receivedWordIndexes).size !== expectedWordIndexes.length ||
      expectedWordIndexes.some((index) => !receivedWordIndexes.includes(index)) ||
      receivedWordIndexes.some((index) => !expectedWordIndexes.includes(index))) {
    throw new Error(`AI word explanations do not match source word tokens: expected indexes [${expectedWordIndexes.join(', ')}], received [${receivedWordIndexes.join(', ')}]`);
  }
  const words = new Map(ai.words.map((word) => [word.index, word]));
  const tokens = baseTokens.map((token) => {
    if (token.kind === 'punctuation') return token;
    const word = words.get(token.index);
    if (!word) throw new Error(`AI did not explain word token ${token.index}`);
    return { ...token, lemma: word.lemma, pos: word.pos, contextMeaning: word.contextMeaning };
  });
  ensureChineseTranslation(ai.translation, source);
  ensureVocabularyRanges(tokens, ai.vocabulary);
  return NewsSentenceAnalysisSchema.parse({
    translation: ai.translation,
    tokens,
    vocabulary: ai.vocabulary,
  });
}

export function validateNewsAnalysis(source: string, value: unknown): NewsSentenceAnalysis {
  const analysis = NewsSentenceAnalysisSchema.parse(value);
  const expected = tokenize(source);
  if (analysis.tokens.length !== expected.length) throw new Error('Token count does not match the source');
  for (const [index, token] of analysis.tokens.entries()) {
    const base = expected[index]!;
    for (const field of ['index', 'text', 'kind', 'charStart', 'charEnd'] as const) {
      if (token[field] !== base[field]) throw new Error(`Token ${index} does not match the source`);
    }
  }
  ensureChineseTranslation(analysis.translation, source);
  ensureVocabularyRanges(expected, analysis.vocabulary);
  return analysis;
}

export function validateQuestionAnalysis(value: unknown, expected?: {
  questionType: 'reading' | 'matching';
  options: { key: string }[];
  answer: string;
  paragraphs: string[];
}): QuestionAnalysis {
  const analysis = QuestionAnalysisSchema.parse(value);
  if (!expected) return analysis;
  if (analysis.questionType !== expected.questionType) throw new Error('Question analysis type does not match input');
  const optionKeys = expected.options.map(option => option.key);
  const resultKeys = analysis.options.map(option => option.key);
  if (resultKeys.length !== optionKeys.length || new Set(resultKeys).size !== resultKeys.length ||
    optionKeys.some(key => !resultKeys.includes(key))) throw new Error('Question analysis options do not match input');
  if (analysis.correctAnswer !== expected.answer || analysis.options.filter(option => option.correct).length !== 1 ||
    !analysis.options.some(option => option.key === expected.answer && option.correct)) {
    throw new Error('Question analysis answer does not match reference answer');
  }
  const normalizeQuote = (text: string) => text.normalize('NFKC')
    .replace(/[’‘]/gu, "'").replace(/[“”]/gu, '"').replace(/\s+/gu, ' ').trim();
  if (!analysis.evidence.some(item => expected.paragraphs.some(paragraph =>
    normalizeQuote(paragraph).includes(normalizeQuote(item.excerpt))))) {
    throw new Error('Question analysis evidence is not quoted from the source passage');
  }
  return analysis;
}

export * from './exam.js';
export * from './sentence-chat.js';

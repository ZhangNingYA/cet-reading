import { z } from 'zod';

export const SENTENCE_CHAT_QUESTION_LIMIT = 2000;
export const SENTENCE_CHAT_ANSWER_LIMIT = 16000;
export const SENTENCE_CHAT_HISTORY_LIMIT = 20;
export const SENTENCE_CHAT_HISTORY_CHARACTERS = 40000;
export const SENTENCE_CHAT_CONTEXT_LIMIT = 12000;

const identifier = z.string().trim().min(1).max(260).refine(value => !/[\u0000-\u001f]/.test(value));

export const SentenceChatRequestSchema = z.object({
  sentenceId: identifier,
  question: z.string().trim().min(1).max(SENTENCE_CHAT_QUESTION_LIMIT),
}).strict();

export const SentenceChatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(SENTENCE_CHAT_ANSWER_LIMIT),
}).strict();

export type SentenceChatRequest = z.infer<typeof SentenceChatRequestSchema>;
export type SentenceChatMessage = z.infer<typeof SentenceChatMessageSchema>;
export type SentenceChatContext = {
  sentenceId: string;
  title: string;
  sectionTitle?: string;
  previousSentence?: string | null;
  currentSentence: string;
  nextSentence?: string | null;
};
export type SentenceChatEvent =
  | { type: 'start' | 'ping' | 'done' }
  | { type: 'delta'; text: string }
  | { type: 'error'; error: string };

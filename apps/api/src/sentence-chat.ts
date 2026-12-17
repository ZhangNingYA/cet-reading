import { PassThrough } from 'node:stream';
import { once } from 'node:events';
import type { FastifyInstance } from 'fastify';
import type { RuntimeConfig } from '@cet-reading/contracts/config';
import {
  SENTENCE_CHAT_ANSWER_LIMIT,
  SENTENCE_CHAT_CONTEXT_LIMIT,
  SENTENCE_CHAT_HISTORY_CHARACTERS,
  SENTENCE_CHAT_HISTORY_LIMIT,
  SentenceChatRequestSchema,
  type SentenceChatContext,
  type SentenceChatEvent,
  type SentenceChatMessage,
} from '@cet-reading/contracts/sentence-chat';
import { readArticleChatCompletion, ArticleChatError } from './article-chat.js';
import {
  clearSentenceChatMessages,
  getSentenceChatContext,
  getSentenceChatMessages,
  listSentenceChatStatus,
  saveSentenceChatExchange,
} from './sentence-chat-store.js';

type SentenceChatConfig = Pick<RuntimeConfig, 'mode' | 'apiUrl' | 'apiKey' | 'model' | 'chatModel' | 'requestTimeoutMs'>;

function recentHistory(messages: SentenceChatMessage[]) {
  const recent = messages.slice(-SENTENCE_CHAT_HISTORY_LIMIT);
  while (recent.reduce((sum, message) => sum + message.content.length, 0) > SENTENCE_CHAT_HISTORY_CHARACTERS) recent.splice(0, 2);
  return recent;
}

export function buildSentenceChatMessages(context: SentenceChatContext, history: SentenceChatMessage[], question: string) {
  const contextText = JSON.stringify({
    title: context.title,
    section: context.sectionTitle || undefined,
    previous: context.previousSentence || undefined,
    current: context.currentSentence,
    next: context.nextSentence || undefined,
  });
  if (contextText.length > SENTENCE_CHAT_CONTEXT_LIMIT) throw new ArticleChatError('article_too_long');
  return [
    { role: 'system', content: [
      '你是一位细致的英语阅读助教，专门解释读者当前指出的这一句话。默认用自然、清晰的中文回答，必要时保留英文短引文。',
      '你只能依据提供的上一句、当前句和下一句回答，不要编造上下文之外的事实。',
      '先直接回答读者的问题，再结合当前句的词义、指代、逻辑关系或语法说明。需要时指出上一句和下一句怎样帮助理解当前句。',
      '问题涉及单词或短语时说明它在当前句中的具体含义。问题涉及整句时给出自然中文意思，并解释关键结构。',
      '回答使用短段落或编号，不要输出 Markdown 表格、HTML 或代码块。',
    ].join('\n') },
    { role: 'user', content: `以下是这句话的相邻语境：\n<sentence-context>\n${contextText}\n</sentence-context>` },
    ...recentHistory(history),
    { role: 'user', content: question },
  ];
}

async function* answerSentenceChat(context: SentenceChatContext, history: SentenceChatMessage[], question: string, config: SentenceChatConfig, signal: AbortSignal) {
  const messages = buildSentenceChatMessages(context, history, question);
  const models = [...new Set([config.chatModel, config.model].filter(Boolean))];
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      let received = false;
      try {
        const response = await fetch(`${config.apiUrl.replace(/\/+$/, '')}/chat/completions`, {
          method: 'POST', signal,
          headers: { 'content-type': 'application/json', authorization: `Bearer ${config.apiKey}` },
          body: JSON.stringify({ model, messages, stream: true, temperature: 0.3 }),
        });
        if (response.ok) {
          for await (const text of readArticleChatCompletion(response)) {
            received = true;
            yield text;
          }
          return;
        }
        const modelUnavailable = [400, 404, 422].includes(response.status);
        const retryable = [408, 429, 500, 502, 503, 504].includes(response.status);
        await response.body?.cancel();
        if (modelUnavailable && model !== models.at(-1)) break;
        if (attempt || !retryable) {
          if (attempt && retryable && model !== models.at(-1)) break;
          throw new ArticleChatError('chat_unavailable');
        }
      } catch (error) {
        if (signal.aborted || received) throw error;
        if (attempt) {
          if (model !== models.at(-1) && (!(error instanceof ArticleChatError) || ['chat_failed', 'chat_incomplete', 'chat_unavailable'].includes(error.code))) break;
          throw error;
        }
        if (error instanceof ArticleChatError && !['chat_failed', 'chat_incomplete'].includes(error.code)) throw error;
      }
    }
  }
  throw new ArticleChatError('chat_unavailable');
}

export function registerSentenceChat(app: FastifyInstance, dependencies: { config: SentenceChatConfig; maxConcurrent?: number } ) {
  const { config, maxConcurrent = 2 } = dependencies;
  let active = 0;
  app.get<{ Params: { sentenceId: string } }>('/api/sentence-chat/:sentenceId', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const context = await getSentenceChatContext(request.params.sentenceId);
    if (!context) return reply.code(404).send({ error: 'sentence_not_found' });
    return { context, messages: await getSentenceChatMessages(request.params.sentenceId) };
  });
  app.get<{ Querystring: { sentenceIds?: string } }>('/api/sentence-chat/status', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const sentenceIds = (request.query.sentenceIds || '').split(',').filter(Boolean);
    if (sentenceIds.length > 300 || sentenceIds.some(id => id.length > 260 || /[\u0000-\u001f]/.test(id))) return reply.code(400).send({ error: 'invalid_sentence_ids' });
    return { sentenceIds: await listSentenceChatStatus(sentenceIds) };
  });
  app.delete<{ Params: { sentenceId: string } }>('/api/sentence-chat/:sentenceId', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const context = await getSentenceChatContext(request.params.sentenceId);
    if (!context) return reply.code(404).send({ error: 'sentence_not_found' });
    await clearSentenceChatMessages(request.params.sentenceId);
    return { ok: true };
  });
  app.post<{ Body: unknown }>('/api/sentence-chat', { bodyLimit: 64_000 }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const parsed = SentenceChatRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_chat_request' });
    if (config.mode !== 'ai' || !config.apiUrl || !config.apiKey || (!config.chatModel && !config.model)) return reply.code(503).send({ error: 'chat_unavailable' });
    if (active >= maxConcurrent) return reply.code(429).send({ error: 'chat_busy' });
    const context = await getSentenceChatContext(parsed.data.sentenceId);
    if (!context) return reply.code(404).send({ error: 'sentence_not_found' });
    const history = (await getSentenceChatMessages(parsed.data.sentenceId)).map(({ role, content }) => ({ role, content }));
    active += 1;
    const controller = new AbortController();
    const stream = new PassThrough();
    const timeout = setTimeout(() => controller.abort(new ArticleChatError('chat_timeout')), config.requestTimeoutMs);
    const disconnected = () => { if (!reply.raw.writableEnded) controller.abort(); };
    reply.raw.once('close', disconnected);
    const send = async (event: SentenceChatEvent) => {
      if (stream.destroyed) throw new Error('Chat connection closed');
      if (!stream.write(`${JSON.stringify(event)}\n`)) await once(stream, 'drain', { signal: controller.signal });
    };
    const heartbeat = setInterval(() => { if (!stream.destroyed) stream.write(`${JSON.stringify({ type: 'ping' })}\n`); }, 15000);
    setImmediate(() => { void (async () => {
      let answer = '';
      try {
        await send({ type: 'start' });
        for await (const text of answerSentenceChat(context, history, parsed.data.question, config, controller.signal)) {
          if (answer.length + text.length > SENTENCE_CHAT_ANSWER_LIMIT) throw new ArticleChatError('chat_incomplete');
          answer += text; await send({ type: 'delta', text });
        }
        if (!answer.trim()) throw new ArticleChatError('chat_incomplete');
        await saveSentenceChatExchange(parsed.data.sentenceId, parsed.data.question, answer);
        await send({ type: 'done' });
      } catch (error) {
        const code = controller.signal.reason instanceof ArticleChatError ? controller.signal.reason.code
          : error instanceof ArticleChatError ? error.code : 'chat_failed';
        if (!stream.destroyed) await send({ type: 'error', error: code }).catch(() => undefined);
        request.log.info({ event: 'sentence_chat_failed', sentenceId: parsed.data.sentenceId, code });
      } finally {
        clearTimeout(timeout); clearInterval(heartbeat); active -= 1;
        controller.abort(); reply.raw.removeListener('close', disconnected); stream.end();
      }
    })(); });
    reply.header('X-Accel-Buffering', 'no');
    return reply.type('application/x-ndjson; charset=utf-8').send(stream);
  });
}

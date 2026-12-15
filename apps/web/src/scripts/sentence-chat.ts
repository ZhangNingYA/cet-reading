import {
  SENTENCE_CHAT_ANSWER_LIMIT,
  SENTENCE_CHAT_QUESTION_LIMIT,
  type SentenceChatContext,
  type SentenceChatMessage,
} from '@cet-reading/contracts/sentence-chat';
import { readEvents, renderChatMarkdown } from './article-chat';

const messages: Record<string, string> = {
  chat_unavailable: '问 AI 暂时不可用，请稍后再试。',
  chat_busy: 'AI 正在回答其他问题，请稍后再试。',
  chat_timeout: '回答超时了，请重试。',
  chat_failed: '回答暂时中断了，可以重试。',
  chat_incomplete: '回答未完整返回，可以重试。',
};

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) {
  const node = document.createElement(tag); node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createSentenceChat(apiBase: string, sentenceId: string, context: SentenceChatContext, options: {
  onHistoryChange: (hasHistory: boolean) => void;
  onClose: () => void;
}) {
  const panel = element('aside', 'sentence-chat-sidebar');
  panel.setAttribute('aria-label', '当前句问 AI');
  const header = element('header', 'sentence-chat-header');
  const heading = element('div', 'sentence-chat-heading');
  heading.append(element('span', 'sentence-chat-eyebrow', '句子问答'), element('h3', '', '问 AI'));
  const headerActions = element('div', 'sentence-chat-header-actions');
  const clear = element('button', 'sentence-chat-clear', '清空'); clear.type = 'button';
  const close = element('button', 'sentence-chat-close', '返回精读'); close.type = 'button';
  headerActions.append(clear, close); header.append(heading, headerActions);
  const contextBox = element('div', 'sentence-chat-context');
  for (const [label, value, kind] of [['上一句', context.previousSentence || '没有上一句', 'previous'], ['当前句', context.currentSentence, 'current'], ['下一句', context.nextSentence || '没有下一句', 'next'] as const]) {
    const row = element('div', `sentence-chat-context-row sentence-chat-context-${kind}`);
    row.append(element('span', 'sentence-chat-context-label', label), element('p', '', value)); contextBox.append(row);
  }
  const log = element('ol', 'sentence-chat-messages');
  log.setAttribute('role', 'log'); log.setAttribute('aria-label', '当前句问答记录'); log.setAttribute('aria-live', 'polite');
  const composer = element('div', 'sentence-chat-composer');
  const input = element('textarea', 'sentence-chat-input'); input.rows = 3; input.maxLength = SENTENCE_CHAT_QUESTION_LIMIT;
  input.placeholder = '问问这句话的具体意思…'; input.setAttribute('aria-label', '询问当前句');
  const footer = element('div', 'sentence-chat-composer-footer');
  const hint = element('span', 'sentence-chat-hint', 'Enter 发送 · Shift + Enter 换行');
  const send = element('button', 'sentence-chat-send', '发送'); send.type = 'button';
  const stop = element('button', 'sentence-chat-stop', '停止'); stop.type = 'button'; stop.hidden = true;
  const status = element('p', 'sentence-chat-status'); status.setAttribute('role', 'status'); status.hidden = true;
  footer.append(hint, element('span', 'sentence-chat-actions')); (footer.lastElementChild as HTMLElement).append(stop, send);
  composer.append(input, footer); panel.append(header, contextBox, log, composer, status);

  let history: SentenceChatMessage[] = [];
  let busy = false; let disposed = false; let composing = false; let request: AbortController | undefined;
  function appendMessage(role: 'user' | 'assistant', content: string) {
    const row = element('li', `sentence-chat-message sentence-chat-message-${role}`);
    row.append(element('span', 'sentence-chat-speaker', role === 'user' ? '你问' : 'AI'));
    const text = element('div', 'sentence-chat-text');
    if (role === 'assistant') renderChatMarkdown(text, content); else text.textContent = content;
    row.append(text); log.append(row); return text;
  }
  function updateControls() {
    send.disabled = busy || !input.value.trim(); send.textContent = busy ? '回答中…' : '发送';
    stop.hidden = !busy; clear.disabled = busy; clear.hidden = !history.length && !log.children.length;
    panel.setAttribute('aria-busy', String(busy));
  }
  function setStatus(text: string, error = false) {
    status.textContent = text; status.hidden = !text; status.dataset.state = error ? 'error' : '';
  }
  async function loadHistory() {
    try {
      const response = await fetch(`${apiBase}/api/sentence-chat/${encodeURIComponent(sentenceId)}`, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error('chat_failed');
      const data = await response.json(); history = Array.isArray(data.messages) ? data.messages.map((item: SentenceChatMessage) => ({ role: item.role, content: item.content })) : [];
      for (const message of history) appendMessage(message.role, message.content);
      updateControls();
    } catch { setStatus('历史记录加载失败，请稍后重试。', true); }
  }
  async function ask() {
    const question = input.value.trim();
    if (busy || disposed || !question) return;
    if (question.length > SENTENCE_CHAT_QUESTION_LIMIT) { setStatus(`问题请控制在 ${SENTENCE_CHAT_QUESTION_LIMIT} 字以内。`, true); return; }
    busy = true; setStatus('正在理解这句话…'); appendMessage('user', question);
    const answer = appendMessage('assistant', ''); answer.classList.add('is-waiting'); input.value = ''; updateControls();
    const controller = new AbortController(); request = controller; let text = ''; let complete = false; let timedOut = false;
    const timeout = setTimeout(() => { timedOut = true; controller.abort(); }, 195000);
    try {
      const response = await fetch(`${apiBase}/api/sentence-chat`, {
        method: 'POST', cache: 'no-store', signal: controller.signal,
        headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sentenceId, question }),
      });
      if (!response.ok) { const body = await response.json().catch(() => null); throw new Error(messages[body?.error] ? body.error : 'chat_failed'); }
      for await (const event of readEvents(response)) {
        if (event.type === 'error') throw new Error(event.error);
        if (event.type === 'delta') {
          if (text.length + event.text.length > SENTENCE_CHAT_ANSWER_LIMIT) throw new Error('chat_incomplete');
          text += event.text; renderChatMarkdown(answer, text); answer.classList.remove('is-waiting');
          if (log.scrollHeight - log.scrollTop - log.clientHeight < 80) log.scrollTop = log.scrollHeight;
        }
        if (event.type === 'done') { complete = true; break; }
      }
      if (!complete || !text.trim()) throw new Error('chat_incomplete');
      history.push({ role: 'user', content: question }, { role: 'assistant', content: text }); options.onHistoryChange(true); setStatus('');
    } catch (error) {
      if (disposed) return;
      if (!text) renderChatMarkdown(answer, '这次没有收到完整回答。');
      if (!input.value) input.value = question;
      const code = timedOut ? 'chat_timeout' : controller.signal.aborted ? 'chat_failed' : error instanceof Error ? error.message : 'chat_failed';
      setStatus(messages[code] || messages.chat_failed, true);
    } finally {
      clearTimeout(timeout); request = undefined; busy = false; answer.classList.remove('is-waiting'); if (!disposed) updateControls();
    }
  }
  clear.addEventListener('click', async () => {
    if (busy || !history.length) return;
    clear.disabled = true;
    try {
      const response = await fetch(`${apiBase}/api/sentence-chat/${encodeURIComponent(sentenceId)}`, { method: 'DELETE', cache: 'no-store' });
      if (!response.ok) throw new Error();
      history = []; log.replaceChildren(); setStatus(''); options.onHistoryChange(false); updateControls();
    } catch { setStatus('清空失败，请重试。', true); updateControls(); }
  });
  close.addEventListener('click', options.onClose); stop.addEventListener('click', () => request?.abort());
  input.addEventListener('input', updateControls);
  input.addEventListener('compositionstart', () => { composing = true; });
  input.addEventListener('compositionend', () => { setTimeout(() => { composing = false; }, 0); });
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey && !event.isComposing && !composing) { event.preventDefault(); void ask(); }
  });
  send.addEventListener('click', () => { void ask(); });
  void loadHistory();
  return {
    element: panel,
    focusInput() {
      if (!disposed) input.focus({ preventScroll: true });
    },
    dispose() { disposed = true; request?.abort(); },
  };
}

import { homeSections } from '../data/sections';
const home = document.querySelector<HTMLElement>('[data-home]');
if (!home) throw new Error('Home dashboard is unavailable');
const apiBase = home.dataset.apiBase ?? '';
const json = async (path: string) => {
  const response = await fetch(`${apiBase}${path}`, {
    signal: AbortSignal.timeout(8_000),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('Home content unavailable');
  return response.json();
};
type Paper = {
  id: string;
  exam_level: string;
  year: number;
  content_state: string;
  content_kind: string;
  has_content: boolean;
  title?: string;
  word_count?: number;
};
type Progress = {
  itemId?: string;
  sentenceNumber?: number;
  updatedAt?: string | number;
  mode?: string;
};
type News = {
  id: string;
  title: string;
  word_count: number;
  batch_at: string;
  topic?: string;
};
const labels: Record<string, string> = {
  cet4: '四级',
  cet6: '六级',
  postgraduate: '考研英语',
  news: '每日新闻',
};
const progressByBoard: Record<string, Progress | null> = {};
const setText = (id: string, value: string) => {
  const node = document.getElementById(id);
  if (node) node.textContent = value;
};
function renderContinue(items: Map<string, Paper | News>) {
  const candidates = Object.entries(progressByBoard)
    .filter(([, p]) => p?.itemId)
    .sort(
      ([, a], [, b]) => Number(b?.updatedAt ?? 0) - Number(a?.updatedAt ?? 0),
    );
  const [board, progress] = candidates[0] ?? [];
  if (!board || !progress?.itemId) return;
  const item = items.get(progress.itemId);
  if (!item) return;
  document.getElementById('continue-empty')?.setAttribute('hidden', '');
  document.getElementById('continue-content')?.removeAttribute('hidden');
  setText('continue-title-active', item.title ?? '上一篇阅读');
  setText(
    'continue-meta',
    `${labels[board]} · ${progress.sentenceNumber ? `已读第 ${progress.sentenceNumber} 句` : '从上次位置继续'}`,
  );
  const link = document.getElementById(
    'continue-link',
  ) as HTMLAnchorElement | null;
  if (link)
    link.href =
      board === 'news'
        ? `/news/?article=${encodeURIComponent(progress.itemId)}`
        : `/${board}/?paper=${encodeURIComponent(progress.itemId)}`;
}
function renderEntries(papers: Paper[], news: News[]) {
  for (const section of homeSections) {
    const node = document.querySelector<HTMLElement>(
      `[data-entry-stat="${section.slug}"]`,
    );
    if (!node) continue;
    if (section.slug === 'news') {
      node.textContent = news.length
        ? `最近更新 ${news.length} 篇`
        : '暂无更新';
      continue;
    }
    const available = papers.filter(
      (p) =>
        section.examLevels.includes(p.exam_level) &&
        p.content_kind === 'imported' &&
        p.content_state === 'local' &&
        p.has_content,
    );
    const years = available.map((p) => p.year).filter(Number.isFinite);
    node.textContent = available.length
      ? `${available.length} 套真题${years.length ? ` · ${Math.max(...years)} 年最近` : ''}`
      : '暂无可用真题';
  }
}
function renderUpdates(news: News[]) {
  const empty = document.getElementById('updates-empty');
  const list = document.getElementById('updates-list');
  if (!news.length || !list || !empty) {
    if (empty) empty.textContent = '暂无新闻更新';
    return;
  }
  empty.setAttribute('hidden', '');
  list.removeAttribute('hidden');
  list.replaceChildren(
    ...news.slice(0, 3).map((item) => {
      const a = document.createElement('a');
      a.className = 'update-row';
      a.href = `/news/?article=${encodeURIComponent(item.id)}`;
      const title = document.createElement('span');
      title.textContent = item.title;
      const topic = document.createElement('small');
      topic.textContent = item.topic ?? '每日新闻';
      a.append(title, topic);
      return a;
    }),
  );
}
async function load() {
  const papersData = await json('/api/papers').catch(() => ({ papers: [] }));
  const papers: Paper[] = papersData.papers ?? [];
  const newsData = await json('/api/news').catch(() => ({ articles: [] }));
  const news: News[] = newsData.articles ?? [];
  const items = new Map<string, Paper | News>(
    [...papers, ...news].map((item) => [item.id, item]),
  );
  await Promise.all(
    homeSections.map(async (section) => {
      try {
        progressByBoard[section.slug] =
          (await json(`/api/reading-progress/${section.slug}`)).progress ??
          null;
      } catch {
        progressByBoard[section.slug] = null;
      }
    }),
  );
  renderContinue(items);
  renderEntries(papers, news);
  renderUpdates(news);
}
void load();

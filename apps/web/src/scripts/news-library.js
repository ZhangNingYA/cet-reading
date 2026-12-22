import { icons, state } from './editorial.js';
import { createReadingProgressStore } from './reading-progress';
import { createReadingCompletionStore } from './reading-completion';
import { mountIntensive } from './intensive-reader';
// Difficulty badge colors
const difficultyStyles = {
  考研: 'bg-purple-50 text-purple-700 border-purple-200/70',
  进阶: 'bg-amber-50 text-amber-700 border-amber-200/70',
  六级: 'bg-blue-50 text-blue-700 border-blue-200/70',
  四级: 'bg-emerald-50 text-emerald-700 border-emerald-200/70',
};

function renderFilterCounts() {
  const counts = {
    all: articles.length,
    unread: articles.filter((a) => a.status === 'unread').length,
    reading: articles.filter((a) => a.status === 'reading').length,
    completed: articles.filter((a) => a.status === 'completed').length,
  };
  document.querySelectorAll('.status-tab').forEach((btn) => {
    const s = btn.dataset.status;
    btn.setAttribute('aria-pressed', String(s === state.statusFilter));
    btn.querySelector('.tab-count').textContent = counts[s];
    if (s === state.statusFilter) {
      btn.className =
        'status-tab px-3 py-1.5 rounded-lg text-xs font-medium bg-sage-tint text-forest flex items-center gap-1.5 transition-colors whitespace-nowrap';
      btn.querySelector('.tab-count').className =
        'tab-count px-1.5 py-0.2 rounded-full bg-white text-forest text-[11px] font-semibold';
    } else {
      btn.className =
        'status-tab px-3 py-1.5 rounded-lg text-xs font-medium text-gray-600 hover:text-gray-900 flex items-center gap-1.5 transition-colors whitespace-nowrap';
      btn.querySelector('.tab-count').className =
        'tab-count px-1.5 py-0.2 rounded-full bg-gray-100 text-gray-600 text-[11px] font-semibold';
    }
  });
}

function renderFeed() {
  const q = state.searchQuery.trim().toLowerCase();
  const filtered = articles.filter((a) => {
    if (state.statusFilter !== 'all' && a.status !== state.statusFilter)
      return false;
    if (state.sourceFilter !== 'all' && a.source !== state.sourceFilter)
      return false;
    if (
      state.difficultyFilter !== 'all' &&
      a.difficulty !== state.difficultyFilter
    )
      return false;
    if (
      q &&
      !(
        a.title.toLowerCase().includes(q) ||
        a.cnSummary.toLowerCase().includes(q) ||
        a.source.toLowerCase().includes(q)
      )
    )
      return false;
    return true;
  });

  const container = document.getElementById('feedContainer');
  if (filtered.length === 0) {
    container.innerHTML = `
          <div class="rounded-2xl bg-white border border-dashed border-gray-300 p-10 text-center">
            <i data-lucide="search-x" class="w-8 h-8 text-gray-300 mx-auto mb-2"></i>
            <p class="text-sm font-medium text-gray-600">没有找到符合条件的文章</p>
            <p class="text-xs text-gray-400 mt-1">试试切换筛选条件或清空搜索关键词</p>
          </div>
        `;
    return;
  }

  // Group by date
  const groups = {};
  filtered.forEach((a) => {
    if (!groups[a.date]) groups[a.date] = [];
    groups[a.date].push(a);
  });

  const dates = Object.keys(groups).sort((a, b) => b.localeCompare(a));

  container.innerHTML = dates
    .map((date) => {
      const items = groups[date];
      const isToday = date === day(new Date());
      const cardsHtml = items.map((a) => buildArticleCardHtml(a)).join('');

      return `
          <div class="space-y-4">
            <div class="flex items-center gap-3 pt-1">
              <h3 class="text-sm font-bold text-[#1A2421] font-mono tracking-tight">${date}</h3>
              ${isToday ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-gradient-to-r from-sage-tint to-white text-forest border border-sage-border/70">今日</span>' : ''}
              <div class="h-px flex-1 divider-fade-right"></div>
              <svg class="w-3.5 h-3.5 text-forest/40 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M8 1L10.2 5.8L15 8L10.2 10.2L8 15L5.8 10.2L1 8L5.8 5.8L8 1Z" stroke="currentColor" stroke-width="1"/>
              </svg>
              <div class="h-px w-10 divider-fade-left"></div>
            </div>
            <div class="relative space-y-4">
              <!-- Vertical Connecting Line -->
              <div class="hidden sm:block absolute left-[69px] top-5 bottom-5 w-px bg-hairline/90"></div>
              ${cardsHtml}

            </div>
          </div>
        `;
    })
    .join('');
}

// Bespoke SVG decorative background plates (背景板) cycled across cards
function getCardBackgroundPlate(a, index) {
  if (a.status === 'completed') {
    // Botanical olive/fern branch watermark
    return `
          <svg class="plate-mask pointer-events-none absolute right-0 bottom-0 h-full w-72 text-forest/15" viewBox="0 0 280 150" fill="none" aria-hidden="true">
            <path d="M180 150 C198 105, 224 68, 268 28" stroke="currentColor" stroke-width="1.2"/>
            <path d="M204 122 C188 112, 184 96, 198 88 C208 98, 210 112, 204 122 Z" fill="currentColor" fill-opacity="0.22"/>
            <path d="M222 96 C216 78, 222 62, 238 58 C240 74, 234 88, 222 96 Z" fill="currentColor" fill-opacity="0.2"/>
            <path d="M214 108 C230 106, 246 112, 252 126 C236 130, 220 122, 214 108 Z" fill="currentColor" fill-opacity="0.16"/>
            <path d="M242 66 C256 62, 268 68, 274 80 C260 84, 248 78, 242 66 Z" fill="currentColor" fill-opacity="0.14"/>
            <circle cx="235" cy="95" r="56" stroke="currentColor" stroke-width="0.6" stroke-dasharray="2 4"/>
          </svg>
        `;
  }
  if (a.status === 'reading') {
    // Warm guilloché / concentric wave pattern
    return `
          <svg class="plate-mask pointer-events-none absolute right-0 top-0 h-full w-80 text-amber-700/15" viewBox="0 0 320 160" fill="none" aria-hidden="true">
            <circle cx="285" cy="80" r="34" stroke="currentColor" stroke-width="0.9"/>
            <circle cx="285" cy="80" r="54" stroke="currentColor" stroke-width="0.8"/>
            <circle cx="285" cy="80" r="74" stroke="currentColor" stroke-width="0.7" stroke-dasharray="4 4"/>
            <circle cx="285" cy="80" r="96" stroke="currentColor" stroke-width="0.6"/>
            <path d="M120 140 Q180 90 240 120 T330 85" stroke="currentColor" stroke-width="0.9"/>
            <path d="M140 155 Q200 108 258 135 T335 102" stroke="currentColor" stroke-width="0.7"/>
          </svg>
        `;
  }
  const variants = [
    // Editorial arch + topographic curves
    `
          <svg class="plate-mask-corner pointer-events-none absolute right-0 top-0 h-full w-72 text-forest/10" viewBox="0 0 280 150" fill="none" aria-hidden="true">
            <path d="M160 150 V72 A64 64 0 0 1 288 72 V150" stroke="currentColor" stroke-width="1"/>
            <path d="M180 150 V76 A44 44 0 0 1 268 76 V150" stroke="currentColor" stroke-width="0.8" stroke-dasharray="3 3"/>
            <path d="M110 120 C160 95, 200 135, 280 90" stroke="currentColor" stroke-width="0.8"/>
          </svg>
        `,
    // Delicate diamond lattice
    `
          <svg class="plate-mask-corner pointer-events-none absolute right-0 top-0 h-full w-72 text-forest/10" viewBox="0 0 280 150" fill="none" aria-hidden="true">
            <path d="M140 0 L280 140 M180 0 L280 100 M220 0 L280 60 M140 140 L280 0 M180 140 L280 40 M100 140 L240 0" stroke="currentColor" stroke-width="0.8"/>
            <path d="M210 38 L226 54 L210 70 L194 54 Z" fill="currentColor" fill-opacity="0.14"/>
          </svg>
        `,
  ];
  return variants[index % variants.length];
}

function buildArticleCardHtml(a, index = 0) {
  const diffClass = Object.hasOwn(difficultyStyles, a.difficulty)
    ? difficultyStyles[a.difficulty]
    : 'bg-gray-100 text-gray-700';
  const isCompleted = a.status === 'completed';
  const isReading = a.status === 'reading';

  const statusBadge = isCompleted
    ? `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#E4F2EC] to-[#F4FAF7] border border-sage-border text-[11px] font-medium text-forest"><i data-lucide="check" class="w-3 h-3"></i> 已完成</span>`
    : isReading
      ? `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#FDF1D6] to-[#FFFBF2] border border-amber-200/90 text-[11px] font-medium text-amber-700"><i data-lucide="book-open" class="w-3 h-3"></i> 进行中</span>`
      : `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-gray-50 to-white border border-gray-200/90 text-[11px] font-medium text-gray-500">未开始</span>`;

  const timelineNode = isCompleted
    ? `<span class="mt-[18px] z-10 w-5 h-5 rounded-full bg-sage-tint border border-forest/35 flex items-center justify-center text-forest"><i data-lucide="check" class="w-3 h-3"></i></span>`
    : isReading
      ? `<span class="mt-[18px] z-10 w-5 h-5 rounded-full bg-amber-50 border border-amber-300 flex items-center justify-center text-amber-700"><i data-lucide="book-open" class="w-2.5 h-2.5"></i></span>`
      : `<span class="mt-[18px] z-10 w-5 h-5 rounded-full bg-white border border-gray-300 flex items-center justify-center text-gray-400"><i data-lucide="file-text" class="w-2.5 h-2.5"></i></span>`;

  const cardSurface = isCompleted
    ? 'card-surface-completed'
    : isReading
      ? 'card-surface-reading'
      : 'card-surface-default';

  const watermarkNum = String(index + 1).padStart(2, '0');

  const progressRow = isReading
    ? `
          <div class="relative z-10 mt-3.5 pt-3 border-t border-amber-200/50 flex items-center gap-3">
            <div class="flex-1 h-1.5 bg-amber-100/90 rounded-full overflow-hidden">
              <div class="h-full bg-gradient-to-r from-[#0D6E52] to-[#249A76] rounded-full" style="width: ${a.progress}%"></div>
            </div>
            <span class="text-[11px] font-medium text-gray-600">已读 ${a.progress}%</span>
          </div>
        `
    : '';

  const titleSize =
    state.fontPref === 'S'
      ? 'text-base sm:text-lg'
      : state.fontPref === 'L'
        ? 'text-xl sm:text-[23px]'
        : 'text-lg sm:text-[22px]';

  return `
        <div class="relative flex gap-3 sm:gap-5 group">
          <!-- Time Marker -->
          <div class="w-11 sm:w-12 shrink-0 text-right pt-4">
            <span class="font-mono text-xs font-medium text-gray-500">${a.time}</span>
          </div>

          <!-- Editorial Timeline Icon Node -->
          <div class="hidden sm:flex relative flex-col items-center shrink-0">
            ${timelineNode}
          </div>

          <!-- Decorative Gradient Article Card with SVG Background Plate (no solid border stripe) -->
          <a href="?article=${encodeURIComponent(a.id)}" class="article-card relative overflow-hidden flex-1 min-w-0 cursor-pointer rounded-2xl p-5 sm:p-6 ${cardSurface}">
            ${getCardBackgroundPlate(a, index)}
            <span class="pointer-events-none select-none font-serif italic text-5xl font-medium text-forest/[0.05] absolute right-4 bottom-1.5 leading-none">${watermarkNum}</span>

            <div class="relative z-10 flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <div class="flex flex-wrap items-center gap-2 text-[11px]">
                <span class="px-2 py-0.5 rounded-md border font-semibold ${diffClass}">${escapeHtml(a.difficulty)}</span>
                <span class="px-2 py-0.5 rounded-md bg-white/75 border border-gray-200/70 text-gray-600 font-medium">${escapeHtml(a.mode)}</span>
                <span class="text-gray-600 font-medium">${escapeHtml(a.source)}</span>
                <span class="text-gray-300">·</span>
                <span class="text-gray-400">${a.words} 词 · 约 ${a.minutes} 分钟</span>
              </div>
              <div class="shrink-0">${statusBadge}</div>
            </div>

            <h3 class="relative z-10 font-serif ${titleSize} font-medium text-[#1A2421] leading-snug group-hover:text-forest transition-colors pr-8">
              ${escapeHtml(a.title)}
            </h3>

            ${state.showSummary ? `<p class="relative z-10 text-xs sm:text-[13px] text-forest/85 mt-2 font-medium">${escapeHtml(a.cnSummary)}</p>` : ''}

            ${progressRow}
          </a>
        </div>
      `;
}
function updateReaderCompleteBtn(art) {
  const btn = document.getElementById('toggleCompleteBtn');
  const hint = document.getElementById('readerStatusHint');
  if (art.status === 'completed') {
    btn.className =
      'inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-sage-tint hover:bg-sage-border/70 text-forest text-sm font-medium transition-colors';
    btn.innerHTML = `<i data-lucide="rotate-ccw" class="w-4 h-4"></i><span>取消完成</span>`;
    hint.innerHTML = `阅读状态：<span class="font-semibold text-forest">已完成 ✓</span>`;
  } else {
    btn.className =
      'inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-forest hover:bg-forest-dark text-white text-sm font-medium shadow-sm transition-colors';
    btn.innerHTML = `<i data-lucide="check-circle-2" class="w-4 h-4"></i><span>标记为已完成</span>`;
    hint.innerHTML = `阅读状态：<span class="font-medium text-gray-700">${art.status === 'reading' ? '进行中' : '未开始'}</span>`;
  }
  icons();
}
let toastTimer = null;
function showToast(msg) {
  const toast = document.getElementById('toast');
  document.getElementById('toastMsg').textContent = msg;
  toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add('hidden'), 2400);
}

// ---------- Event Listeners ----------
document.getElementById('searchInput').addEventListener('input', (e) => {
  state.searchQuery = e.target.value;
  renderFeed();
  icons();
});

document.querySelectorAll('.status-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.statusFilter = btn.dataset.status;
    renderFilterCounts();
    renderFeed();
    icons();
  });
});

document.getElementById('sourceFilter').addEventListener('change', (e) => {
  state.sourceFilter = e.target.value;
  renderFeed();
  icons();
});

document.getElementById('difficultyFilter').addEventListener('change', (e) => {
  state.difficultyFilter = e.target.value;
  renderFeed();
  icons();
});

document
  .getElementById('toggleBilingualBtn')
  .addEventListener('click', function () {
    state.bilingual = !state.bilingual;
    this.textContent = state.bilingual ? '双语对照' : '纯英阅读';
    this.setAttribute('aria-pressed', String(state.bilingual));
    document.body.classList.toggle('english-only', !state.bilingual);
  });

const el = (id) => document.getElementById(id);
const api = el('news-library').dataset.apiBase;
const progress = createReadingProgressStore(api, 'news');
const done = createReadingCompletionStore(api, 'news');
const day = (d) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai',
    year: '2-digit',
    month: '2-digit',
    day: '2-digit',
  })
    .format(d)
    .split('/')
    .reverse()
    .join('/');
const time = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Shanghai',
  hour: '2-digit',
  minute: '2-digit',
});
let articles = [],
  previous,
  cursor,
  current;
const positions = new Map();
try {
  for (const [id, pos] of JSON.parse(
    localStorage.getItem('cet-reading:news-positions') || '[]',
  )) {
    if (pos?.itemId === id && Number.isFinite(pos.sentenceNumber))
      positions.set(id, pos);
  }
} catch {}
function persistPositions() {
  try {
    localStorage.setItem(
      'cet-reading:news-positions',
      JSON.stringify([...positions].slice(-200)),
    );
  } catch {}
}
function escapeHtml(value) {
  const node = document.createElement('span');
  node.textContent = value;
  return node.innerHTML;
}
async function request(path, signal, method = 'GET') {
  const response = await fetch(api + path, {
    method,
    signal: AbortSignal.any([
      AbortSignal.timeout(18000),
      ...(signal ? [signal] : []),
    ]),
  });
  if (!response.ok) throw new Error('请求失败');
  return response.json();
}
function adapt(raw) {
  const date = new Date(raw.batch_at);
  return {
    id: raw.id,
    title: raw.title,
    source: raw.source_name,
    cnSummary: raw.topic || '',
    date: day(date),
    time: time.format(date),
    words: Number(raw.word_count),
    minutes: Math.max(1, Math.ceil(raw.word_count / 180)),
    difficulty:
      { CET4: '四级', CET6: '六级', NEEP: '考研', advanced: '进阶' }[
        raw.difficulty
      ] || raw.difficulty,
    mode:
      { daily: '日常精读', guided: '辅助阅读', challenge: '进阶挑战' }[
        raw.study_profile
      ] || '',
    totalSentences: Number(raw.analysis_total) || 0,
  };
}
function sync(a) {
  const saved = positions.get(a.id);
  a.status = done.has(a.id) ? 'completed' : saved ? 'reading' : 'unread';
  a.sentencesRead = done.has(a.id)
    ? a.totalSentences
    : Math.min(a.totalSentences, Number(saved?.sentenceNumber) || 0);
  a.progress = a.totalSentences
    ? Math.round((100 * a.sentencesRead) / a.totalSentences)
    : 0;
  return a;
}
function render() {
  articles.forEach(sync);
  el('totalArticlePill').textContent = articles.length + ' 篇精选';
  const last = progress.read();
  const hero =
    articles.find((a) => a.id === last?.itemId) ||
    (current?.id === last?.itemId
      ? current
      : previous?.id === last?.itemId
        ? previous
        : null);
  el('heroCard').hidden = !hero;
  if (hero) {
    sync(hero);
    el('heroTitle').textContent = hero.title;
    el('heroMeta').textContent = [
      hero.source,
      hero.difficulty,
      hero.words + ' 词',
    ].join(' · ');
    el('heroProgressText').textContent =
      (hero.totalSentences
        ? '已读 ' + hero.sentencesRead + ' / ' + hero.totalSentences + ' 句 · '
        : '') +
      '约 ' +
      hero.minutes +
      ' 分钟';
    el('heroProgressBar').style.width = hero.progress + '%';
    el('heroContinueBtn').onclick = () =>
      location.assign('?article=' + encodeURIComponent(hero.id));
  }
  renderFilterCounts();
  renderFeed();
  icons();
}
async function load(older = false) {
  const more = el('more');
  more.disabled = true;
  try {
    const data = await request(
      '/api/news' + (older ? '?before=' + encodeURIComponent(cursor) : ''),
    );
    articles = [...(older ? articles : []), ...data.articles.map(adapt)].sort(
      (a, b) => b.date.localeCompare(a.date) || a.time.localeCompare(b.time),
    );
    const savedId = progress.read()?.itemId;
    if (!older && savedId && !articles.some((a) => a.id === savedId)) {
      request('/api/news/' + encodeURIComponent(savedId))
        .then((raw) => {
          previous = adapt(raw);
          render();
        })
        .catch(() => {});
    }
    cursor = data.nextCursor;
    more.textContent = '更早的文章';
    more.hidden = !cursor;
    const select = el('sourceFilter');
    select.replaceChildren(
      new Option('全部来源', 'all'),
      ...Array.from(
        new Set(articles.map((a) => a.source)),
        (s) => new Option(s, s),
      ),
    );
    select.value = state.sourceFilter;
    render();
  } catch (error) {
    console.error(error);
    showToast('新闻加载失败，请重试');
    more.hidden = false;
    more.textContent = '重试';
  } finally {
    more.disabled = false;
  }
}
el('more').onclick = () => load(Boolean(cursor));
document.addEventListener('preferences', () => {
  if (articles.length) render();
});
function remember(sentence) {
  if (!current || !sentence || done.has(current.id)) return;
  const pos = {
    itemId: current.id,
    mode: 'intensive',
    sectionId: sentence.sectionId,
    sentenceId: sentence.id,
    sentenceNumber: sentence.number,
    sentencePreview: sentence.source,
    updatedAt: Date.now(),
  };
  positions.delete(current.id);
  positions.set(current.id, pos);
  persistPositions();
  progress.save(pos);
}
el('toggleCompleteBtn').onclick = async () => {
  const art = current;
  if (!art) return;

  const button = el('toggleCompleteBtn');
  button.disabled = true;
  try {
    if (done.has(art.id)) {
      await done.unmark(art.id);
      positions.delete(art.id);
      persistPositions();
      if (progress.read()?.itemId === art.id) await progress.clear();
      showToast('已取消完成状态');
    } else {
      await done.mark(art.id);
      showToast('已标记为完成');
    }
    if (current === art) updateReaderCompleteBtn(sync(art));
    render();
  } catch {
    showToast('状态同步失败，请重试');
  } finally {
    button.disabled = false;
  }
};

async function openReader(id) {
  try {
    const path = '/api/news/' + encodeURIComponent(id);
    const raw = await request(path);
    const sentences = raw.sentences.filter((s) => s.id !== id + '-title');
    sentences.forEach((s, i) => (s.number = i + 1));
    const saved = done.has(id) ? null : positions.get(id);
    current = articles.find((a) => a.id === id) || adapt(raw);
    current.totalSentences = sentences.length;
    const art = current;
    remember(sentences.find((s) => s.id === saved?.sentenceId) || sentences[0]);
    updateReaderCompleteBtn(sync(art));
    el('readerSourceBadge').textContent =
      art.source + ' · ' + art.date + ' ' + art.time;
    el('readerTitle').textContent = art.title;
    el('readerCnTitle').textContent = art.cnSummary;
    el('readerDifficulty').textContent = art.difficulty;
    el('readerDifficulty').className =
      'px-2.5 py-0.5 rounded-full font-medium border ' +
      (difficultyStyles[art.difficulty] || '');
    el('readerModeTag').textContent = art.mode;
    document.title = art.title + ' · CET Reading';
    el('toggleCompleteBtn').hidden = false;
    const content = el('readerContent');
    mountIntensive(
      {
        ...raw,
        sentences,
        sections: raw.sections.map((section) => ({
          ...section,
          paragraphs: section.paragraphs.slice(1),
        })),
      },
      api,
      content,
      {
        analysisPath: path + '/analyses',
        hideNavigation: true,
        initialSectionId: saved?.sectionId,
        initialSentenceId: saved?.sentenceId,
        onPositionChange: (_, sentenceId) =>
          remember(sentences.find((s) => s.id === sentenceId)),
      },
    );
    const credit = document.createElement('p');
    credit.className = 'text-xs font-sans text-gray-500';
    credit.append(raw.author || '');
    for (const [label, url] of [
      [raw.source_name, raw.source_url],
      [raw.license_name, raw.license_url],
    ]) {
      if (!label || !/^https?:\/\//i.test(url)) continue;
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = label;
      link.className = 'underline';
      credit.append(' · ', link);
    }
    content.append(credit);
  } catch (error) {
    console.error(error);
    el('readerTitle').textContent = '文章加载失败，请刷新重试';
  }
}
Promise.all([progress.load(), done.load()]).then(() => {
  const last = progress.read();
  if (last) positions.set(last.itemId, last);
  const id = new URL(location.href).searchParams.get('article');
  if (id) openReader(id);
  else load();
});

import { mountIntensive } from './intensive-reader';
import { createSectionNavigation } from './section-navigation';
import { createSharedSectionNotice } from './section-reference';
import { appendMaterialText, appendSectionImages } from './section-material';
import { createReadingProgressStore } from './reading-progress';
import { createReaderToolbar } from './reader-toolbar';
import { createArticleChat } from './article-chat';
import { paperProgressEntries } from './analysis-progress';

const library = document.querySelector('#library');
const apiBase = library.dataset.apiBase;
const examLevels = JSON.parse(library.dataset.examLevels);
const sectionSlug = library.dataset.sectionSlug;
const status = document.querySelector('#status');
const papers = document.querySelector('#papers');
const reader = document.querySelector('#reader');
const readerTitle = document.querySelector('#reader-title');
const readerStatus = document.querySelector('#reader-status');
const readerContent = document.querySelector('#reader-content');
const retryPapers = document.querySelector('#retry-papers');
const libraryResults = document.querySelector('#library-results');
const search = document.querySelector('#paper-search');
const paperCount = document.querySelector('#paper-count');
const yearFilters = document.querySelector('#catalog-years');
const modeButtons = [...document.querySelectorAll('[data-reader-mode]')];
const resumeCard = document.querySelector('#resume-card');
const paperPager = document.querySelector('#paper-pager');
const positionKey = `cet-reading:last-position:${sectionSlug}`;
const progressStore = createReadingProgressStore(apiBase, sectionSlug, positionKey);
let allPapers = [];
let selectedYear = 'all';
let activePaper = null;
let disposeIntensive = null;
let viewRequest = 0;
let cataloguePosition = history.state?.catalogue ?? null;
let pendingPaper = null;
let paperController = null;
history.scrollRestoration = 'manual';

function readCatalogueFilters() {
  const params = new URLSearchParams(location.search);
  selectedYear = params.get('year') || 'all';
  search.value = params.get('q') || '';
}
function catalogueUrl() {
  const url = new URL(location.href);
  url.searchParams.delete('paper'); url.searchParams.delete('mode');
  if (selectedYear === 'all') url.searchParams.delete('year');
  else url.searchParams.set('year', selectedYear);
  if (search.value.trim()) url.searchParams.set('q', search.value.trim());
  else url.searchParams.delete('q');
  return url;
}
function renderPaperLoading() {
  document.querySelectorAll('[data-paper-id]').forEach(element => {
    if (element.dataset.paperId === pendingPaper?.id) element.setAttribute('aria-busy', 'true');
    else element.removeAttribute('aria-busy');
  });
}

function readPosition() { return progressStore.read(); }
function savePosition(paper, mode, sectionId, sentenceId) {
  if (!paper?.id) return;
  const previous = readPosition();
  const samePaper = previous?.itemId === paper.id;
  const sectionChanged = Boolean(sectionId && samePaper && previous?.sectionId !== sectionId);
  const nextSectionId = sectionId || (samePaper ? previous?.sectionId : undefined);
  const nextSentenceId = sentenceId || (sectionChanged ? undefined : samePaper ? previous?.sentenceId : undefined);
  const section = paper.sections?.find(item => item.id === nextSectionId);
  const sentence = nextSentenceId ? paper.sentences?.find(item => item.id === nextSentenceId && item.sectionId === nextSectionId) : null;
  progressStore.save({
    itemId: paper.id,
    mode: mode || (samePaper ? previous?.mode : undefined) || 'intensive',
    sectionId: nextSectionId,
    sentenceId: nextSentenceId,
    sectionTitle: section?.title || (samePaper && !sectionChanged ? previous?.sectionTitle : undefined),
    sentenceNumber: sentence ? sentence.sentenceIndex + 1 : (samePaper && !sectionChanged ? previous?.sentenceNumber : undefined),
    sentencePreview: sentence?.source || (samePaper && !sectionChanged ? previous?.sentencePreview : undefined),
    updatedAt: Date.now(),
  });
}
function paperEdition(paper) { return (paper.variant || `第 ${paper.set_no} 套`).replace(/^第\s*(\d+)\s*套$/, '第 $1 套'); }
function analysisProgress(paper) { return paperProgressEntries(paper); }
function renderResumeCard() {
  if (!resumeCard) return;
  const position = readPosition();
  const paper = position && allPapers.find(item => item.id === position.itemId && item.content_state === 'local');
  if (!paper) { resumeCard.hidden = true; resumeCard.replaceChildren(); return; }
  resumeCard.hidden = false;
  const copy = document.createElement('div'); copy.className = 'resume-card-copy';
  const eyebrow = document.createElement('span'); eyebrow.className = 'resume-card-eyebrow'; eyebrow.textContent = '上次';
  const title = document.createElement('strong'); title.textContent = `${paper.year}.${String(paper.month).padStart(2, '0')} · ${paperEdition(paper)}`; title.title = paper.title;
  copy.append(eyebrow, title);
  const actions = document.createElement('div'); actions.className = 'resume-card-actions';
  const button = document.createElement('button'); button.type = 'button'; button.className = 'text-link resume-card-continue'; button.textContent = '继续 →'; button.setAttribute('aria-label', `继续阅读${paper.title}`);
  button.addEventListener('click', () => openPaper(paper, position.mode === 'practice' ? 'practice' : 'intensive'));
  const clear = document.createElement('button'); clear.type = 'button'; clear.className = 'text-link resume-card-clear'; clear.textContent = '×'; clear.setAttribute('aria-label', '清除阅读记录'); clear.title = '清除阅读记录';
  clear.addEventListener('click', () => {
    void progressStore.clear();
    renderResumeCard();
  });
  actions.append(button, clear);
  resumeCard.replaceChildren(copy, actions);
}
function comparePaperOrder(a, b) { return b.year - a.year || b.month - a.month || a.set_no - b.set_no; }
function setupCatalogue() {
  const collection = allPapers.filter(paper => examLevels.includes(paper.exam_level));
  const years = [...new Set(collection.map(paper => paper.year))].sort((a, b) => b - a);
  yearFilters.replaceChildren();
  for (const year of ['all', ...years]) {
    const button = document.createElement('button'); button.type = 'button'; button.dataset.year = String(year);
    button.setAttribute('aria-pressed', String(String(year) === selectedYear));
    button.setAttribute('aria-controls', 'papers');
    const label = document.createElement('span'); label.textContent = year === 'all' ? '全部年份' : `${year}`;
    const count = document.createElement('span'); count.className = 'catalog-year-count'; count.textContent = year === 'all' ? collection.length : collection.filter(paper => paper.year === year).length;
    button.setAttribute('aria-label', `${year === 'all' ? '全部年份' : `${year} 年`}，${count.textContent} 套试卷`);
    button.append(label, count);
    button.addEventListener('click', () => { selectedYear = String(year); showPapers(); });
    yearFilters.append(button);
  }
}
function showPapers() {
  const query = search.value.trim().toLowerCase();
  const visible = allPapers.filter((paper) => examLevels.includes(paper.exam_level) && (selectedYear === 'all' || String(paper.year) === selectedYear) && (!query || `${paper.title} ${paper.year} ${paper.exam_level}`.toLowerCase().includes(query)))
    .sort(comparePaperOrder);
  yearFilters.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.year === selectedYear)));
  document.querySelector('#catalog-results-title').textContent = query ? '搜索结果' : selectedYear === 'all' ? '全部真题' : `${selectedYear} 年真题`;
  papers.replaceChildren();
  paperCount.textContent = `${visible.length} 套`;
  status.textContent = `已显示 ${visible.length} 套试卷${selectedYear === 'all' ? '' : `，${selectedYear} 年`}${query ? `，搜索“${search.value.trim()}”` : ''}`;
  if (!visible.length) {
    const empty = document.createElement('div'); empty.className = 'empty-state';
    const message = document.createElement('strong'); message.textContent = query ? '没有找到相关试卷' : '暂无试卷'; empty.append(message);
    if (query || selectedYear !== 'all') {
      const reset = document.createElement('button'); reset.type = 'button'; reset.className = 'text-link'; reset.textContent = '清除筛选，查看全部';
      reset.addEventListener('click', () => { selectedYear = 'all'; search.value = ''; showPapers(); search.focus(); }); empty.append(reset);
    }
    papers.append(empty); return;
  }
  const years = new Map();
  for (const paper of visible) {
    if (!years.has(paper.year)) {
      const group = document.createElement('section'); group.className = 'paper-year'; group.setAttribute('aria-label', `${paper.year} 年试卷`);
      const yearHeading = document.createElement('div'); yearHeading.className = 'paper-year-topline';
      const year = document.createElement('h3'); year.className = 'paper-year-heading'; year.textContent = paper.year;
      yearHeading.append(year);
      const list = document.createElement('div'); list.className = 'paper-year-list'; group.append(yearHeading, list); papers.append(group);
      years.set(paper.year, { list, months: new Map() });
    }
    const year = years.get(paper.year);
    let target = year.list;
    if (paper.exam_level !== 'NEEP') {
      if (!year.months.has(paper.month)) {
        const group = document.createElement('section'); group.className = 'paper-month-group'; group.setAttribute('aria-label', `${paper.year} 年 ${paper.month} 月试卷`);
        const month = document.createElement('h4'); month.className = 'paper-month-heading'; month.textContent = `${paper.month} 月`;
        const list = document.createElement('div'); list.className = 'paper-month-list'; group.append(month, list); year.list.append(group);
        year.months.set(paper.month, list);
      }
      target = year.months.get(paper.month);
    }
    const item = document.createElement('a'); item.className = 'paper-row';
    if (paper.content_state === 'external') {
      item.href = paper.source_url; item.target = '_blank'; item.rel = 'noopener noreferrer';
    } else {
      item.href = `?paper=${encodeURIComponent(paper.id)}&mode=intensive`;
      item.addEventListener('click', (event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault(); void openPaper(paper, 'intensive');
      });
    }
    const copy = document.createElement('div'); copy.className = 'paper-row-copy';
    const heading = document.createElement(paper.exam_level === 'NEEP' ? 'h4' : 'h5'); heading.className = 'paper-row-title';
    const fullTitle = document.createElement('span'); fullTitle.className = 'sr-only'; fullTitle.textContent = paper.title;
    const edition = document.createElement('span'); edition.className = 'paper-edition'; edition.setAttribute('aria-hidden', 'true'); edition.textContent = paperEdition(paper);
    heading.append(fullTitle, edition); copy.append(heading); item.append(copy);
    const typeLabel = paper.content_state === 'external' ? '原站资料' : paper.is_demo ? '本地演示' : paper.content_kind === 'original' ? '原创练习' : '';
    const progressEntries = analysisProgress(paper);
    if (typeLabel || progressEntries.length) {
      const bottom = document.createElement('div'); bottom.className = 'paper-row-meta';
      if (typeLabel) {
        const type = document.createElement('span'); type.className = 'paper-type'; type.textContent = typeLabel; bottom.append(type);
      }
      if (progressEntries.length) {
        const progress = document.createElement('span'); progress.className = 'paper-analysis-progress'; progress.title = progressEntries.join(' · ');
        progressEntries.forEach(entry => progress.append(Object.assign(document.createElement('span'), { textContent: entry })));
        bottom.append(progress);
      }
      copy.append(bottom);
    }
    const arrow = document.createElement('span'); arrow.className = 'paper-card-arrow'; arrow.setAttribute('aria-hidden', 'true'); arrow.textContent = paper.content_state === 'external' ? '↗' : '→';
    item.append(arrow); target.append(item);
  }
  renderPaperLoading();
}
async function fetchPaper(id, signal) { const response = await fetch(`${apiBase}/api/papers/${encodeURIComponent(id)}`, { signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]) }); if (!response.ok) throw new Error('paper request failed'); return response.json(); }
function updateUrl(paperId, mode) {
  const url = catalogueUrl();
  url.searchParams.set('paper', paperId); url.searchParams.set('mode', mode);
  if (url.href !== location.href) history.pushState({ catalogue: cataloguePosition }, '', url);
}
function renderPager(paper, mode) {
  if (!paperPager) return;
  const visible = allPapers.filter(item => examLevels.includes(item.exam_level) && item.content_state === 'local')
    .sort(comparePaperOrder);
  const index = visible.findIndex(item => item.id === paper.id);
  const previous = index > 0 ? visible[index - 1] : null;
  const next = index >= 0 ? visible[index + 1] : null;
  paperPager.replaceChildren();
  paperPager.hidden = !previous && !next;
  for (const [label, item, direction] of [['上一套', previous, 'older'], ['下一套', next, 'newer']]) {
    const slot = document.createElement('div'); slot.className = `paper-pager-slot paper-pager-${direction}`;
    if (item) {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'paper-pager-link';
      const caption = document.createElement('span'); caption.className = 'paper-pager-label'; caption.textContent = label;
      const title = document.createElement('strong'); title.textContent = item.title;
      button.append(caption, title);
      button.addEventListener('click', () => openPaper(item, mode));
      slot.append(button);
    } else {
      const empty = document.createElement('span'); empty.className = 'paper-pager-empty'; empty.textContent = label === '上一套' ? '已经是第一套试卷' : '已经是最后一套试卷'; slot.append(empty);
    }
    paperPager.append(slot);
  }
}
async function openPaper(summary, mode, writeHistory = true, loadedPaper = null) {
  if (!summary) return;
  const request = ++viewRequest;
  disposeIntensive?.(); disposeIntensive = null;
  try {
    const paper = loadedPaper || (activePaper?.id === summary.id ? activePaper : await fetchPaper(summary.id));
    if (request !== viewRequest || paper.content_state !== 'local') return;
    activePaper = paper;
    if (writeHistory) updateUrl(summary.id, mode);
    library.hidden = true; reader.hidden = false;
    document.body.classList.add('reader-page');
    modeButtons.forEach((button) => { button.classList.toggle('active', button.dataset.readerMode === mode); button.setAttribute('aria-pressed', String(button.dataset.readerMode === mode)); });
    readerTitle.textContent = paper.title;
    readerStatus.textContent = '';
    readerContent.replaceChildren();
    const position = readPosition();
    const restorePosition = position?.itemId === paper.id ? position : null;
    renderPager(paper, mode);
    savePosition(paper, mode, restorePosition?.sectionId);
    if (mode === 'intensive') disposeIntensive = mountIntensive(paper, apiBase, readerContent, {
      initialSectionId: restorePosition?.sectionId,
      initialSentenceId: restorePosition?.sentenceId,
      onPositionChange: (sectionId, sentenceId) => savePosition(paper, mode, sectionId, sentenceId),
    });
    else {
      const toolbar = createReaderToolbar(readerContent, { appearanceOnly: true });
      const chats = [];
      disposeIntensive = () => { toolbar.dispose(); chats.forEach(chat => chat.dispose()); };
      await renderPractice(paper, request, chats);
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
    readerTitle.focus({ preventScroll: true });
  } catch {
    if (request === viewRequest) { status.textContent = '试卷加载失败，请重试。'; status.classList.remove('sr-only'); }
  }
}
async function renderPractice(paper, request, chats) {
  const response = await fetch(`${apiBase}/api/papers/${paper.id}/attempts`, { method: 'POST' }); if (request !== viewRequest) return; if (!response.ok) { readerContent.innerHTML = '<div class="empty-state error-state"><strong>做题模式暂不可用</strong></div>'; return; }
  const attempt = await response.json(); const form = document.createElement('form'); form.className = 'practice-form';
  const blocks = new Map();
  for (const section of paper.sections) {
    const block = document.createElement('section'); block.className = 'practice-section';
    const material = document.createElement('div'); material.className = 'practice-material';
    const heading = document.createElement('h2'); heading.textContent = section.title; material.append(heading); block.append(material);
    block.dataset.sectionKind = section.kind; blocks.set(section.id, block);
    if (section.reference) {
      block.classList.add('is-shared-section');
      material.append(createSharedSectionNotice(section.reference, 'practice'));
      form.append(block);
      continue;
    }
    if (section.instructions) { const note = document.createElement('p'); note.className = 'section-instructions'; note.textContent = section.instructions; material.append(note); }
    const sharedWordBank = section.kind === 'cloze' && paper.exam_level !== 'NEEP';
    if (sharedWordBank) {
      const bank = document.createElement('div'); bank.className = 'word-bank'; bank.setAttribute('aria-label', '选词填空词库');
      for (const option of section.questions[0]?.options ?? []) { const word = document.createElement('span'); word.textContent = `${option.key}. ${option.text}`; bank.append(word); }
      material.append(bank);
    }
    for (const paragraph of section.paragraphs ?? []) { const text = document.createElement('p'); text.className = 'practice-paragraph'; text.lang = section.kind === 'translation' && paper.exam_level !== 'NEEP' ? 'zh-CN' : 'en'; appendMaterialText(text, paragraph, section, paper.exam_level); material.append(text); }
    appendSectionImages(material, section);
    const questions = document.createElement('div'); questions.className = `practice-questions${sharedWordBank || section.kind === 'matching' ? ' compact-questions' : ''}`;
    for (const question of section.questions) {
      const item = document.createElement('fieldset'); item.className = 'practice-question'; const legend = document.createElement('legend'); legend.textContent = question.prompt; item.append(legend);
      if (question.type === 'choice' && (sharedWordBank || section.kind === 'matching')) {
        const select = document.createElement('select'); select.name = question.id; select.setAttribute('aria-label', question.prompt);
        const placeholder = document.createElement('option'); placeholder.value = ''; placeholder.textContent = '选择答案'; select.append(placeholder);
        for (const option of question.options) { const choice = document.createElement('option'); choice.value = option.key; choice.textContent = option.text === option.key ? option.key : `${option.key}. ${option.text}`; select.append(choice); }
        item.append(select);
      }
      else if (question.type === 'choice') for (const option of question.options) { const label = document.createElement('label'); const input = document.createElement('input'); input.type = 'radio'; input.name = question.id; input.value = option.key; label.append(input, document.createTextNode(` ${option.key}. ${option.text}`)); item.append(label); }
      else { const textarea = document.createElement('textarea'); textarea.name = question.id; textarea.rows = 5; textarea.placeholder = '在这里作答'; item.append(textarea); }
      questions.append(item);
    }
    block.append(questions);
    if (['reading', 'matching', 'cloze', 'translation'].includes(section.kind) && section.paragraphs.some(text => text.trim())) {
      const chat = createArticleChat(apiBase, { kind: 'paper', id: paper.id, sectionId: section.id }, section.title);
      chats.push(chat); block.append(chat.element);
    }
    form.append(block);
  }
  const savedPosition = readPosition();
  const { navigation, selectSection } = createSectionNavigation(paper.sections, section => {
    savePosition(paper, 'practice', section.id);
    for (const [id, block] of blocks) block.hidden = id !== section.id;
  }, '做题章节', paper.exam_level);
  navigation.classList.add('practice-navigation');
  selectSection(savedPosition?.itemId === paper.id && paper.sections.some(section => section.id === savedPosition.sectionId)
    ? savedPosition.sectionId : paper.sections[0].id);
  const submitBar = document.createElement('div'); submitBar.className = 'practice-submit-bar';
  const progress = document.createElement('span'); progress.className = 'practice-progress'; progress.setAttribute('role', 'status');
  const questionCount = paper.sections.reduce((count, section) => count + section.questions.length, 0);
  const updateProgress = () => { const answered = [...form.querySelectorAll('input[name]:checked, textarea[name], select[name]')].filter(input => input.value.trim()).length; const text = `${answered} / ${questionCount} 已作答`; if (progress.textContent !== text) progress.textContent = text; };
  form.addEventListener('input', updateProgress); updateProgress();
  const submit = document.createElement('button'); submit.type = 'submit'; submit.className = 'button button-primary'; submit.textContent = '提交答案'; const result = document.createElement('div'); result.className = 'practice-result'; submitBar.append(progress, submit); form.append(submitBar, result);
  form.addEventListener('submit', async (event) => { event.preventDefault(); submit.disabled = true; const answers = Object.fromEntries([...form.querySelectorAll('input[name]:checked, textarea[name], select[name]')].map((input) => [input.name, input.value]));
    try { const saved = await fetch(`${apiBase}/api/attempts/${attempt.id}/answers`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ answers }) }); if (!saved.ok) throw new Error('save failed'); const submittedResponse = await fetch(`${apiBase}/api/attempts/${attempt.id}/submit`, { method: 'POST' }); if (!submittedResponse.ok) throw new Error('submit failed'); renderPracticeResult((await submittedResponse.json()).result, result); }
    catch { result.textContent = '提交失败，请重试。'; submit.disabled = false; }
  });
  readerContent.append(navigation, form);
}
function renderPracticeResult(summary, target) {
  target.replaceChildren();
  const heading = document.createElement('strong'); heading.textContent = summary.objectiveCount ? `客观题 ${summary.objectiveScore} / ${summary.objectiveTotal} · ${summary.manualCount} 道主观题已保存` : `${summary.manualCount} 道主观题已保存`; target.append(heading);
  if (activePaper.content_kind === 'imported' && summary.objectiveCount) { const note = document.createElement('p'); note.textContent = '客观题按依据原文整理的参考答案核对。'; target.append(note); }
  const prompts = new Map(activePaper.sections.flatMap(section => section.questions.map(question => [question.id, question.prompt])));
  for (const question of summary.questions) {
    const line = document.createElement('p'); const title = prompts.get(question.id) ?? question.id;
    line.textContent = question.status === 'manual' ? `${title}：已保存作答${question.correctAnswer ? `；参考答案：${question.correctAnswer}` : '，请自行核对。'}` : `${title}：${question.status === 'correct' ? '正确' : question.status === 'unanswered' ? '未作答' : `错误，参考答案 ${question.correctAnswer}`} · ${question.explanation}`;
    target.append(line);
  }
}
async function loadPapers() {
  retryPapers.hidden = true; status.textContent = '正在加载'; libraryResults.setAttribute('aria-busy', 'true');
  try {
    const params = new URLSearchParams(location.search);
    const directId = params.get('paper');
    const directRequest = directId
      ? fetch(`${apiBase}/api/papers/${encodeURIComponent(directId)}`).then(response => response.ok ? response.json() : null).catch(() => null)
      : Promise.resolve(null);
    const [catalogResponse, directPaper] = await Promise.all([
      fetch(`${apiBase}/api/papers?progress=true`),
      directRequest,
      progressStore.load(),
    ]);
    if (!catalogResponse.ok) throw new Error('paper request failed');
    allPapers = (await catalogResponse.json()).papers ?? [];
    setupCatalogue();
    if (directPaper?.content_state === 'local') {
      await openPaper(directPaper, ['practice', 'text'].includes(params.get('mode')) ? params.get('mode') : 'intensive', true, directPaper);
    }
    status.textContent = '题库已加载'; showPapers(); renderResumeCard();
    const paper = allPapers.find((item) => item.id === directId);
    if (paper && paper.content_state === 'local') {
      if (activePaper?.id === paper.id) renderPager(activePaper, ['practice', 'text'].includes(params.get('mode')) ? params.get('mode') : 'intensive');
      else await openPaper(paper, ['practice', 'text'].includes(params.get('mode')) ? params.get('mode') : 'intensive', true, directPaper);
    }
  }
  catch { status.textContent = '暂时无法连接阅读题库。'; retryPapers.hidden = false; papers.innerHTML = '<div class="empty-state error-state"><strong>阅读内容加载失败</strong><span>请稍后再试，或确认后端服务正在运行。</span></div>'; }
  finally { libraryResults.setAttribute('aria-busy', 'false'); }
}
modeButtons.forEach((button) => button.addEventListener('click', () => { if (activePaper) openPaper(allPapers.find((paper) => paper.id === activePaper.id), button.dataset.readerMode); }));
retryPapers.addEventListener('click', loadPapers);
async function refreshPaperProgress() {
  if (document.visibilityState === 'hidden') return;
  try {
    const response = await fetch(`${apiBase}/api/papers?progress=true`, { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) return;
    const fresh = (await response.json()).papers ?? [];
    const updates = new Map(fresh.map((paper) => [paper.id, paper]));
    allPapers = allPapers.map((paper) => updates.get(paper.id) ?? paper);
    if (!library.hidden) showPapers();
    if (activePaper) {
      const summary = updates.get(activePaper.id);
      if (summary) readerStatus.textContent = analysisProgress(summary).join(' · ');
    }
  } catch {
    // Progress is supplementary. Keep the current catalogue when polling fails.
  }
}
function closeReader(writeHistory = true) {
  ++viewRequest; disposeIntensive?.(); disposeIntensive = null;
  reader.hidden = true; library.hidden = false;
  document.body.classList.remove('reader-page', 'reader-text-mode');
  if (writeHistory) history.pushState({}, '', location.pathname);
  renderResumeCard();
  library.scrollIntoView({ behavior: 'instant' });
}
document.querySelector('#close-reader').addEventListener('click', () => closeReader());
window.addEventListener('popstate', () => {
  const params = new URLSearchParams(location.search);
  const paper = allPapers.find(item => item.id === params.get('paper'));
  if (paper) openPaper(paper, params.get('mode') === 'practice' ? 'practice' : 'intensive', false);
  else closeReader(false);
});
search.addEventListener('input', showPapers); loadPapers();
setInterval(() => { void refreshPaperProgress(); }, 10_000);

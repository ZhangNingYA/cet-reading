import { mountIntensive } from './intensive-reader';
import { createReadingProgressStore } from './reading-progress';
import { createReadingCompletionStore } from './reading-completion';

const node = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const library = node<HTMLElement>('news-library'); const reader = node<HTMLElement>('news-reader');
const list = node<HTMLElement>('news-list'); const status = node<HTMLElement>('news-status');
const search = node<HTMLInputElement>('news-search'); const more = node<HTMLButtonElement>('news-more'); const retry = node<HTMLButtonElement>('news-retry');
const resume = node<HTMLElement>('news-resume'); const resumeLink = node<HTMLButtonElement>('news-resume-link');
const startReading = node<HTMLButtonElement>('news-start-reading'); const normalReading = node<HTMLButtonElement>('news-normal-reading'); const favoriteButton = node<HTMLButtonElement>('news-favorite');
const readerSizeButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-news-reader-size]')];
const readerWidthButton = node<HTMLButtonElement>('news-reader-width');
const filterButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-filter-status]')];
const sourceFilter = node<HTMLSelectElement>('news-source-filter'); const difficultyFilter = node<HTMLSelectElement>('news-difficulty-filter');
const apiBase = library.dataset.apiBase || '';
type Progress = { analysis_total?:number; analysis_cached?:number; analysis_pending?:number; analysis_running?:number; analysis_failed?:number };
type Editorial = { edited:boolean; note:string };
type StudyFit = 'daily'|'guided'|'challenge';
type Summary = Progress & { id:string; title:string; source_name:string; batch_at:string; published_at:string; selection_kind:string; topic:string; news_label:string; difficulty:string; word_count:number; study_profile:StudyFit; study_reason:string };
type Article = Summary & Parameters<typeof mountIntensive>[0] & { author:string; source_url:string; license_name:string; license_url:string; selection_reason:string; editorial:Editorial; paragraphs:string[] };
type Batch = { scheduled_at:string; status:string };
let articles: Summary[] = []; let batches: Batch[] = []; let cursor: string | null = null;
const scheduledHours = [6,11,15];
const progressStore = createReadingProgressStore(apiBase, 'news');
const completionStore = createReadingCompletionStore(apiBase, 'news');
let dispose: (()=>void) | undefined; let viewRequest=0; let activeArticleId:string|null=null;
let statusFilter = 'all';
const difficulty = (value:string) => ({ CET6:'六级',NEEP:'考研',advanced:'进阶' }[value] || value);
const studyFit = (value:string) => ({ daily:'日常精读',guided:'辅助阅读',challenge:'进阶挑战' }[value] || '辅助阅读');
function element<K extends keyof HTMLElementTagNameMap>(tag:K,className:string,text?:string) { const el=document.createElement(tag); el.className=className; if(text!==undefined) el.textContent=text; return el; }
function applyNewsReaderPreferences() {
  const size = localStorage.getItem('cet-reading:news-reader-size') || 'medium';
  document.documentElement.dataset.newsReaderSize = size;
  readerSizeButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.newsReaderSize === size)));
  const wide = localStorage.getItem('cet-reading:news-reader-wide') === '1';
  document.body.classList.toggle('news-reader-wide', wide);
  readerWidthButton?.setAttribute('aria-pressed', String(wide));
  if (readerWidthButton) readerWidthButton.textContent = wide ? '窄版阅读' : '宽版阅读';
}
function readingStatus(value: Progress, completed: boolean) {
  if (completed) return '已完成';
  const total=Number(value.analysis_total??0); const cached=Number(value.analysis_cached??0);
  if (cached > 0 && total > cached) return '进行中';
  return '未开始';
}
function matchesStatus(value: Progress, completed: boolean) {
  if (statusFilter === 'done') return completed;
  if (statusFilter === 'reading') return !completed && Number(value.analysis_cached ?? 0) > 0;
  if (statusFilter === 'unread') return !completed && Number(value.analysis_cached ?? 0) === 0;
  return true;
}
function progressDate(value: string|number|undefined) {
  if (!value) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.valueOf())) return '';
  return new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'numeric',day:'numeric'}).format(parsed);
}
function renderResume() {
  const progress = progressStore.read();
  if (!progress?.itemId) {
    resumeLink.disabled=true;
    node('news-resume-title').textContent='暂无阅读记录';
    node('news-resume-meta').textContent='打开一篇新闻后，这里会保存上次阅读位置';
    resume.hidden=false;
    return;
  }
  resumeLink.disabled=false;
  const article = articles.find(item=>item.id===progress.itemId);
  node('news-resume-title').textContent=article?.title||'上一篇新闻';
  const sentenceCount=Number(article?.analysis_total??0); const sentenceNumber=Math.min(sentenceCount,Number(progress.sentenceNumber??0));
  const progressBar=node<HTMLElement>('news-resume-progress-bar');
  if (progressBar) progressBar.style.width = `${sentenceCount ? Math.round((sentenceNumber / sentenceCount) * 100) : 0}%`;
  node('news-resume-meta').textContent=article && sentenceCount ? `已读 ${sentenceNumber} / ${sentenceCount} 句 · 约 ${Math.max(1,Math.ceil(article.word_count/180))} 分钟` : progressDate(article?.batch_at||progress.updatedAt)||'继续阅读';
  resume.hidden=false;
}
function savePosition(article: Article, sectionId: string, sentenceId?: string) {
  const section = article.sections.find(item=>item.id===sectionId);
  const sentence = sentenceId ? article.sentences.find(item=>item.id===sentenceId && item.sectionId===sectionId) : undefined;
  progressStore.save({
    itemId: article.id, mode:'intensive', sectionId,
    ...(section?.title ? {sectionTitle:section.title} : {}),
    ...(sentence ? {sentenceId:sentence.id, sentenceNumber:sentence.sentenceIndex+1, sentencePreview:sentence.source} : {}),
    updatedAt:Date.now(),
  });
  renderResume();
}
async function json(path:string) {
  const response=await fetch(`${apiBase}${path}`,{signal:AbortSignal.timeout(15000)});
  if(!response.ok) throw new Error('request failed'); return response.json();
}
function render() {
  const query=search.value.trim().toLowerCase(); const visible=articles.filter(item=>{const completed=completionStore.has(item.id);return matchesStatus(item,completed)&&(!sourceFilter.value||item.source_name===sourceFilter.value)&&(!difficultyFilter.value||item.difficulty===difficultyFilter.value)&&`${item.title} ${item.topic} ${item.source_name}`.toLowerCase().includes(query);});
  list.replaceChildren(); list.setAttribute('aria-busy','false'); node('news-count').textContent=visible.length?`${visible.length} 篇`:'';
  const doneCount=articles.filter(item=>completionStore.has(item.id)).length; const currentCount=articles.filter(item=>!completionStore.has(item.id)&&progressStore.read()?.itemId===item.id).length;
  node('news-daily-status').textContent=doneCount===articles.length&&articles.length ? '今天已完成' : `还有 ${Math.max(0, articles.length-doneCount)} 篇未完成`;
  node('news-daily-detail').textContent=currentCount ? '继续当前文章，完成今天的阅读' : `${doneCount} 篇已完成 · ${articles.length} 篇已更新`; renderResume();
  const dayKey=(time:string)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(time));
  const days=[...new Set(batches.map(batch=>dayKey(batch.scheduled_at)))].sort().reverse();
  for(const day of days) {
    if(query&&!visible.some(article=>dayKey(article.batch_at)===day))continue;
    const [year,month,dayNumber]=day.split('-');
    const dayGroup=element('section','news-day');
    dayGroup.append(element('h2','news-day-heading',`${year!.slice(-2)}/${Number(month)}/${Number(dayNumber)}`));
    const shanghaiHour=(time:string)=>Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Shanghai',hour:'2-digit',hour12:false}).format(new Date(time)));
    const batchHours=[...new Set([...scheduledHours,...batches.filter(item=>dayKey(item.scheduled_at)===day).map(item=>shanghaiHour(item.scheduled_at))])].sort((a,b)=>a-b);
    for(const hour of batchHours) {
      const slot=new Date(`${day}T${String(hour).padStart(2,'0')}:00:00+08:00`).toISOString();
      const batch=batches.find(item=>item.scheduled_at===slot);
      const entries=visible.filter(item=>item.batch_at===slot); if(query&&!entries.length)continue;
      const group=element('section','news-batch');
      group.append(element('h3','news-batch-heading',`${String(hour).padStart(2,'0')}:00`));
      const body=element('div','news-batch-body');
      for(const article of entries) {
      const link=element('a','news-card'); link.href=`?article=${encodeURIComponent(article.id)}`;
      const topline=element('div','news-card-topline');
      const read = completionStore.has(article.id);
      const inProgress = !read && progressStore.read()?.itemId === article.id;
      link.classList.add(read ? 'news-card--completed' : inProgress ? 'news-card--in-progress' : 'news-card--not-started');
      const indicator = element('span', 'news-card-read-indicator');
      indicator.setAttribute('role', 'img');
      indicator.setAttribute('aria-label', read ? '已读完' : '未读完');
      indicator.title = read ? '已读完' : '未读完';
      indicator.classList.toggle('is-read', read);
      topline.append(indicator,element('span','news-card-kind',article.selection_kind==='hot'?'热点':'阅读'),element('span','news-card-status',readingStatus(article,read)),element('span','news-card-arrow','↗'));
      const title=element('h3','news-card-title',article.title); title.lang='en';
      title.title=article.title;
      const topic=element('p','news-card-topic',article.topic);
      const meta=element('p','news-card-meta',`${article.source_name} · ${difficulty(article.difficulty)} · ${article.word_count.toLocaleString()} 词 · ${studyFit(article.study_profile)}`);
      link.append(topline,title,topic,meta);
      link.addEventListener('click',event=>{if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;event.preventDefault();void openArticle(article.id,true);}); body.append(link);
      }
      if(batch?.status==='running') body.append(element('p','news-batch-note','正在选取文章…'));
      else if(!entries.length)body.append(element('p','news-batch-note',new Date(slot)>new Date()?'待更新':'暂无文章'));
      group.append(body);dayGroup.append(group);
    }
    list.append(dayGroup);
  }
  if(!list.childElementCount) list.append(element('p','empty-state',query?'没有找到相关文章':'首批文章正在准备中'));
  more.hidden=!cursor; retry.hidden=true; status.classList.add('sr-only'); status.textContent=`已加载 ${visible.length} 篇文章`;
}
async function load(older=false) {
  more.disabled=true;
  try {
    const data=await json(`/api/news${older&&cursor?`?before=${encodeURIComponent(cursor)}`:''}`);
    articles=older?[...articles,...data.articles]:data.articles; batches=older?[...batches,...data.batches]:data.batches;cursor=data.nextCursor;
    const current=sourceFilter.value; sourceFilter.replaceChildren(element('option','', '全部来源')); sourceFilter.firstElementChild!.setAttribute('value',''); [...new Set(articles.map(article=>article.source_name))].sort().forEach(source=>{const option=element('option','',source);option.value=source;sourceFilter.append(option);}); sourceFilter.value=current; render();
  } catch { status.textContent='文章加载失败，请重试。';status.classList.remove('sr-only');retry.hidden=false;list.setAttribute('aria-busy','false'); }
  finally { more.disabled=false; }
}
async function openArticle(id:string,writeHistory=false,resumePosition=false) {
  const request=++viewRequest;dispose?.();dispose=undefined;
  if(writeHistory) history.pushState({},'',`?article=${encodeURIComponent(id)}`);
  status.textContent='正在加载文章…'; status.classList.remove('sr-only');
  try {
    const article:Article=await json(`/api/news/${encodeURIComponent(id)}`); if(request!==viewRequest)return;
    activeArticleId=id;
    const saved = resumePosition && progressStore.read()?.itemId===id ? progressStore.read() : null;
    library.hidden=true;reader.hidden=false;document.body.classList.add('reader-page');
    node('news-title').textContent=article.title;
    node('news-meta').textContent=`${article.selection_kind==='hot'?'热点':'阅读'} · ${difficulty(article.difficulty)} · ${article.source_name} · ${article.word_count.toLocaleString()} 词 · 约 ${Math.max(1,Math.ceil(article.word_count/180))} 分钟`;
    node('news-topic').textContent=article.topic;
    favoriteButton.setAttribute('aria-pressed', String(localStorage.getItem(`cet-reading:favorite:${article.id}`) === '1')); favoriteButton.textContent = favoriteButton.getAttribute('aria-pressed') === 'true' ? '已收藏' : '收藏';
    node<HTMLElement>('news-analysis-status').textContent=Number(article.analysis_total ?? 0) ? '可以开始精读' : '内容准备中';
    const attribution=node('news-attribution'); attribution.replaceChildren();
    const sourceLine=element('p','news-editorial-line');
    sourceLine.append(document.createTextNode(`来源：${article.author} · `));
    const source=element('a','',article.source_name);source.href=article.source_url;source.target='_blank';source.rel='noopener noreferrer';
    const license=element('a','',article.license_name);license.href=article.license_url;license.target='_blank';license.rel='noopener noreferrer';
    sourceLine.append(source,document.createTextNode(' · 授权：'),license);
    attribution.append(sourceLine,element('p','news-editorial-line',article.news_label),element('p','news-editorial-line',`学习定位：${studyFit(article.study_profile)} · ${article.study_reason}`),element('p','news-editorial-line',`选用原因：${article.selection_reason}`),element('p','news-editorial-line',`编辑处理：${article.editorial.note}`));
    const content=node('news-content');content.replaceChildren();
    const readingArticle={...article,sections:article.sections.map(section=>({...section,paragraphs:section.paragraphs.slice(1)})),sentences:article.sentences.filter(sentence=>sentence.id!==`${article.id}-title`)};
    dispose=mountIntensive(readingArticle,apiBase,content,{analysisPath:`/api/news/${encodeURIComponent(id)}/analyses`,hideNavigation:true,initialSectionId:saved?.sectionId,initialSentenceId:saved?.sentenceId,onPositionChange:(sectionId,sentenceId)=>savePosition(article,sectionId,sentenceId),onComplete:()=>{void completionStore.mark(article.id).then(()=>render()).catch(()=>render());}});
    node('news-title').focus({preventScroll:true});if(!saved)window.scrollTo({top:0,behavior:'instant'});
  } catch { if(request!==viewRequest)return;showList(false);status.textContent='文章暂时无法加载，请返回列表重试。';status.classList.remove('sr-only'); }
}
function showList(writeHistory=true) {
  ++viewRequest;activeArticleId=null;dispose?.();dispose=undefined;reader.hidden=true;library.hidden=false;document.body.classList.remove('reader-page');
  if(writeHistory)history.pushState({},'',location.pathname);status.classList.add('sr-only');
}
async function refreshProgress() {
  if (document.visibilityState==='hidden') return;
  try {
    const data=await json('/api/news');
    const freshArticles:Summary[]=data.articles??[]; const freshBatches:Batch[]=data.batches??[];
    const freshArticleIds=new Set(freshArticles.map(article=>article.id));
    const freshBatchIds=new Set(freshBatches.map(batch=>batch.scheduled_at));
    articles=[...freshArticles,...articles.filter(article=>!freshArticleIds.has(article.id))];
    batches=[...freshBatches,...batches.filter(batch=>!freshBatchIds.has(batch.scheduled_at))];
    if (!cursor) cursor=data.nextCursor??null;
    if (activeArticleId) {
      const current=articles.find(article=>article.id===activeArticleId);
      if (current) node<HTMLElement>('news-analysis-status').textContent=Number(current.analysis_total ?? 0) ? '可以开始精读' : '内容准备中';
      else {
        const detail=await json(`/api/news/${encodeURIComponent(activeArticleId)}`);
        if (activeArticleId) node<HTMLElement>('news-analysis-status').textContent=Number(detail.analysis_total ?? 0) ? '可以开始精读' : '内容准备中';
      }
    }
    render();
  } catch {
    // Progress is supplementary; keep the current list when a poll fails.
  }
}
function restore() {const id=new URL(location.href).searchParams.get('article');if(id)void openArticle(id);else showList(false);}
startReading.addEventListener('click',()=>document.getElementById('news-content')?.scrollIntoView({behavior:'smooth',block:'start'}));
normalReading.addEventListener('click',()=>document.getElementById('news-content')?.classList.toggle('is-normal-reading'));
readerSizeButtons.forEach(button=>button.addEventListener('click',()=>{localStorage.setItem('cet-reading:news-reader-size',button.dataset.newsReaderSize||'medium');applyNewsReaderPreferences();}));
readerWidthButton.addEventListener('click',()=>{localStorage.setItem('cet-reading:news-reader-wide',document.body.classList.contains('news-reader-wide')?'0':'1');applyNewsReaderPreferences();});
favoriteButton.addEventListener('click',()=>{ if (!activeArticleId) return; const key=`cet-reading:favorite:${activeArticleId}`; const active=localStorage.getItem(key)==='1'; if (active) localStorage.removeItem(key); else localStorage.setItem(key,'1'); favoriteButton.setAttribute('aria-pressed',String(!active)); favoriteButton.textContent=!active?'已收藏':'收藏'; });
resumeLink.addEventListener('click',()=>{const progress=progressStore.read();if(progress?.itemId)void openArticle(progress.itemId,true,true);});
node('news-back').addEventListener('click',()=>showList());search.addEventListener('input',render);more.addEventListener('click',()=>void load(true));retry.addEventListener('click',()=>void load());
window.addEventListener('popstate',restore);void load();restore();setInterval(()=>{void refreshProgress();},10_000);
applyNewsReaderPreferences();
filterButtons.forEach(button=>button.addEventListener('click',()=>{statusFilter=button.dataset.filterStatus||'all';filterButtons.forEach(item=>{const active=item===button;item.classList.toggle('is-active',active);item.setAttribute('aria-pressed',String(active));});render();}));
sourceFilter.addEventListener('change',render); difficultyFilter.addEventListener('change',render);
void Promise.all([progressStore.load(), completionStore.load()]).then(()=>{renderResume();render();});

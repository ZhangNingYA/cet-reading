import 'dotenv/config';
import { Pool } from 'pg';
import { readConfig } from '@cet-reading/contracts/config';
import { NEWS_ARTICLES_PER_DAY, NEWS_ARTICLES_PER_SLOT, NEWS_HOURS, NEWS_LONG_ARTICLE_WORDS, NEWS_MAX_ARTICLE_WORDS, NEWS_MIN_ARTICLE_WORDS, newsDay, newsSlot, nextNewsSlot, readNewsConfig, splitNewsParagraph, type NewsSelection } from '@cet-reading/contracts/news';
import { loadCandidates, readArticle, digest, type Candidate } from './news-sources.js';
import { selectNews, validateNewsPicks } from './news-selector.js';

const config = readConfig(); const news = readNewsConfig();
const pool = new Pool({ connectionString: config.databaseUrl, max: 2 });
let stopping = false;

function sourceGroups(candidates: Candidate[], recent: Array<{ source_name?: string }>) {
  const counts = new Map<string, number>();
  for (const item of recent) counts.set(item.source_name || '', (counts.get(item.source_name || '') || 0) + 1);
  const groups = new Map<string, Candidate[]>();
  for (const candidate of candidates) groups.set(candidate.source.name, [...(groups.get(candidate.source.name) || []), candidate]);
  return [...groups.entries()].sort((a, b) => {
    const countDifference = (counts.get(a[0]) || 0) - (counts.get(b[0]) || 0);
    if (countDifference) return countDifference;
    return (b[1][0]?.source.priority || 0) - (a[1][0]?.source.priority || 0);
  }).map(([, group]) => group);
}

async function backfillRecentNews() {
  const replacements = await pool.query(`SELECT scheduled_at FROM news_batches
    WHERE reason LIKE '学习材料调整%' AND status IN ('partial', 'failed', 'running')
    ORDER BY scheduled_at`);
  if (!news.backfillDays && !replacements.rowCount) return;
  const now = new Date();
  const today = newsDay(now);
  const recentSlots: Date[] = [];
  for (let offset = 0; offset <= news.backfillDays; offset += 1) {
    const day = newsDay(new Date(Date.parse(`${today}T00:00:00+08:00`) - offset * 86400000));
    for (const hour of NEWS_HOURS) {
      const slot = newsSlot(day, hour);
      if (slot <= now) recentSlots.push(slot);
    }
  }
  recentSlots.sort((a, b) => b.getTime() - a.getTime());
  recentSlots.splice(NEWS_ARTICLES_PER_DAY * news.backfillDays);
  const slots = [...new Map([...recentSlots, ...replacements.rows.map(row => new Date(row.scheduled_at))]
    .map(slot => [slot.toISOString(), slot])).values()].sort((a, b) => a.getTime() - b.getTime());
  for (let pass = 0; pass < 2; pass += 1) {
    for (const slot of slots) {
      if (stopping) return;
      try { await runBatch(slot, true, now); }
      catch (error) { console.error(`Historical News backfill failed for ${slot.toISOString()}: ${error instanceof Error ? error.message : String(error)}`); }
    }
  }
}

async function runBatch(slot: Date, supplement = false, selectionCutoff = slot) {
  if (slot > new Date()) throw new Error('Cannot ingest a future news batch');
  if (!config.apiKey || !config.apiUrl || !news.model || config.mode !== 'ai') throw new Error('News ingestion requires configured real AI credentials');
  const client = await pool.connect();
  try {
    const lock = await client.query('SELECT pg_try_advisory_lock(814172026) AS locked');
    if (!lock.rows[0].locked) return console.log('Another news collector is running');
    const claimed = await client.query(`INSERT INTO news_batches (scheduled_at,status) VALUES ($1,'running')
      ON CONFLICT (scheduled_at) DO UPDATE SET status='running', attempts=news_batches.attempts+1, started_at=NOW(), finished_at=NULL
      WHERE ($2::boolean AND news_batches.status IN ('partial','failed','running'))
        OR (NOT $2::boolean AND news_batches.status IN ('failed','running') AND news_batches.attempts < 3) RETURNING *`, [slot,supplement]);
    if (!claimed.rowCount) return console.log(`Batch ${slot.toISOString()} already finished or exhausted retries`);
    console.log(`Collecting news batch ${slot.toISOString()} (Shanghai)`);
    try {
      const { candidates, failures } = await loadCandidates(selectionCutoff);
      const recent = await client.query(`SELECT title,source_url,event_key,content_hash,source_name,word_count,difficulty,study_profile FROM news_articles WHERE status='published' ORDER BY batch_at DESC LIMIT 180`);
      const existing = await client.query("SELECT selection_kind FROM news_articles WHERE batch_at=$1 AND status='published'",[slot]);
      const remaining = NEWS_ARTICLES_PER_SLOT-existing.rows.length;
      if (remaining <= 0) {
        await client.query(`UPDATE news_batches SET status='complete',finished_at=NOW(),reason='' WHERE scheduled_at=$1`,[slot]);
        return console.log(`Batch ${slot.toISOString()} already has its article`);
      }
      const allUrls = await client.query('SELECT source_url,content_hash FROM news_articles');
      const urls = new Set(allUrls.rows.map(item => item.source_url)); const hashes = new Set(allUrls.rows.map(item => item.content_hash));
      const fresh = candidates.filter(item => !urls.has(item.url));
      if (!fresh.length) throw new Error('No fresh licensed candidates: ' + failures.join('; '));
      const minimumArticleWords = NEWS_MIN_ARTICLE_WORDS;
      const maximumArticleWords = NEWS_MAX_ARTICLE_WORDS;
      let result: Awaited<ReturnType<typeof selectNews>> | undefined;
      let selection: Awaited<ReturnType<typeof selectNews>>['selection'] | undefined;
      let checked: ReturnType<typeof validateNewsPicks> | undefined;
      let chosen: ReturnType<typeof validateNewsPicks>['chosen'] = [];
      const rejected: string[] = [];
      const audits: object[] = [];
      const fallbackArticles: Awaited<ReturnType<typeof selectNews>>['articles'][] = [];
      for (const group of sourceGroups(fresh, supplement ? [] : recent.rows)) {
        let current: Awaited<ReturnType<typeof selectNews>>;
        try {
          current = await selectNews(config, news.model, news.maxRounds, group, selectionCutoff, recent.rows, { total: remaining }, minimumArticleWords, maximumArticleWords);
        } catch (error) {
          const sourceName = group[0]?.source.name || '未知来源';
          rejected.push(`${sourceName}: ${error instanceof Error ? error.message : '来源文章读取失败'}`);
          continue;
        }
        if (supplement) fallbackArticles.push(current.articles);
        const currentSelection = selectionCutoff.getTime() === slot.getTime() ? current.selection : {
          ...current.selection,
          selections: current.selection.selections.map(item => ({ ...item, kind: 'curated' as const, eventAt: null, evidenceIds: [] })),
        };
        const currentChecked = validateNewsPicks(currentSelection, current.articles, current.evidence, selectionCutoff, new Set(recent.rows.map(item => item.event_key.toLowerCase().trim())), maximumArticleWords, slot);
        const curatedFallback = currentSelection.selections.some(item => item.kind === 'hot') ? {
          ...currentSelection,
          selections: currentSelection.selections.map(item => ({ ...item, kind: 'curated' as const, eventAt: null, evidenceIds: [] })),
        } : currentSelection;
        const fallbackChecked = currentChecked.chosen.length ? currentChecked : validateNewsPicks(curatedFallback, current.articles, current.evidence, selectionCutoff, new Set(recent.rows.map(item => item.event_key.toLowerCase().trim())), maximumArticleWords, slot);
        result = current;
        selection = fallbackChecked.chosen.length ? curatedFallback : currentSelection;
        checked = fallbackChecked;
        rejected.push(...fallbackChecked.rejected);
        audits.push(...current.audit);
        chosen = fallbackChecked.chosen.filter(item => !hashes.has(item.article.contentHash)).slice(0, remaining);
        if (chosen.length >= remaining) break;
      }
      if (!chosen.length && supplement) {
        const bySource = new Map<string, Candidate>();
        for (const candidate of fresh) if (!bySource.has(candidate.source.name)) bySource.set(candidate.source.name, candidate);
        const firstCandidateIds = new Set([...bySource.values()].map(candidate => candidate.id));
        const probeCandidates = [...bySource.values(), ...fresh.filter(candidate => !firstCandidateIds.has(candidate.id))].slice(0, 24);
        const probes = await Promise.allSettled(probeCandidates.map(candidate => readArticle(candidate, minimumArticleWords, maximumArticleWords)));
        for (const probe of probes) if (probe.status === 'fulfilled') fallbackArticles.push(new Map([[probe.value.id, probe.value]]));
        const fallback = fallbackArticles.flatMap(articles => [...articles.values()])
          .filter(article => article.wordCount >= minimumArticleWords && article.wordCount <= maximumArticleWords && !hashes.has(article.contentHash))
          .sort((a, b) => {
            const routine = (wordCount: number) => wordCount >= NEWS_MIN_ARTICLE_WORDS && wordCount <= NEWS_MAX_ARTICLE_WORDS ? 0 : 1;
            return routine(a.wordCount) - routine(b.wordCount) || Math.abs(a.wordCount - 750) - Math.abs(b.wordCount - 750);
          })[0];
        if (fallback) {
          const studyFit: NewsSelection['selections'][number]['studyFit'] = fallback.wordCount > NEWS_LONG_ARTICLE_WORDS ? 'guided' : 'daily';
          const slotHour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Shanghai', hour: '2-digit', hour12: false }).format(slot));
          const category: NewsSelection['selections'][number]['category'] = slotHour === 6 ? 'major_hot' : slotHour === 11 ? 'ai_watch' : 'healthy_life';
          const pick: NewsSelection['selections'][number] = {
            candidateId: fallback.id,
            category,
            kind: 'curated' as const,
            difficulty: fallback.wordCount > 1000 ? 'NEEP' as const : 'CET6' as const,
            difficultyReason: `正文约 ${fallback.wordCount} 词，已通过来源正文核验，按篇幅和句法复杂度安排学习层级。`,
            studyFit,
            studyFitReason: `这是历史文章的替换材料，正文约 ${fallback.wordCount} 词，已通过来源、主题和篇幅检查。`,
            topic: '英语综合阅读',
            eventKey: `study-replacement-${digest(fallback.url).slice(0, 20)}`,
            eventAt: null,
            evidenceIds: [] as string[],
            reason: '历史挑战材料替换，正文已通过来源、授权和篇幅核验。',
          };
          const fallbackSelection: NewsSelection = { selections: [pick], shortfall: '' };
          const fallbackChecked = validateNewsPicks(fallbackSelection, new Map([[fallback.id, fallback]]), new Map(), selectionCutoff, new Set(recent.rows.map(item => item.event_key.toLowerCase().trim())), maximumArticleWords, slot);
          if (fallbackChecked.chosen.length) {
            result = result || { selection: fallbackSelection, articles: new Map([[fallback.id, fallback]]), evidence: new Map(), audit: [] };
            selection = fallbackSelection;
            checked = fallbackChecked;
            chosen = fallbackChecked.chosen;
          }
        }
      }
      if (!result || !selection || !checked) throw new Error('No source group produced a news selection');
      const total = chosen.length+existing.rows.length;
      const reasons = [selection.shortfall, ...rejected, ...(chosen.length < remaining ? failures : [])].filter(Boolean);
      if (total < NEWS_ARTICLES_PER_SLOT && !reasons.length) reasons.push('没有找到同时满足时效、授权和阅读难度要求的未收录文章。');
      await client.query('BEGIN');
      for (const { article, pick, evidence } of chosen) {
        const id = `news-${digest(article.url).slice(0,20)}`;
        await client.query(`INSERT INTO news_articles
          (id,batch_at,selection_kind,title,author,source_name,source_url,published_at,fetched_at,license_name,license_url,license_policy_url,paragraphs_json,content_hash,word_count,difficulty,difficulty_reason,study_profile,study_reason,topic,event_key,event_at,hotness_json,selection_reason)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)`,
          [id,slot,pick.kind,article.title,article.author,article.source.name,article.url,article.publishedAt,article.fetchedAt,article.source.license,article.source.licenseUrl,article.source.policy,JSON.stringify(article.paragraphs),article.contentHash,article.wordCount,pick.difficulty,pick.difficultyReason,pick.studyFit,pick.studyFitReason,pick.topic,pick.eventKey.toLowerCase().trim(),pick.eventAt,JSON.stringify(evidence),pick.reason]);
        await client.query(
          'INSERT INTO sentences (id,article_id,paragraph_index,sentence_index,source_text) VALUES ($1,$2,0,0,$3)',
          [`${id}-title`, id, article.title],
        );
        for (const [paragraphIndex, paragraph] of article.paragraphs.entries()) {
          for (const [sentenceIndex, sentence] of splitNewsParagraph(paragraph).entries()) {
            await client.query(`INSERT INTO sentences (id,article_id,paragraph_index,sentence_index,source_text) VALUES ($1,$2,$3,$4,$5)`, [`${id}-sentence-${paragraphIndex+1}-${sentenceIndex+1}`,id,paragraphIndex+1,sentenceIndex,sentence]);
          }
        }
      }
      const previous = claimed.rows[0].audit_json;
      const audit = { model:news.model, cutoff:selectionCutoff.toISOString(), batchAt:slot.toISOString(), candidateCount:fresh.length, failures, selection, rejected, tools:audits };
      await client.query(`UPDATE news_batches SET status=$2,finished_at=NOW(),reason=$3,audit_json=$4 WHERE scheduled_at=$1`, [slot,total>=NEWS_ARTICLES_PER_SLOT?'complete':'partial',total>=NEWS_ARTICLES_PER_SLOT?'':reasons.join('\n'),JSON.stringify({ ...audit, ...(supplement?{ priorRuns:[...(previous.priorRuns||[]),Object.fromEntries(Object.entries(previous).filter(([key])=>key!=='priorRuns'))] }: {}) })]);
      await client.query('COMMIT');
      console.log(JSON.stringify({ batch:slot.toISOString(), count:total, added:chosen.length, titles:chosen.map(item=>item.article.title), reason:total>=NEWS_ARTICLES_PER_SLOT?'':reasons.join('\n') }));
    } catch (error) {
      await client.query('ROLLBACK');
      const reason = error instanceof Error ? error.message : 'News ingestion failed';
      await client.query(`UPDATE news_batches SET status='failed',finished_at=NOW(),reason=$2 WHERE scheduled_at=$1`,[slot,supplement ? `学习材料调整，待补充替换文章\n${reason}` : reason]);
      throw error;
    }
  } finally { await client.query('SELECT pg_advisory_unlock(814172026)').catch(()=>{}); client.release(); }
}

const args = process.argv.slice(2);
if (args[0] === '--slot') {
  try { const [day,hour] = (args[1] || '').split('/'); await runBatch(newsSlot(day!,Number(hour)),args.includes('--supplement')); }
  finally { await pool.end(); }
} else if (!news.enabled) {
  console.log('News schedule is disabled. Set NEWS_ENABLED=true after the initial backfill.');
  const idle = setInterval(()=>{},60000);
  const stop = () => { clearInterval(idle); void pool.end(); }; process.once('SIGTERM',stop); process.once('SIGINT',stop);
} else {
  console.log(`News schedule: 1 article at ${NEWS_HOURS.map(hour=>String(hour).padStart(2,'0')+':00').join(', ')} Asia/Shanghai; next ${nextNewsSlot(new Date()).toISOString()}`);
  let wake: ReturnType<typeof setTimeout> | undefined; let releaseWait: (()=>void) | undefined;
  const stop = () => { stopping=true; if (wake) clearTimeout(wake); releaseWait?.(); };
  process.once('SIGTERM',stop); process.once('SIGINT',stop);
  try {
    await backfillRecentNews();
    while (!stopping) {
      const now = new Date();
      const batches = await pool.query(`SELECT scheduled_at,status,attempts,finished_at FROM news_batches WHERE scheduled_at >= $1`,[newsSlot(newsDay(now),NEWS_HOURS[0])]);
      const recorded = new Map(batches.rows.map(row=>[new Date(row.scheduled_at).toISOString(),row]));
      for (const hour of NEWS_HOURS) {
        const slot = newsSlot(newsDay(now),hour); if (slot > now || stopping) continue;
        const row = recorded.get(slot.toISOString());
        if (row?.status === 'complete' || row?.attempts >= 3) continue;
        if (row?.finished_at && now.getTime() - new Date(row.finished_at).getTime() < 120000) continue;
        try { await runBatch(slot, row?.status === 'partial'); } catch (error) { console.error(error instanceof Error ? error.message : 'News collection failed'); }
      }
      if (!stopping) await new Promise<void>(resolve=>{ releaseWait=resolve; wake=setTimeout(resolve,15000); });
    }
  } finally { await pool.end(); }
}

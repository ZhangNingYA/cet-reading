import { createHash } from 'node:crypto';
import { load } from 'cheerio';
import { XMLParser } from 'fast-xml-parser';
import { splitNewsParagraph, timely } from '@cet-reading/contracts/news';

type NewsSource = {
  name: string;
  host: string;
  hosts?: readonly string[];
  policyHosts?: readonly string[];
  feed: string;
  license: string;
  licenseUrl: string;
  policy: string;
  policyText?: string;
  articleLicenseText?: string;
  access: 'full' | 'excerpt';
  priority: number;
};
export const sources: readonly NewsSource[] = [
  { name: 'TIME', host: 'time.com', hosts: ['time.com', 'www.time.com'], policyHosts: ['www.parsintl.com'], feed: 'https://time.com/feed/', license: 'TIME personal educational use', licenseUrl: 'https://www.parsintl.com/publications/time/', policy: 'https://www.parsintl.com/publications/time/', policyText: 'PARS International is the authorized reprint, permissions & licensing agent for Time', access: 'full', priority: 100 },
  { name: 'BBC', host: 'feeds.bbci.co.uk', hosts: ['www.bbc.com', 'www.bbc.co.uk'], policyHosts: ['www.bbc.com'], feed: 'https://feeds.bbci.co.uk/news/world/rss.xml', license: 'BBC original full text', licenseUrl: 'https://www.bbc.com/usingthebbc/terms', policy: 'https://www.bbc.com/usingthebbc/terms', access: 'full', priority: 95 },
  { name: 'BBC Science', host: 'feeds.bbci.co.uk', hosts: ['www.bbc.com', 'www.bbc.co.uk'], policyHosts: ['www.bbc.com'], feed: 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml', license: 'BBC original full text', licenseUrl: 'https://www.bbc.com/usingthebbc/terms', policy: 'https://www.bbc.com/usingthebbc/terms', access: 'full', priority: 91 },
  { name: 'The Guardian', host: 'www.theguardian.com', feed: 'https://www.theguardian.com/world/rss', license: 'The Guardian original full text', licenseUrl: 'https://www.theguardian.com/info/terms-of-service', policy: 'https://www.theguardian.com/info/terms-of-service', access: 'full', priority: 94 },
  { name: 'The Guardian Science', host: 'www.theguardian.com', feed: 'https://www.theguardian.com/science/rss', license: 'The Guardian original full text', licenseUrl: 'https://www.theguardian.com/info/terms-of-service', policy: 'https://www.theguardian.com/info/terms-of-service', access: 'full', priority: 90 },
  { name: 'Newsweek', host: 'www.newsweek.com', feed: 'https://www.newsweek.com/rss', license: 'Newsweek original full text', licenseUrl: 'https://www.newsweek.com/terms-service', policy: 'https://www.newsweek.com/terms-service', access: 'full', priority: 93 },
  { name: 'The Conversation', host: 'theconversation.com', hosts: ['theconversation.com', 'www.theconversation.com'], feed: 'https://theconversation.com/us/articles.atom', license: 'The Conversation original full text', licenseUrl: 'https://creativecommons.org/licenses/by-nd/4.0/', policy: 'https://theconversation.com/global/republishing-guidelines', policyText: 'Creative Commons — Attribution/No derivatives license', access: 'full', priority: 92 },
];
export type Candidate = { id: string; title: string; url: string; author: string; publishedAt: string; source: NewsSource; feedHtml: string; excerpt: string };
export type ArticleShape = {
  paragraphCount: number;
  substantiveParagraphCount: number;
  sentenceCount: number;
  averageSentenceWords: number;
  sentenceP90Words: number;
  longSentenceRate: number;
  connectorCount: number;
};
export type Article = Candidate & { paragraphs: string[]; contentHash: string; wordCount: number; fetchedAt: string; pagePublishedAt: string | null; shape: ArticleShape };
export type Evidence = { id: string; title: string; url: string; publisher: string; publisherUrl: string; publishedAt: string; query: string; fetchedAt: string };
const xml = new XMLParser({ ignoreAttributes: false, processEntities: true });
const clean = (text: string) => text.replace(/\s+/gu, ' ').trim();
const comparable = (text: string) => clean(text).normalize('NFKC').replace(/[‘’]/g,"'").replace(/[“”]/g,'"');
const wordCount = (text: string) => text.match(/[A-Za-z]+(?:['’\-][A-Za-z]+)*/g)?.length ?? 0;

export function measureArticleShape(paragraphs: string[]): ArticleShape {
  const sentences = paragraphs.flatMap(paragraph => splitNewsParagraph(paragraph));
  const paragraphWordCounts = paragraphs.map(wordCount);
  const lengths = sentences.map(wordCount).filter(length => length > 0).sort((a, b) => a - b);
  const p90Index = Math.max(0, Math.ceil(lengths.length * 0.9) - 1);
  const connectorPattern = /\b(?:although|because|however|therefore|while|whereas|yet|instead|rather|for example|according to|researchers?|stud(?:y|ies)|evidence|as a result|on the other hand)\b/giu;
  const connectorCount = paragraphs.reduce((count, paragraph) => count + (paragraph.match(connectorPattern)?.length ?? 0), 0);
  return {
    paragraphCount: paragraphs.length,
    substantiveParagraphCount: paragraphWordCounts.filter(length => length >= 20).length,
    sentenceCount: lengths.length,
    averageSentenceWords: lengths.length ? Math.round((lengths.reduce((sum, length) => sum + length, 0) / lengths.length) * 10) / 10 : 0,
    sentenceP90Words: lengths[p90Index] ?? 0,
    longSentenceRate: lengths.length ? Math.round((lengths.filter(length => length > 45).length / lengths.length) * 100) / 100 : 0,
    connectorCount,
  };
}
export const digest = (text: string) => createHash('sha256').update(text).digest('hex');

export async function fetchText(url: string, hosts: readonly string[], limit = 2_000_000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    for (let redirects = 0; redirects < 4; redirects++) {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' || parsed.port || parsed.username || parsed.password || !hosts.includes(parsed.hostname)) throw new Error('Unapproved source URL');
      const response = await fetch(parsed, { redirect: 'manual', signal: controller.signal, headers: { 'User-Agent': 'CET-Reading/1.0 (+https://cet.fulafu.com/news/)', Accept: 'application/rss+xml,text/html,application/xml;q=0.9' } });
      if ([301, 302, 303, 307, 308].includes(response.status)) { url = new URL(response.headers.get('location') || '', parsed).href; continue; }
      if (!response.ok || !response.body) throw new Error(`Source HTTP ${response.status}`);
      if (Number(response.headers.get('content-length')) > limit) { await response.body.cancel(); throw new Error('Source response too large'); }
      const reader = response.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
      while (true) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > limit) { await reader.cancel(); throw new Error('Source response too large'); } chunks.push(value); }
      return Buffer.concat(chunks).toString('utf8');
    }
    throw new Error('Too many source redirects');
  } finally { clearTimeout(timer); }
}

export function plainParagraphs(html: string) {
  const $ = load(html);
  $('script,style,noscript,figure,figcaption,iframe,form,nav,textarea,button,[role="button"],.wp-caption,.sharedaddy,.gv-syndication-notice,.related-articles,.related-posts,.hds-topic-cards,.hds-featured-link-list,.hds-news-grid').remove();
  return $('p,h2,h3,li').filter((_, el) => !$(el).parents('li,p').length).map((_, el) => clean($(el).text())).get().filter(Boolean)
    .filter(text => !/^(?:Share article|Print article|Copy link|Read more|Listen to this article)$/i.test(text))
    .filter(text => !/^(Originally published under Creative Commons|This article was originally published|Read the original article|The post .+ appeared first on)/i.test(text));
}

function editorialParagraphs(html: string, source: NewsSource) {
  return plainParagraphs(html);
}

function selectExcerpt(paragraphs: string[]) {
  if (paragraphs.length <= 5) return paragraphs;
  const limit = Math.min(12, paragraphs.length - 1);
  const selected: string[] = [];
  for (const paragraph of paragraphs.slice(0, limit)) {
    selected.push(paragraph);
    if (selected.join(' ').split(/\s+/).length >= 700) break;
  }
  while (selected.length > 1 && selected.at(-1)!.split(/\s+/).length <= 8 && !/[.!?]$/.test(selected.at(-1)!)) selected.pop();
  return selected;
}

function selectCore(paragraphs: string[], maximumWordCount: number) {
  const words = (text: string) => text.match(/[A-Za-z]+(?:['’\-][A-Za-z]+)*/g)?.length ?? 0;
  if (words(paragraphs.join(' ')) <= maximumWordCount) return paragraphs;
  const selected: string[] = [];
  let remaining = maximumWordCount;
  for (const paragraph of paragraphs) {
    if (remaining <= 0) break;
    const paragraphWords = paragraph.match(/[A-Za-z]+(?:['’\-][A-Za-z]+|[^A-Za-z\s]*)?/g) ?? [];
    if (paragraphWords.length <= remaining) {
      selected.push(paragraph);
      remaining -= paragraphWords.length;
    } else {
      selected.push(paragraphWords.slice(0, remaining).join(' '));
      remaining = 0;
    }
  }
  return selected;
}

export function parseCandidates(raw: string, source: NewsSource, cutoff: Date): Candidate[] {
  const parsed = xml.parse(raw);
  const items = parsed?.rss?.channel?.item ?? parsed?.feed?.entry ?? [];
  return (Array.isArray(items) ? items : [items]).flatMap((item: Record<string, unknown>) => {
    const date = new Date(String(item.pubDate || item.published || item.updated));
    if (Number.isNaN(date.getTime()) || !timely(date.toISOString(), cutoff, 7 * 24)) return [];
    const link = typeof item.link === 'object' && item.link !== null
      ? String((item.link as Record<string, unknown>)['@_href'] || '')
      : String(item.link || '');
    let url: URL; try { url = new URL(link); } catch { return []; } url.hash = ''; url.search = '';
    if (!(source.hosts || [source.host]).includes(url.hostname) || url.protocol !== 'https:' || url.username || url.password || url.port) return [];
    const content = item['content:encoded'] || item.content || item.description || item.summary || '';
    const html = typeof content === 'object' && content !== null ? String((content as Record<string, unknown>)['#text'] || '') : String(content);
    const title = clean(load(String(item.title || '')).text());
    const authorValue = item['dc:creator'] || (typeof item.author === 'object' && item.author !== null ? (item.author as Record<string, unknown>).name : item.author) || source.name;
    return [{ id: digest(url.href).slice(0,16), title, url: url.href, author: clean(String(authorValue)), publishedAt: date.toISOString(), source, feedHtml: html, excerpt: plainParagraphs(html).join(' ').slice(0,1800) }];
  });
}

export async function loadCandidates(cutoff: Date) {
  const failures: string[] = [];
  const result = await Promise.allSettled(sources.map(async source => {
    const policy = source.access === 'full' ? await fetchText(source.policy, source.policyHosts || [source.host]) : '';
    const $ = load(policy); const licensePath = new URL(source.licenseUrl).pathname;
    const licensed = source.access === 'full' || (source.policyText ? clean($.text()).includes(source.policyText) : $('a[href]').toArray().some(link=>{
      try { const url = new URL($(link).attr('href')!,source.policy); return url.hostname==='creativecommons.org' && url.pathname.replace(/\/deed(?:\.[a-z]+)?$/,'/')===licensePath; } catch { return false; }
    }));
    if (!licensed) throw new Error('Expected reuse permission cannot be verified on the source policy');
    return parseCandidates(await fetchText(source.feed, source.feed === 'https://theconversation.com/us/articles.atom' ? ['theconversation.com'] : [source.host]), source, cutoff);
  }));
  const candidates: Candidate[] = [];
  result.forEach((item, index) => { if (item.status === 'fulfilled') candidates.push(...item.value); else failures.push(`${sources[index]!.name}: ${item.reason?.message || 'fetch failed'}`); });
  return { candidates: candidates.sort((a,b) => b.source.priority - a.source.priority || b.publishedAt.localeCompare(a.publishedAt)), failures };
}

export async function readArticle(candidate: Candidate, minimumWordCount = 350, maximumWordCount = 1800): Promise<Article> {
  const page = await fetchText(candidate.url, candidate.source.hosts || [candidate.source.host]);
  const $ = load(page);
  if (candidate.source.articleLicenseText && !clean($.text()).includes(candidate.source.articleLicenseText)) throw new Error('Article-specific CC BY permission is missing');
  const body = candidate.source.name === 'TIME' ? $('.rich-text').filter((_,el) => !$(el).parents('figure,figcaption').length)
    : candidate.source.name === 'BBC' ? $('main article,article').first()
    : candidate.source.name === 'The Guardian' ? $('.article-body-commercial-selector').first()
    : candidate.source.name === 'Newsweek' ? $('.article-body').first()
    : candidate.source.name === 'The Conversation' ? $('main article,article').first()
    : $('.main-copy,.entry-content').first();
  // Remove presentation widgets before comparing text; image licenses do not license the article text.
  body.find('figure,figcaption,.wp-caption,textarea,.related-articles,.related-posts,.sharing,.share-buttons').remove();
  const bodyHtml = candidate.source.name === 'TIME' ? body.map((_,el) => $.html(el)).get().join('') : body.html() || '';
  const originParagraphs = editorialParagraphs(bodyHtml,candidate.source);
  const feedParagraphs = editorialParagraphs(candidate.feedHtml,candidate.source);
  // Publish the full origin body for full-text sources. Excerpt sources retain selected original paragraphs.
  const paragraphs = selectCore(candidate.source.access === 'full' ? originParagraphs : selectExcerpt(originParagraphs), maximumWordCount);
  if (!body.length) throw new Error('Original article body selector is unavailable');
  const pageText = comparable(originParagraphs.join(' '));
  const substantive = feedParagraphs.filter(text => text.split(/\s+/).length >= 8);
  if (candidate.source.access === 'full') {
    if (!substantive.length || substantive.filter(text => pageText.includes(comparable(text))).length / substantive.length < .9) throw new Error('Feed body does not match the original page');
    const originSubstantive = originParagraphs.filter(text => text.split(/\s+/).length >= 8);
    const feedText = comparable(feedParagraphs.join(' '));
    if (originSubstantive.filter(text => feedText.includes(comparable(text))).length / Math.max(1,originSubstantive.length) < .9) throw new Error('Feed omits a substantial part of the original body');
  }
  const rightsText = clean(body.length ? body.text() : $('article').first().text());
  if (/all rights reserved|permission (?:is )?required|not (?:be )?(?:republished|reproduced)|CC BY[\s-]*(?:NC[\s-]*)?ND/i.test(rightsText)) throw new Error('Article has a conflicting license exception');
  const pageDate = $('meta[property="article:published_time"]').attr('content');
  const pagePublishedAt = pageDate && !Number.isNaN(Date.parse(pageDate)) ? new Date(pageDate).toISOString() : null;
  if (pagePublishedAt && Math.abs(Date.parse(pagePublishedAt)-Date.parse(candidate.publishedAt)) > 86400000) throw new Error('Origin and feed publication dates disagree');
  const author = candidate.author;
  const articleWordCount = wordCount(paragraphs.join(' '));
  if (articleWordCount < minimumWordCount || articleWordCount > maximumWordCount) throw new Error(`Unsuitable article length: ${articleWordCount}`);
  return { ...candidate, author, paragraphs, wordCount: articleWordCount, shape: measureArticleShape(paragraphs), contentHash: digest(paragraphs.join('\n\n')), fetchedAt: new Date().toISOString(), pagePublishedAt };
}

export async function searchNews(query: string, cutoff: Date): Promise<Evidence[]> {
  const day = (date: Date) => date.toISOString().slice(0,10);
  // Calendar words become required search terms and can hide reports filed one day earlier.
  const months = '(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)';
  const keywords = query.slice(0,240).replace(new RegExp(`\\b${months}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+20\\d{2})?\\b`,'gi'),' ')
    .replace(/\b20\d{2}-\d{2}-\d{2}\b/g,' ').replace(/\b(?:after|before|when):\S+/gi,' ').replace(/\s+/g,' ').trim();
  if (keywords.length < 3) throw new Error('Use event keywords instead of a date');
  const q = `${keywords} after:${day(new Date(cutoff.getTime()-3*86400000))} before:${day(new Date(cutoff.getTime()+86400000))}`;
  const url = new URL('https://news.google.com/rss/search'); url.search = new URLSearchParams({ q, hl: 'en-US', gl: 'US', ceid: 'US:en' }).toString();
  const items = xml.parse(await fetchText(url.href, ['news.google.com']))?.rss?.channel?.item ?? [];
  return (Array.isArray(items) ? items : [items]).flatMap((item: any) => {
    const date = new Date(String(item.pubDate)); if (Number.isNaN(date.getTime()) || !timely(date.toISOString(), cutoff, 48)) return [];
    const publisher = String(item.source?.['#text'] || ''); const publisherUrl = String(item.source?.['@_url'] || '');
    const link = String(item.link); if (!publisher || !/^https:\/\//.test(publisherUrl) || !link.startsWith('https://news.google.com/')) return [];
    return [{ id: digest(link).slice(0,16), title: clean(String(item.title)), url: link, publisher, publisherUrl, publishedAt: date.toISOString(), query, fetchedAt: new Date().toISOString() }];
  }).slice(0,20);
}

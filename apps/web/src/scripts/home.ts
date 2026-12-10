import { homeSections } from '../data/sections';

const home = document.querySelector<HTMLElement>('[data-home]');
const apiBase = home?.dataset.apiBase ?? '';

async function json(path: string) {
  const response = await fetch(`${apiBase}${path}`, { signal: AbortSignal.timeout(8_000), cache: 'no-store' });
  if (!response.ok) throw new Error('Home content unavailable');
  return response.json();
}

type Paper = { exam_level: string; year: number; content_state: string; content_kind: string; has_content: boolean };
async function loadPapers() {
  try {
    const { papers } = await json('/api/papers');
    if (!Array.isArray(papers)) return;
    for (const section of homeSections.filter(section => section.slug !== 'news')) {
      const available: Paper[] = papers.filter((paper: Paper) => section.examLevels.includes(paper.exam_level)
        && paper.content_kind === 'imported' && paper.content_state === 'local' && paper.has_content);
      const note = home?.querySelector<HTMLElement>(`[data-board-note="${section.slug}"]`);
      if (!note || !available.length) continue;
      const years = available.map(paper => paper.year).filter(Number.isFinite);
      note.textContent = `${available.length} 套真题${years.length ? ` · ${Math.min(...years)}–${Math.max(...years)}` : ''}`;
    }
  } catch { return; }
}

if (home) {
  void loadPapers();
}

// Reader layout and word counts are independent of the site's appearance setting.
export function createReaderToolbar(target: HTMLElement, options: { appearanceOnly?: boolean; fullscreen?: boolean } = {}) {
  const root = target.closest('.reader-section') ?? target;
  const details = root.querySelector<HTMLElement>('[data-reading-details]') ?? target;
  const stats = document.createElement('span');
  stats.className = 'reading-stats';
  if (!options.appearanceOnly) details.append(stats);
  const fullscreenButton = options.fullscreen ? document.createElement('button') : null;
  let fullscreenChange: (() => void) | undefined;
  const toggleFullscreen = async () => {
    if (!fullscreenButton || fullscreenButton.hidden) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      fullscreenButton.title = '当前浏览器无法进入全屏';
    }
  };
  if (fullscreenButton) {
    fullscreenButton.type = 'button';
    fullscreenButton.className = 'reading-fullscreen-button';
    fullscreenButton.hidden = !document.documentElement.requestFullscreen || !document.exitFullscreen;
    fullscreenButton.addEventListener('click', () => { void toggleFullscreen(); });
    const modeSwitch = root.querySelector<HTMLElement>('.mode-switch');
    const actions = root.querySelector<HTMLElement>('[data-reader-actions]');
    (modeSwitch ?? actions ?? details).append(fullscreenButton);
    fullscreenChange = () => {
      const active = document.fullscreenElement === document.documentElement;
      fullscreenButton.textContent = active ? '退出全屏' : '全屏';
      fullscreenButton.setAttribute('aria-pressed', String(active));
      fullscreenButton.title = active ? '退出全屏（Esc）' : '进入全屏';
    };
    document.addEventListener('fullscreenchange', fullscreenChange);
    fullscreenChange();
  }
  document.body.classList.add('reading-room');
  document.body.classList.toggle('reading-practice', Boolean(options.appearanceOnly));
  return {
    updateStats(text: string) {
      const count = text.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g)?.length ?? 0;
      stats.textContent = count ? `${count.toLocaleString('zh-CN')} 词 · 约 ${Math.max(1, Math.ceil(count / 180))} 分钟` : '慢慢读，读懂每一句';
    },
    toggleFullscreen,
    dispose() {
      if (fullscreenChange) document.removeEventListener('fullscreenchange', fullscreenChange);
      if (document.fullscreenElement === document.documentElement) void document.exitFullscreen().catch(() => {});
      fullscreenButton?.remove();
      stats.remove();
      document.body.classList.remove('reading-room', 'reading-practice');
    },
  };
}

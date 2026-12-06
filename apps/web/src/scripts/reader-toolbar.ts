// Reader layout and word counts are independent of the site's appearance setting.
export function createReaderToolbar(target: HTMLElement, options: { appearanceOnly?: boolean; fullscreen?: boolean } = {}) {
  const root = target.closest('.reader-section') ?? target;
  const details = root.querySelector<HTMLElement>('[data-reading-details]') ?? target;
  const stats = document.createElement('span');
  stats.className = 'reading-stats';
  if (!options.appearanceOnly) details.append(stats);
  const fullscreenButton = options.fullscreen ? document.createElement('button') : null;
  let fullscreenChange: (() => void) | undefined;
  let fallbackFullscreen = false;
  let fullscreenButtonParent: HTMLElement | null = null;
  let fullscreenButtonNextSibling: ChildNode | null = null;
  const fullscreenElement = document.documentElement as unknown as {
    requestFullscreen?: (options?: FullscreenOptions) => Promise<void>;
  };
  const fullscreenDocument = document as Document & { exitFullscreen?: () => Promise<void> };
  const requestFullscreen = fullscreenElement.requestFullscreen?.bind(fullscreenElement);
  const exitFullscreen = fullscreenDocument.exitFullscreen?.bind(fullscreenDocument);
  const supportsFullscreen = Boolean(requestFullscreen && exitFullscreen);

  const restoreFullscreenButton = () => {
    if (!fullscreenButton || !fullscreenButtonParent || fullscreenButton.parentNode !== document.body) return;
    fullscreenButtonParent.insertBefore(
      fullscreenButton,
      fullscreenButtonNextSibling?.parentNode === fullscreenButtonParent ? fullscreenButtonNextSibling : null,
    );
  };
  const syncFullscreenState = () => {
    const browserFullscreen = document.fullscreenElement === document.documentElement;
    if (browserFullscreen) fallbackFullscreen = false;
    const active = browserFullscreen || fallbackFullscreen;
    document.documentElement.classList.toggle('reading-fullscreen', active);
    if (fullscreenButton) {
      if (active && fullscreenButton.parentNode !== document.body) document.body.append(fullscreenButton);
      if (!active) restoreFullscreenButton();
      fullscreenButton.textContent = active ? '退出全屏' : '全屏';
      fullscreenButton.setAttribute('aria-pressed', String(active));
      fullscreenButton.title = active ? '退出全屏（Esc）' : '进入全屏';
    }
  };
  const toggleFullscreen = async () => {
    if (!fullscreenButton) return;
    if (document.fullscreenElement) {
      if (exitFullscreen) await exitFullscreen().catch(() => {});
      return;
    }
    if (fallbackFullscreen) {
      fallbackFullscreen = false;
      syncFullscreenState();
      return;
    }
    if (!supportsFullscreen) {
      fallbackFullscreen = true;
      syncFullscreenState();
      return;
    }
    try {
      await requestFullscreen?.({ navigationUI: 'hide' });
    } catch {
      fallbackFullscreen = true;
      syncFullscreenState();
    }
  };
  if (fullscreenButton) {
    fullscreenButton.type = 'button';
    fullscreenButton.className = 'reading-fullscreen-button';
    fullscreenButton.addEventListener('click', () => { void toggleFullscreen(); });
    const modeSwitch = root.querySelector<HTMLElement>('.mode-switch');
    const actions = root.querySelector<HTMLElement>('[data-reader-actions]');
    (modeSwitch ?? actions ?? details).append(fullscreenButton);
    fullscreenButtonParent = fullscreenButton.parentElement;
    fullscreenButtonNextSibling = fullscreenButton.nextSibling;
    fullscreenChange = syncFullscreenState;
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
      if (document.fullscreenElement === document.documentElement && exitFullscreen) void exitFullscreen().catch(() => {});
      fallbackFullscreen = false;
      document.documentElement.classList.remove('reading-fullscreen');
      restoreFullscreenButton();
      fullscreenButton?.remove();
      stats.remove();
      document.body.classList.remove('reading-room', 'reading-practice');
    },
  };
}

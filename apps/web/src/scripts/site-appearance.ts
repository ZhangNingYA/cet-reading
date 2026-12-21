const storageKey = 'cet-reading:appearance:v1';
const themes = ['paper', 'light', 'sage', 'classic', 'night'] as const;
type Theme = typeof themes[number];
const picker = document.querySelector<HTMLDetailsElement>('[data-site-appearance]');
const trigger = picker?.querySelector('summary');
const buttons = [...document.querySelectorAll<HTMLButtonElement>('.appearance-options button[data-site-theme]')];
const mobileNav = document.querySelector<HTMLElement>('.site-nav');
const currentNavLink = mobileNav?.querySelector<HTMLElement>('[aria-current="page"]');
const colors: Record<Theme, string> = { paper: '#f6efe6', light: '#eef3f1', sage: '#f3eff4', classic: '#f6f7f6', night: '#24262b' };
function apply(theme: Theme, save = false) {
  document.documentElement.dataset.siteTheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', colors[theme]);
  for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.siteTheme === theme));
  if (save) try { localStorage.setItem(storageKey, theme); } catch { /* Still usable for this visit. */ }
}
const initial = document.documentElement.dataset.siteTheme;
apply(themes.find(theme => theme === initial) || 'paper');
for (const button of buttons) button.onclick = () => {
  apply(button.dataset.siteTheme as Theme, true);
  if (picker) picker.open = false;
  trigger?.focus({ preventScroll: true });
};
document.addEventListener('click', event => {
  if (picker && event.target instanceof Node && !picker.contains(event.target)) picker.open = false;
});
picker?.addEventListener('keydown', event => {
  if (event.key === 'Escape') { event.stopPropagation(); picker.open = false; trigger?.focus({ preventScroll: true }); }
});
picker?.addEventListener('focusout', event => {
  if (event.relatedTarget instanceof Node && !picker.contains(event.relatedTarget)) picker.open = false;
});
window.addEventListener('storage', event => {
  if (event.key === storageKey) apply(themes.find(theme => theme === event.newValue) || 'paper');
});
if (mobileNav && currentNavLink && window.matchMedia('(max-width: 800px)').matches) {
  requestAnimationFrame(() => currentNavLink.scrollIntoView({ block: 'nearest', inline: 'center' }));
}

const readerFontButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-reader-font]')];
const summaryToggle = document.querySelector<HTMLButtonElement>('[data-reader-summary]');
const readerFontKey = 'cet-reading:reader-font:v1';
const summaryKey = 'cet-reading:reader-summary:v1';
function applyReaderPrefs() {
  const font = localStorage.getItem(readerFontKey) || 'M';
  document.documentElement.dataset.readerFont = font;
  readerFontButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.readerFont === font)));
  const showSummary = localStorage.getItem(summaryKey) !== '0';
  document.documentElement.classList.toggle('reader-hide-summary', !showSummary);
  summaryToggle?.setAttribute('aria-pressed', String(showSummary));
  if (summaryToggle) summaryToggle.textContent = showSummary ? '显示中文主题' : '隐藏中文主题';
}
readerFontButtons.forEach(button => button.addEventListener('click', () => {
  const value = button.dataset.readerFont || 'M';
  localStorage.setItem(readerFontKey, value);
  applyReaderPrefs();
}));
summaryToggle?.addEventListener('click', () => {
  const hide = !document.documentElement.classList.contains('reader-hide-summary');
  localStorage.setItem(summaryKey, hide ? '0' : '1');
  applyReaderPrefs();
});
applyReaderPrefs();

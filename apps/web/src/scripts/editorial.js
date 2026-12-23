import {
  createIcons,
  ArrowRight,
  ArrowUpDown,
  Bookmark,
  BookOpen,
  Check,
  CircleCheckBig,
  CircleCheck,
  ChevronDown,
  FileText,
  MousePointerClick,
  RotateCcw,
  Search,
  SearchX,
  SlidersHorizontal,
  X,
} from 'lucide';
export const icons = () =>
  createIcons({
    icons: {
      ArrowRight,
      ArrowUpDown,
      Bookmark,
      BookOpen,
      Check,
      CheckCircle2: CircleCheckBig,
      CheckCircle: CircleCheck,
      ChevronDown,
      FileText,
      MousePointerClick,
      RotateCcw,
      Search,
      SearchX,
      SlidersHorizontal,
      X,
    },
  });
export const state = {
  statusFilter: 'all',
  sourceFilter: 'all',
  difficultyFilter: 'all',
  searchQuery: '',
  showSummary: true,
  fontPref: 'M', // S | M | L
  bgPref: 'light', // light | paper
  activeArticleId: null,
};
const key = 'cet-reading:editorial';
function applyPreferences() {
  const { showSummary, fontPref, bgPref } = state;
  document.documentElement.classList.toggle('theme-paper', bgPref === 'paper');
  document.body.dataset.size = fontPref;
  document.body.classList.toggle('hide-summary', !showSummary);
  document.getElementById('toggleSummaryBtn').setAttribute('aria-checked', String(showSummary));
  document.getElementById('toggleSummaryThumb').style.transform =
    showSummary ? 'translateX(18px)' : 'translateX(2px)';
  document.querySelectorAll('.font-pref-btn, .bg-pref-btn').forEach((button) => {
    const selected = button.dataset.font === fontPref || button.dataset.bg === bgPref;
    button.setAttribute('aria-pressed', String(selected));
  });
}
function changed() {
  applyPreferences();
  const { showSummary, fontPref, bgPref } = state;
  try {
    localStorage.setItem(key, JSON.stringify({ showSummary, fontPref, bgPref }));
  } catch {}
  document.dispatchEvent(new Event('preferences'));
}
// Settings dropdown
const navButton = document.getElementById('nav-toggle');
const nav = document.getElementById('main-nav');
function setNav(open) {
  nav.classList.toggle('is-open', open);
  navButton.setAttribute('aria-expanded', String(open));
}
navButton.addEventListener('click', () =>
  setNav(!nav.classList.contains('is-open')),
);
document.addEventListener('click', (e) => {
  if (!navButton.contains(e.target) && !nav.contains(e.target)) setNav(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && nav.classList.contains('is-open')) {
    setNav(false);
    navButton.focus();
  }
});
const settingsBtn = document.getElementById('settingsBtn');
const settingsMenu = document.getElementById('settingsMenu');
settingsBtn.addEventListener('click', (e) => {
  setNav(false);
  e.stopPropagation();
  settingsMenu.classList.toggle('hidden');
});
document.addEventListener('click', (e) => {
  if (!settingsMenu.contains(e.target) && e.target !== settingsBtn) {
    settingsMenu.classList.add('hidden');
  }
});

document.getElementById('toggleSummaryBtn').addEventListener('click', () => {
  state.showSummary = !state.showSummary;
  changed();
});
document.querySelectorAll('.font-pref-btn, .bg-pref-btn').forEach((button) => {
  button.addEventListener('click', () => {
    if (button.dataset.font) state.fontPref = button.dataset.font;
    if (button.dataset.bg) state.bgPref = button.dataset.bg;
    changed();
  });
});

new MutationObserver(() =>
  settingsBtn.setAttribute(
    'aria-expanded',
    String(!settingsMenu.classList.contains('hidden')),
  ),
).observe(settingsMenu, { attributes: true });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !settingsMenu.classList.contains('hidden')) {
    settingsMenu.classList.add('hidden');
    settingsBtn.focus();
  }
});
try {
  const pref = JSON.parse(localStorage.getItem(key) || '{}');
  if (pref.showSummary === false) state.showSummary = false;
  if (['S', 'L'].includes(pref.fontPref)) state.fontPref = pref.fontPref;
  if (pref.bgPref === 'paper') state.bgPref = 'paper';
} catch {}
applyPreferences();
icons();

// Lists restored from the back/forward cache may predate a reading session.
window.addEventListener('pageshow', (event) => {
  if (
    event.persisted &&
    !document.body.classList.contains('reader-page') &&
    document.querySelector('#library, #news-library, #home-title')
  )
    location.reload();
});

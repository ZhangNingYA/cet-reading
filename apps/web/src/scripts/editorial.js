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
  bilingual: true,
};
const key = 'cet-reading:editorial';
function changed() {
  const { showSummary, fontPref, bgPref } = state;
  try {
    localStorage.setItem(
      key,
      JSON.stringify({ showSummary, fontPref, bgPref }),
    );
  } catch {}
  document.body.classList.toggle('theme-paper', bgPref === 'paper');
  document.body.dataset.size = fontPref;
  document.body.classList.toggle('hide-summary', !showSummary);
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

// Toggle Chinese summary
document
  .getElementById('toggleSummaryBtn')
  .addEventListener('click', function () {
    state.showSummary = !state.showSummary;
    this.setAttribute('aria-checked', state.showSummary);
    this.className = state.showSummary
      ? 'relative inline-flex h-5 w-9 items-center rounded-full bg-forest transition-colors'
      : 'relative inline-flex h-5 w-9 items-center rounded-full bg-gray-200 transition-colors';
    document.getElementById('toggleSummaryThumb').style.transform =
      state.showSummary ? 'translateX(18px)' : 'translateX(2px)';
    changed();
  });

// Font size preferences
document.querySelectorAll('.font-pref-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.fontPref = btn.dataset.font;
    document.querySelectorAll('.font-pref-btn').forEach((b) => {
      b.className =
        b === btn
          ? 'font-pref-btn py-1 rounded-md bg-white text-forest shadow-sm transition-colors'
          : 'font-pref-btn py-1 rounded-md text-gray-600 hover:text-gray-900 transition-colors';
    });
    changed();
  });
});

// Page background mode
document.querySelectorAll('.bg-pref-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.bgPref = btn.dataset.bg;
    changed();

    document.querySelectorAll('.bg-pref-btn').forEach((b) => {
      b.className =
        b === btn
          ? 'bg-pref-btn py-1.5 rounded-md bg-white text-forest shadow-sm transition-colors'
          : 'bg-pref-btn py-1.5 rounded-md text-gray-600 hover:text-gray-900 transition-colors';
    });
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
  if (pref.showSummary === false)
    document.getElementById('toggleSummaryBtn').click();
  if (['S', 'L'].includes(pref.fontPref))
    document.querySelector('[data-font="' + pref.fontPref + '"]').click();
  if (pref.bgPref === 'paper')
    document.querySelector('[data-bg="paper"]').click();
} catch {}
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

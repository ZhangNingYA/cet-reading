import { fileURLToPath } from 'node:url';
export default {
  content: [
    'layouts/Editorial.astro',
    'pages/index.astro',
    'pages/news.astro',
    'scripts/editorial.js',
    'scripts/news-library.js',
  ].map((file) =>
    fileURLToPath(new URL('./src/' + file, import.meta.url)).replaceAll(
      '\\',
      '/',
    ),
  ),
  theme: {
    extend: {
      colors: {
        canvas: 'var(--canvas)',
        paper: 'var(--paper)',
        ink: 'var(--ink)',
        muted: 'var(--muted)',
        quiet: 'var(--quiet)',
        accent: 'var(--accent)',
        tint: 'var(--accent-pale)',
        panel: 'var(--panel-line)',
        'paper-warm': 'var(--paper-warm)',
        forest: {
          DEFAULT: '#0D6E52',
          dark: '#09523D',
          light: '#148A68',
        },
        sage: {
          tint: '#EBF4F0',
          border: '#CFE3DA',
        },
        hairline: 'var(--line)',
      },
      fontFamily: {
        sans: ['Inter', 'Noto Sans SC', 'system-ui', 'sans-serif'],
        serif: ['Newsreader', 'Georgia', 'serif'],
      },
    },
  },
};

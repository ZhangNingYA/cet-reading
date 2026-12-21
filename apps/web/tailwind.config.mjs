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
        paper: '#F7F8F6',
        'paper-warm': '#FBF7EE',
        forest: {
          DEFAULT: '#0D6E52',
          dark: '#09523D',
          light: '#148A68',
        },
        sage: {
          tint: '#EBF4F0',
          border: '#CFE3DA',
        },
        hairline: '#E4E8E5',
      },
      fontFamily: {
        sans: ['Inter', 'Noto Sans SC', 'system-ui', 'sans-serif'],
        serif: ['Newsreader', 'Georgia', 'serif'],
      },
    },
  },
};

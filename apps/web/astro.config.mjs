import tailwindcss from 'tailwindcss';
import theme from './tailwind.config.mjs';
import { defineConfig } from 'astro/config';

export default defineConfig({
  vite: { css: { postcss: { plugins: [tailwindcss(theme)] } } },
  output: 'static',
  site: 'https://cet.example.com',
});


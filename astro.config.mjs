import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://shubhavele.life/',
  output: 'static',
  trailingSlash: 'always',
  devToolbar: { enabled: false },
});

import { defineConfig } from 'astro/config';
import { fileURLToPath } from 'node:url';
import { includeInternalResearch } from './src/lib/internal-research.mjs';
import { publicSiteOrigin } from './src/lib/public-site-target.mjs';

export default defineConfig({
  site: publicSiteOrigin(process.env.SHUBHAVELE_PAGES_SITE_TARGET),
  output: 'static',
  integrations: [{
    name: 'shubhavele-release-pages',
    hooks: {
      'astro:config:setup'({ injectRoute }) {
        const internal = includeInternalResearch();
        injectRoute({
          pattern: internal ? '/research/competitors' : '/404.html',
          entrypoint: fileURLToPath(new URL(internal
            ? './src/internal/research/competitors.astro'
            : './src/internal/pages/not-found.ts', import.meta.url)),
        });
      },
    },
  }],
  trailingSlash: 'always',
  devToolbar: { enabled: false },
});

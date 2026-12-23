import { defineConfig } from 'astro/config';
import { fileURLToPath } from 'node:url';
import { resolvePublicBuild } from './src/lib/public-site-target.mjs';

const release = resolvePublicBuild(process.env);

export default defineConfig({
  site: release.origin,
  output: 'static',
  integrations: [{
    name: 'shubhavele-release-pages',
    hooks: {
      'astro:config:setup'({ injectRoute }) {
        const internal = release.includeResearch;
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

import { defineConfig } from 'astro/config';
import { fileURLToPath } from 'node:url';
import { resolvePublicBuild } from './src/lib/public-site-target.mjs';
import { loadApprovedPublicLegal } from './src/lib/approved-public-legal.mjs';

const release = resolvePublicBuild(process.env);
const approvedLegal = loadApprovedPublicLegal(process.env);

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
        for (const route of approvedLegal?.routes || []) {
          injectRoute({
            pattern: route + 'index.html',
            entrypoint: fileURLToPath(new URL('./src/internal/pages/approved-legal.ts', import.meta.url)),
          });
        }
      },
    },
  }],
  trailingSlash: 'always',
  devToolbar: { enabled: false },
});

import { defineConfig } from 'astro/config';
import { fileURLToPath } from 'node:url';
import { resolvePublicBuild, STAGING_TARGET } from './src/lib/public-site-target.mjs';
import { loadApprovedPublicLegal } from './src/lib/approved-public-legal.mjs';
import { printableAccountIntegrations } from './src/printable/local-astro-integration.mjs';
import { customerWorkspaceStaticBuild } from './src/lib/customer-workspace-static-build.mjs';

const release = resolvePublicBuild(process.env);
const approvedLegal = loadApprovedPublicLegal(process.env);

export default defineConfig({
  site: release.origin,
  output: 'static',
  ...(release.target === STAGING_TARGET ? { outDir: './.customer-staging-dist' } : {}),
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
        if (release.target !== STAGING_TARGET) {
          injectRoute({
            pattern: '/product-readiness',
            entrypoint: fileURLToPath(new URL('./src/internal/product-readiness/index.astro', import.meta.url)),
          });
          injectRoute({
            pattern: '/sitemap.xml',
            entrypoint: fileURLToPath(new URL('./src/internal/pages/sitemap.xml.ts', import.meta.url)),
          });
        }
        for (const route of approvedLegal?.routes || []) {
          injectRoute({
            pattern: route + 'index.html',
            entrypoint: fileURLToPath(new URL('./src/internal/pages/approved-legal.ts', import.meta.url)),
          });
        }
      },
    },
  }, ...printableAccountIntegrations(process.env), customerWorkspaceStaticBuild()],
  trailingSlash: 'always',
  devToolbar: { enabled: false },
});

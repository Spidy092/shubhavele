import type { APIRoute } from 'astro';
import { resolvePublicBuild, STAGING_TARGET } from '../lib/public-site-target.mjs';

// Static endpoint. Match the sitemap to this exact catalogue build; not a
// privacy boundary and not a robots policy change for guest or studio Workers.
export const GET: APIRoute = ({ site }) => {
  if (resolvePublicBuild(process.env).target === STAGING_TARGET) {
    return new Response('User-agent: *\nDisallow: /\n', {
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
  if (!site) throw new Error('The public site origin was not configured');
  return new Response(`User-agent: *\nAllow: /\n\nSitemap: ${new URL('/sitemap.xml', site).href}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};

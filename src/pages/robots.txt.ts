import type { APIRoute } from 'astro';

// Static endpoint. Match the sitemap to this exact catalogue build; not a
// privacy boundary and not a robots policy change for guest or studio Workers.
export const GET: APIRoute = ({ site }) => {
  if (!site) throw new Error('The public site origin was not configured');
  return new Response(`User-agent: *\nAllow: /\n\nSitemap: ${new URL('/sitemap.xml', site).href}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};

import type { APIRoute } from 'astro';
import { includeInternalResearch } from '../../lib/internal-research.mjs';
import { templates } from '../../templates/shared/catalogue';
import { saveDates } from '../../lib/save-dates';

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export const GET: APIRoute = ({ site }) => {
  const origin = site;
  if (!origin) throw new Error('The public site origin was not configured');
  const paths = [
    '/',
    ...templates.map((template) => `/invitations/${template.id}/`),
    '/save-the-date/',
    ...saveDates.map((design) => `/save-the-date/${design.id}/`),
    ...(includeInternalResearch() ? ['/research/competitors/'] : []),
  ];

  const entries = paths
    .map((path) => {
      const loc = new URL(path, origin).toString();
      return `  <url>\n    <loc>${escapeXml(loc)}</loc>\n  </url>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};

import type { APIRoute } from 'astro';
import { loadApprovedPublicLegal } from '../../lib/approved-public-legal.mjs';

// This endpoint is injected only in a confirmed legal-enabled build.
// No catch-all or always-200 absent-policy stub.
export const prerender = true;
export const GET: APIRoute = ({ url }) => {
  const policy = loadApprovedPublicLegal(process.env);
  const route = url.pathname.endsWith('/index.html') ? url.pathname.slice(0, -'index.html'.length) : '';
  const body = policy?.pages[route];
  if (!body) throw new Error('Approved legal route is not enabled');
  return new Response(body, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
};

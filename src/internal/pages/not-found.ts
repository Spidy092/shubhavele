// A top-level 404.html prevents Cloudflare Pages from returning the home page
// for unrecognised routes, including private research and Photo Studio paths.
import type { APIRoute } from 'astro';

export const GET: APIRoute = () => new Response(
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Page not found | Shubhavele</title></head><body><main><h1>Page not found</h1><p>This page is not part of the invitation catalogue.</p><a href="/">Back to Shubhavele</a></main></body></html>',
  { headers: { 'content-type': 'text/html; charset=utf-8' } },
);

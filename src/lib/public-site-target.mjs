// Build-time allowlist; never derive canonical links from headers, an input URL,
// a Pages preview hostname, a customer domain or a sandbox name.
export function publicSiteOrigin(target) {
  if (target === undefined || target === 'apex') return 'https://shubhavele.life/';
  if (target === 'live') return 'https://live.shubhavele.life/';
  throw new Error('SHUBHAVELE_PAGES_SITE_TARGET must be unset, apex or live');
}

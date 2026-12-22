// Only run after a clean Astro build of the isolated customer TEST branch.
import { lstat, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const TEST_ORIGIN = 'https://shubhavele-customer-staging.bhaivatech.workers.dev';
const PRODUCTION_HOST = 'shubhavele.life';
const excludedPaths = ['/research/competitors', '/product-readiness', '/sitemap.xml'];
const excludedFiles = ['research/competitors/index.html', 'product-readiness/index.html', 'sitemap.xml'];
const expectedLinks = new Map([
  ['index.html', { html: '<a href="/research/competitors/">Competitor research</a>', count: 1 }],
  ['app/index.html', { html: '<a href="/product-readiness/">Availability</a>', count: 2 }],
]);

function must(condition, message) {
  if (!condition) throw new Error(message);
}

async function fileList(base, parent = '') {
  const files = [];
  for (const entry of await readdir(join(base, parent), { withFileTypes: true })) {
    const relative = parent ? `${parent}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...await fileList(base, relative));
    else {
      must(entry.isFile(), `Refusing a non-regular staging asset: ${relative}.`);
      files.push(relative);
    }
  }
  return files;
}

function attributes(tag) {
  const attrs = new Map();
  const body = tag.replace(/^<[\w:-]+\b/i, '').slice(0, -1);
  for (const [, name, double, single, bare] of body.matchAll(/([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) {
    const key = name.toLowerCase();
    // HTML keeps the first duplicate attribute.
    if (!attrs.has(key)) attrs.set(key, double ?? single ?? bare ?? '');
  }
  return attrs;
}

const openTags = /<[a-z][\w:-]*(?=[\s/>])(?:[^<>"']|"[^"]*"|'[^']*')*>/gi;

function routePath(pathname) {
  return decodeURIComponent(pathname).replace(/\/index\.html$/i, '').replace(/\.html$/i, '')
    .replace(/\/+$/, '').toLowerCase();
}

function isExcluded(pathname) {
  const path = routePath(pathname);
  return excludedPaths.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

function isProductionUrl(value) {
  if (!value) return false;
  try {
    const url = new URL(value, TEST_ORIGIN);
    return [PRODUCTION_HOST, `www.${PRODUCTION_HOST}`].includes(url.hostname);
  } catch {
    return false;
  }
}

function stripCanonicalMetadata(html) {
  return html.replace(/<head\b[^>]*>[\s\S]*?<\/head\s*>/i, (head) => head.replace(openTags, (tag) => {
    const attrs = attributes(tag);
    const canonical = /^<link\b/i.test(tag) && attrs.get('rel')?.toLowerCase().split(/\s+/).includes('canonical');
    const socialUrl = /^<meta\b/i.test(tag) && attrs.get('property')?.toLowerCase() === 'og:url';
    return isProductionUrl(canonical ? attrs.get('href') : socialUrl ? attrs.get('content') : null) ? '' : tag;
  }));
}

function assertNoExcludedLinks(html, file) {
  const base = new URL(`/${file.replace(/index\.html$/, '')}`, TEST_ORIGIN);
  for (const [tag] of html.matchAll(openTags)) {
    const attrs = attributes(tag);
    for (const name of ['href', 'src', 'action']) {
      const target = attrs.get(name);
      if (!target) continue;
      let url;
      try {
        url = new URL(target, base);
      } catch {
        continue;
      }
      if (url.origin === TEST_ORIGIN || isProductionUrl(url.href)) {
        must(!isExcluded(url.pathname), `Excluded route still referenced in ${file}; review the link before preparing assets.`);
      }
    }
  }
}

export async function prepareStagingAssets(root) {
  const config = JSON.parse(await readFile(join(root, 'wrangler.jsonc'), 'utf8'));
  must(config.name === 'shubhavele-customer-staging' &&
    config.main === 'deploy/customer-staging/entry.mjs' && config.assets?.directory === './dist' &&
    config.workers_dev === true && config.preview_urls === false &&
    !['route', 'routes', 'env', 'triggers'].some((key) => Object.hasOwn(config, key)) &&
    config.vars?.APP_ENV === 'staging' && config.vars?.APP_ORIGIN === TEST_ORIGIN &&
    config.vars?.CASHFREE_MODE === 'sandbox', 'Use only the reviewed customer TEST staging configuration.');
  const dist = join(root, 'dist');
  must((await lstat(dist)).isDirectory(), 'dist must be a real directory, not a link.');
  const files = await fileList(dist);
  for (const required of ['index.html', 'app/index.html', 'app/studio.js', ...excludedFiles]) {
    must(files.includes(required), `Missing ${required}; run a clean Astro build before preparing staging assets.`);
  }
  must(!files.some((file) => file === '_headers' || file === '_redirects'),
    'Unexpected asset control file; run a clean Astro build and review staging headers and redirects.');
  must(files.filter((file) => isExcluded(`/${file}`)).every((file) => excludedFiles.includes(file)),
    'Unexpected alternative file for an excluded staging route.');
  const edits = [];
  for (const file of files.filter((f) => f.endsWith('.html') && !excludedFiles.includes(f))) {
    const original = await readFile(join(dist, file), 'utf8');
    const expected = expectedLinks.get(file);
    if (expected) must(original.split(expected.html).length - 1 === expected.count,
      `Expected staging-exclusion link markup changed in ${file}; stop and review.`);
    const prepared = stripCanonicalMetadata(expected ? original.replaceAll(expected.html, '') : original);
    assertNoExcludedLinks(prepared, file);
    if (prepared !== original) edits.push([file, prepared]);
  }

  // No asset changes happen until every retained page and excluded route is checked.
  for (const [file, html] of edits) await writeFile(join(dist, file), html);
  for (const file of excludedFiles) await unlink(join(dist, file));
  await writeFile(join(dist, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  await writeFile(join(dist, '_headers'), '/*\n  X-Robots-Tag: noindex, nofollow\n  Cache-Control: no-store\n', { flag: 'wx' });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await prepareStagingAssets(fileURLToPath(new URL('../../', import.meta.url)));
}

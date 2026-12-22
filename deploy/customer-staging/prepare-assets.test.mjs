import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { prepareStagingAssets } from './prepare-assets.mjs';

const home = '<!doctype html><html><head><link href="https://shubhavele.life/" rel="canonical"><meta content="https://shubhavele.life/" property="og:url"><link rel="stylesheet" href="/style.css"></head><body><a href="/research/competitors/">Competitor research</a><a href="/invitations/naadu/">Naadu</a></body></html>';
const app = '<!doctype html><html><head><script src="/app/studio.js"></script></head><body><a href="/product-readiness/">Availability</a><h1>Make it yours.</h1><a href="/product-readiness/">Availability</a></body></html>';
const demo = '<!doctype html><html><head><link rel="canonical" href="//www.shubhavele.life/invitations/naadu/"><meta property="og:image" content="https://shubhavele.life/art/naadu.webp"></head><body><a href="/app/?template=naadu">Customize Naadu</a></body></html>';
const config = {
  name: 'shubhavele-customer-staging', main: 'deploy/customer-staging/entry.mjs',
  workers_dev: true, preview_urls: false, assets: { directory: './dist' },
  vars: {
    APP_ENV: 'staging', APP_ORIGIN: 'https://shubhavele-customer-staging.bhaivatech.workers.dev',
    CASHFREE_MODE: 'sandbox',
  },
};

async function fixture(t, overrides = {}, configOverrides = {}) {
  const root = await mkdtemp(join(tmpdir(), 'shubhavele-stage-scope-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const files = {
    'index.html': home,
    'app/index.html': app,
    'app/studio.js': '// required app asset',
    'invitations/naadu/index.html': demo,
    'research/competitors/index.html': '<p>test excluded research</p>',
    'product-readiness/index.html': '<p>test excluded readiness</p>',
    'sitemap.xml': '<urlset/>',
    'robots.txt': 'User-agent: *\nAllow: /\n',
    'style.css': 'body{color:black}',
    ...overrides,
  };
  await writeFile(join(root, 'wrangler.jsonc'), JSON.stringify({ ...config, ...configOverrides }));
  for (const [file, text] of Object.entries(files)) {
    if (text === null) continue;
    const target = join(root, 'dist', file);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, text);
  }
  return root;
}

const read = (root, file) => readFile(join(root, 'dist', file), 'utf8');

test('removes just staging exclusions, approved links and production page metadata', async (t) => {
  const root = await fixture(t);
  await prepareStagingAssets(root);
  for (const file of ['research/competitors/index.html', 'product-readiness/index.html', 'sitemap.xml', '_redirects']) {
    await assert.rejects(read(root, file), { code: 'ENOENT' });
  }
  const landing = await read(root, 'index.html');
  const studio = await read(root, 'app/index.html');
  const retainedDemo = await read(root, 'invitations/naadu/index.html');
  assert.doesNotMatch(landing, /canonical|og:url|Competitor research/);
  assert.doesNotMatch(studio, /Availability/);
  assert.doesNotMatch(retainedDemo, /canonical/);
  assert.match(landing, /href="\/invitations\/naadu\/"/);
  assert.match(studio, /Make it yours\./);
  assert.match(studio, /\/app\/studio.js/);
  assert.match(retainedDemo, /href="\/app\/\?template=naadu"/);
  assert.match(retainedDemo, /property="og:image"/);
  assert.equal(await read(root, 'app/studio.js'), '// required app asset');
  assert.equal(await read(root, 'style.css'), 'body{color:black}');
  assert.equal(await read(root, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  assert.equal(await read(root, '_headers'), '/*\n  X-Robots-Tag: noindex, nofollow\n  Cache-Control: no-store\n');
});

test('unknown or missing expected anchor markup fails before any writes or deletion', async (t) => {
  const root = await fixture(t, { 'app/index.html': app.replace('Availability', 'Different text') });
  await assert.rejects(prepareStagingAssets(root), /expected staging-exclusion link markup changed/i);
  assert.equal(await read(root, 'index.html'), home);
  assert.equal(await read(root, 'sitemap.xml'), '<urlset/>');
  await assert.rejects(read(root, '_headers'), { code: 'ENOENT' });
});

test('fails closed on an extra excluded URL elsewhere, including production absolute links', async (t) => {
  const root = await fixture(t, {
    'invitations/naadu/index.html': demo.replace('</body>', '<a href="https://shubhavele.life/product-readiness/?test=1">unexpected</a></body>'),
  });
  await assert.rejects(prepareStagingAssets(root), /Excluded route still referenced in invitations\/naadu/);
  assert.equal(await read(root, 'index.html'), home);
});

test('fails closed on missing files, alternate route assets or a redirect file', async (t) => {
  for (const [extra, error] of [
    [{ 'sitemap.xml': null }, /Missing sitemap.xml/],
    [{ 'research/competitors.html': '<p>alias</p>' }, /Unexpected alternative file/],
    [{ _redirects: '/sitemap.xml / 302' }, /Unexpected asset control file/],
  ]) {
    const root = await fixture(t, extra);
    await assert.rejects(prepareStagingAssets(root), error);
    assert.equal(await read(root, 'index.html'), home);
  }
});

test('returns without mutation for non-TEST config or a symlinked asset', async (t) => {
  const wrong = await fixture(t, {}, { name: 'production' });
  await assert.rejects(prepareStagingAssets(wrong), /reviewed customer TEST/);
  assert.equal(await read(wrong, 'index.html'), home);
  const root = await fixture(t);
  const dist = join(root, 'dist');
  await symlink(join(dist, 'style.css'), join(dist, 'link.css'));
  await assert.rejects(prepareStagingAssets(root), /non-regular staging asset/);
  assert.equal(await read(root, 'index.html'), home);
});

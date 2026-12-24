// Run after npm run build:customer-staging.
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {STAGING_ORIGIN} from '../../src/lib/public-site-target.mjs';

const dist = new URL('../../.customer-staging-dist/', import.meta.url);
const read = path => readFileSync(new URL(path, dist), 'utf8');
assert.equal(read('robots.txt'), 'User-agent: *\nDisallow: /\n');
assert.match(read('404.html'), /Page not found/);
for (const path of ['research', 'product-readiness', 'sitemap.xml', 'studio-source']) {
  assert.equal(existsSync(new URL(path, dist)), false, path);
}
assert.match(read('index.html'), new RegExp('rel="canonical" href="' + RegExp.escape(STAGING_ORIGIN) + '/"'));
assert.doesNotMatch(read('index.html'), /href="\/research\/|instabox\.tech/);
assert.doesNotMatch(read('app/index.html'), /href="\/product-readiness\//);
console.log('Customer staging assets passed isolation checks.');

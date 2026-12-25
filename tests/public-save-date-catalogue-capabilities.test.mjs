import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const collection = read('src/pages/save-the-date/index.astro');
const detail = read('src/pages/save-the-date/[id].astro');
const form = read('src/components/SaveDatePersonalization.astro');
const source = stripTypeScriptTypes(read('src/lib/save-dates.ts'), { mode: 'strip' });
const { saveDates } = await import('data:text/javascript,' + encodeURIComponent(source));

test('collection cards advertise the exact existing scene action before selection', () => {
  assert.deepEqual(saveDates.map(d => [d.id, d.action]), [
    ['rose-post', 'Open the rose'],
    ['first-flame', 'Light the lamp'],
    ['monsoon-plume', 'Unfurl the plume'],
    ['blossom-passage', 'Open the gate'],
    ['wingbeat', 'Release the butterflies'],
    ['silver-tide', 'Raise the moon'],
    ['golden-coordinates', 'Follow the map'],
  ]);
  const grid = collection.slice(collection.indexOf('<div class="svt-grid">'), collection.indexOf('</section>', collection.indexOf('<div class="svt-grid">')));
  assert.match(grid, /saveDates\.map\(\(design, index\) =>/);
  assert.ok(grid.includes('href={`/save-the-date/${design.id}/`}'));
  assert.ok(grid.includes('data-svt-category={design.category}'));
  assert.ok(grid.includes('<h3>{design.name}</h3>'));
  assert.ok(grid.includes('<span>Try: {design.action} <span aria-hidden="true">›</span></span>'));
  assert.ok(!grid.includes('Try the reveal'));
  assert.ok(detail.includes('data-opening={design.action} hidden>{design.action}</button>'));
  assert.match(detail, /getStaticPaths\(\)[\s\S]*saveDates\.map/);
});

test('collection sample capability disclosure agrees with the existing personalisation form', () => {
  assert.match(collection, /Try two names, a wedding date and an optional city or location in a fictional sample\./);
  assert.match(collection, /Your changes stay in this tab; they do not save or publish an invitation\./);
  assert.deepEqual([...form.matchAll(/<input[^>]*\bname="([^"]+)"/g)].map(m => m[1]), ['first', 'second', 'date', 'city']);
  for (const name of ['first', 'second', 'date']) assert.match(form, new RegExp('<input[^>]*name="' + name + '"[^>]*required'));
  assert.doesNotMatch(form.match(/<input[^>]*name="city"[^>]*>/)?.[0] ?? '', /\brequired\b/);
  assert.match(form, /Only this tab changes\. Your entry is not saved or sent anywhere/);
  assert.match(detail, /Fictional sample · No sound · No account needed/);
});

test('sample disclosures remain ordinary static markup and existing category JS only filters cards', () => {
  const markup = collection.split('<script>')[0];
  assert.ok(markup.includes('Your changes stay in this tab'));
  assert.ok(markup.includes('{design.action}'));
  assert.match(markup, /data-svt-filters hidden/);
  assert.match(collection, /card\.hidden = button\.dataset\.svtFilter !== 'all' && button\.dataset\.svtFilter !== card\.dataset\.svtCategory/);
  assert.doesNotMatch(markup, /(?:₹|\b(?:buy|checkout|publish now)\b)/i);
});

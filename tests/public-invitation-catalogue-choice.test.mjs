import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const demoIds = readdirSync(new URL('../src/templates/', import.meta.url), { withFileTypes: true })
  .filter(x => x.isDirectory())
  .map(x => x.name)
  .filter(id => { try { return JSON.parse(read('src/templates/' + id + '/demo.json')).id === id; } catch { return false; } });
const home = read('src/pages/index.astro');
const collection = home.slice(home.indexOf('<section class="collection"'), home.indexOf('<section class="save-date-feature"'));
const entry = await import('data:text/javascript,' + encodeURIComponent(read('src/studio/guest-entry.mjs')));
const catalogue = read('src/templates/shared/catalogue.ts');
const generic = read('src/pages/invitations/[id].astro');

test('public catalogue explains sample versus the only local draft before selection', () => {
  assert.ok(collection.includes('Explore {templates.length} fictional invitation demos.'));
  assert.ok(collection.includes('Any demo edits are temporary.'));
  assert.ok(collection.includes('Choose Customize Naadu to start a local invitation draft.'));
  assert.ok(collection.indexOf('Any demo edits') < collection.indexOf('class="invite-grid"'));
  assert.match(home, /Sharing a demo sends the original sample, not your edits/);
});

test('all pinned demo descriptors remain linked through the actual collection route', () => {
  const sequence = catalogue.slice(catalogue.indexOf('const sequence = ['), catalogue.indexOf('];', catalogue.indexOf('const sequence = [')));
  const ordered = [...sequence.matchAll(/'([a-z0-9-]+)'/g)].map(m => m[1]);
  assert.equal(ordered.length, 29);
  assert.deepEqual([...ordered].sort(), [...demoIds].sort());
  assert.equal(new Set(ordered).size, ordered.length);
  assert.ok(collection.includes('templates.map(item =>'));
  assert.ok(collection.includes('href={`/invitations/${item.id}/`}'));
  assert.ok(collection.includes('data-category={item.category}'));
  assert.ok(collection.includes('>Open demo</span>'));
  for (const id of demoIds) assert.ok(existsSync(new URL('../src/templates/' + id + '/Invitation.astro', import.meta.url)));
  assert.match(generic, /templates\.filter\(\(\{ id \}\) => !\['mallige-morning', 'woodland-birthday'\]\.includes\(id\)\)/);
  for (const id of ['mallige-morning','woodland-birthday']) {
    assert.match(read('src/pages/invitations/' + id + '/index.astro'), new RegExp(id));
  }
});

test('only the supported Naadu local draft has its existing separate CTA; filters and recovery persist', () => {
  assert.equal(entry.GUEST_DRAFT_TEMPLATE_ID, 'naadu');
  assert.equal(entry.GUEST_DRAFT_ENTRY_URL, '/app/?template=naadu');
  assert.equal(entry.publicStudioEntry(undefined,{customize:true}), '/app/?template=naadu');
  assert.equal((collection.match(/>Customize Naadu<\/a>/g) ?? []).length, 1);
  assert.match(collection, /item\.id === GUEST_DRAFT_TEMPLATE_ID/);
  assert.match(collection, /publicStudioEntry\(Astro\.site, \{ customize: true, target: publicBuild\.target \}\)/);
  assert.match(collection, /data-filters-wrap hidden/);
  assert.match(collection, /data-catalogue-empty/);
  assert.match(collection, /data-catalogue-reset hidden/);
  assert.doesNotMatch(collection, /\b(?:Buy now|Purchase|Publish now)\b|₹/);
});

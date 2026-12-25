import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const atlas = read('docs/phase0/design-wireframes/super-admin.html');
const registry = read('src/templates/shared/catalogue.ts');
const saveRegistry = read('src/lib/save-dates.ts');
const inviteIds = [...registry.match(/const sequence = \[[\s\S]*?\];/)[0].matchAll(/'([^']+)'/g)].map(m => m[1]);
const invites = inviteIds.map(id => ({
  id,
  name: JSON.parse(read('src/templates/' + id + '/demo.json')).name,
  category: JSON.parse(read('src/templates/' + id + '/demo.json')).category,
  source: read('src/templates/' + id + '/Invitation.astro'),
}));
const saveDates = [...saveRegistry.matchAll(/\{ id: '([^']+)', art: '[^']+', name: '([^']+)', category: '([^']+)'/g)]
  .map(m => ({ id: m[1], name: m[2], category: m[3] }));
const conventional = invites.filter(row => /\bdata-edit-panel\b/.test(row.source) && /\bdata-edit\b/.test(row.source));
const bespokeIds = ['deepotsav', 'ivory-editorial', 'midnight-groove'];
const bespoke = invites.filter(row => bespokeIds.includes(row.id));
const absent = invites.filter(row => !conventional.includes(row) && !bespoke.includes(row));
const names = { wedding: 'Wedding', birthday: 'Birthday', housewarming: 'Housewarming', 'baby-shower': 'Baby shower', 'new-year': 'New Year' };
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function sliceSA11(source) {
  const start = source.indexOf('<section id="template-catalog"');
  const end = source.indexOf('<section id="template-review"', start);
  assert.ok(start >= 0 && end > start, 'the existing atlas section remains');
  return source.slice(start, end);
}

function verifyGroup(section, group, expected) {
  const block = section.match(new RegExp('<section class="panel" data-sa11-group="' + group + '"[^>]*>[\\s\\S]*?<\\/section>'))?.[0];
  assert.ok(block, 'missing group: ' + group);
  const rows = [...block.matchAll(/<li data-sa11-id="([^"]+)">([\s\S]*?)<\/li>/g)];
  assert.deepEqual(rows.map(m => m[1]), expected.map(entry => entry.id));
  assert.match(block, /<ul class="sa11-list" aria-label="[^"]+">/);
  assert.match(block, /<h4 id="sa11-[a-z]+-heading">/);
  for (let i = 0; i < rows.length; i++) {
    assert.ok(rows[i][2].includes('<strong>' + escape(expected[i].name) + '</strong>'), 'name mismatch for ' + expected[i].id);
    assert.ok(rows[i][2].includes('<code>' + escape(expected[i].id) + '</code>'), 'ID mismatch');
    assert.ok(rows[i][2].includes('<span>' + escape(names[expected[i].category] || expected[i].category) + '</span>'), 'category mismatch');
  }
}

test('SA-11 frozen inventory has the 29 invitation IDs and separate 7 Save-the-Date IDs', () => {
  const section = sliceSA11(atlas);
  assert.equal(invites.length, 29);
  assert.equal(saveDates.length, 7);
  verifyGroup(section, 'conventional', conventional);
  verifyGroup(section, 'bespoke', bespoke);
  verifyGroup(section, 'absent', absent);
  verifyGroup(section, 'savedate', saveDates);
  const displayed = [...section.matchAll(/data-sa11-id="([^"]+)"/g)].map(m => m[1]);
  assert.equal(displayed.length, 36);
  assert.equal(new Set(displayed).size, 36);
  assert.match(section, /29<\/b>Public invitation demos/);
  assert.match(section, /7<\/b>Separate Save-the-Date samples/);
});

test('SA-11 records source-present temporary editor modes and the Naadu subset without double-counting', () => {
  const section = sliceSA11(atlas);
  assert.equal(conventional.length, 20);
  assert.deepEqual(bespoke.map(row => row.id), ['deepotsav', 'ivory-editorial', 'midnight-groove']);
  assert.equal(absent.length, 6);
  assert.match(bespoke[0].source, /data-deep-editor/);
  assert.match(bespoke[1].source, /data-iv-editor/);
  assert.match(bespoke[2].source, /<Editor\b/);
  assert.match(read('src/templates/midnight-groove/Editor.astro'), /data-edit-panel/);
  assert.match(read('src/pages/index.astro'), /GUEST_DRAFT_TEMPLATE_ID/);
  assert.match(section, /Conventional temporary sample editors · 20/);
  assert.match(section, /Bespoke temporary sample editors · 3/);
  assert.match(section, /No sample editor declared · 6/);
  assert.match(section, /1<\/b>Device-only draft option · Naadu \(within the 29\)/);
  const deviceRows = [...section.matchAll(/<li data-sa11-id="([^"]+)">([\s\S]*?)<\/li>/g)].filter(row => row[2].includes('Additional device-only draft option'));
  assert.deepEqual(deviceRows.map(row => row[1]), ['naadu']);
});

test('SA-11 remains a frozen, non-operational design wireframe with unverified QA and release readiness', () => {
  const section = sliceSA11(atlas);
  assert.match(section, /Frozen public source inventory at <code>7fab850<\/code>/);
  assert.match(section, /design-only, read-only snapshot is not the live Super Admin/);
  assert.match(section, /QA and launch status: not established/);
  assert.match(section, /not a certification or approval list/);
  assert.match(section, /release readiness are unverified in this snapshot/);
  assert.doesNotMatch(section, /28 existing|Open candidate|Review launch manifest|Proposed \/admin\/templates\//);
  assert.doesNotMatch(section, /<(?:form|button|script)\b|class="actions"/);
});

test('SA-11 list presentation uses named groups, responsive scoped styling and no script', () => {
  const section = sliceSA11(atlas);
  assert.equal((section.match(/aria-labelledby="sa11-[a-z]+-heading"/g) || []).length, 4);
  assert.equal((section.match(/<ul class="sa11-list"/g) || []).length, 4);
  assert.match(atlas, /#template-catalog \.sa11-list\{display:grid;grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,14rem\),1fr\)\)/);
  assert.match(atlas, /@media\(max-width:720px\)\{#template-catalog \.sa11-metrics\{grid-template-columns:1fr\}\}/);
  assert.doesNotMatch(section, /<script\b/);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const deepa = read('../src/templates/deepa-muhurtham/Invitation.astro');
const kankotri = read('../src/templates/kankotri/Invitation.astro');
const component = read('../src/components/PublicInvitationSamplePreview.astro');
const client = read('../src/lib/public-invitation-sample-preview.mjs');
const deepaDemo = JSON.parse(read('../src/templates/deepa-muhurtham/demo.json'));
const kankotriDemo = JSON.parse(read('../src/templates/kankotri/demo.json'));

function mountDeepa(source,assert) {
  const importLine = "import PublicInvitationSamplePreview from '../../components/PublicInvitationSamplePreview.astro';";
  const mount = '      <PublicInvitationSamplePreview template={{ id: template.id, name: template.name, title: template.title, date, venue }} />';
  assert.equal(source.split(importLine).length - 1, 1, 'exactly one shared component import');
  assert.equal(source.split('<PublicInvitationSamplePreview ').length - 1, 1, 'exactly one shared card mount');
  assert.ok(source.includes(mount + '\n      <section class="aa-finale">'), 'mount uses existing props before the preserved finale');
  assert.match(source, /const \{ date, events = \[\], schedule, venue = template\.city \} = template;/u);
}

function mountKankotri(source,assert) {
  const importLine = "import PublicInvitationSamplePreview from '../../components/PublicInvitationSamplePreview.astro';";
  const mount = '      <PublicInvitationSamplePreview template={{ id: template.id, name: template.name, title, date, venue: venue ?? city }} />';
  assert.equal(source.split(importLine).length - 1, 1, 'exactly one shared component import');
  assert.equal(source.split('<PublicInvitationSamplePreview ').length - 1, 1, 'exactly one shared card mount');
  assert.ok(source.includes(mount + '\n      <section class="kan-section kan-close"'), 'mount uses existing props before the preserved closing section');
  assert.match(source, /const \{ art, assets, title, date, venue, city,/u);
}

function preserveRootMarkers(deepa,kankotri,component,client,assert) {
  assert.match(deepa, /<div class="aa aa-reference" data-aa data-date=\{date\}>/u);
  assert.match(deepa, /<h1 id="aa-title" tabindex="-1"><span>\{bride\}<\/span> <em>&amp;<\/em> <span>\{groom\}<\/span><\/h1>/u);
  assert.match(kankotri, /<div class="kan" data-invitation data-wedding data-date=\{date\}>/u);
  assert.match(kankotri, /<h1 id="kan-title" data-event-title tabindex="-1"><span>\{first\}<\/span><i>&amp;<\/i><span>\{second\}<\/span><\/h1>/u);
  assert.match(kankotri, /<time datetime=\{date\} data-event-date>\{formatDate\(date\)\}, \{dateTime\} IST<\/time>/u);
  assert.ok(!/\bdata-edit(?:-panel|-status)?\b/u.test(deepa+kankotri), 'leaves do not add generic editor markers');
  assert.match(component, /template: Pick<Template, 'id' \| 'name' \| 'title' \| 'date' \| 'venue'>;/u);
  assert.match(component, /data-public-invitation-sample\b/u);
  assert.match(component, /data-pis-form\b/u);
  assert.ok(!/\bdata-(?:edit(?:-panel|-status)?|event-(?:title|date|venue)|preview-(?:title|date|venue)|calendar|directions|share|wish-form)\b/u.test(component), 'shared component adds no generic hooks');
  assert.match(client, /const form = root\.querySelector\('\[data-pis-form\]'\);/u);
}

function fixtureDefaults(deepa,kankotri,assert) {
  assert.equal(deepa.id, 'deepa-muhurtham');
  assert.equal(kankotri.id, 'kankotri');
  for (const fixture of [deepa,kankotri]) {
    assert.ok(fixture.title.trim().length > 0 && fixture.title.trim().length <= 160);
    assert.ok((fixture.venue ?? fixture.city).trim().length <= 160);
    assert.ok(Number.isFinite(Date.parse(fixture.date)));
  }
}

test('Deepa embeds one shared card using existing props before finale', () => mountDeepa(deepa, assert));
test('Kankotri embeds one shared card using existing props before closing', () => mountKankotri(kankotri, assert));
test('existing root/title markers and standalone component selector scopes remain distinct', () => preserveRootMarkers(deepa, kankotri, component, client, assert));
test('the existing fictional template defaults meet public card input bounds', () => fixtureDefaults(deepaDemo, kankotriDemo, assert));

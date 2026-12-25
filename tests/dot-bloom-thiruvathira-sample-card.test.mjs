import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { publicSampleDefaults, validatePublicSample } from '../src/lib/public-invitation-sample-preview.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const bloom = read('src/templates/bengaluru-in-bloom/Invitation.astro');
const thv = read('src/templates/thiruvathira/Invitation.astro');
const bloomDemo = JSON.parse(read('src/templates/bengaluru-in-bloom/demo.json'));
const thvDemo = JSON.parse(read('src/templates/thiruvathira/demo.json'));

function assertSingleCard(source, render) {
  const importLine = "import PublicInvitationSamplePreview from '../../components/PublicInvitationSamplePreview.astro';";
  assert.equal(source.split(importLine).length, 2, 'one shared component import');
  assert.equal(source.split(render).length, 2, 'one shared component render');
  assert.equal((source.match(/<PublicInvitationSamplePreview\b/g) ?? []).length, 1);
}

test('Bloom embeds one isolated sample card directly after its original finale', () => {
  const render = '<PublicInvitationSamplePreview template={{ id: template.id, name: template.name, title: template.title, date: ceremony.startsAt, venue: ceremony.venue }} />';
  assertSingleCard(bloom, render);
  assert.ok(bloom.includes('</section>\n    ' + render + '\n    {pictures.length > 0 && ('));
  assert.match(bloom, /<h2 id="bloom-finale-title">With love<\/h2>/);
});

test('Thiruvathira embeds one isolated sample card before its original footer', () => {
  const render = '<PublicInvitationSamplePreview template={{ id: template.id, name: template.name, title: template.title, date: template.date, venue: template.venue ?? template.city }} />';
  assertSingleCard(thv, render);
  assert.ok(thv.includes('</section>\n    ' + render + '\n    <footer class="thv-footer">'));
  assert.match(thv, /<h1 id="thv-title" tabindex="-1"><span>\{first\}<\/span><em>&amp;<\/em><span>\{second\}<\/span><\/h1>/);
});

test('Bloom sample defaults use the canonical wedding ceremony rather than another function', () => {
  const ceremony = bloomDemo.events.find((event) => event.id === bloomDemo.ceremonyId);
  assert.ok(ceremony && bloomDemo.events.length > 1);
  assert.equal(bloomDemo.partners.join(' & '), 'Ira & Karthik');
  assert.equal(ceremony.id, 'wedding');
  assert.equal(ceremony.startsAt, '2027-02-21T09:15:00+05:30');
  assert.equal(ceremony.venue, 'The Copper Fern, Bengaluru');
  assert.match(bloom, /data-date=\{ceremony\.startsAt\}/);
  assert.match(bloom, /<p class="bloom-venue">\{ceremony\.venue\}<\/p>/);
});

test('Thiruvathira sample defaults match the existing invitation data and visible details', () => {
  assert.equal(thvDemo.title, 'Vivek Chandran & Anjali Kurup');
  assert.equal(thvDemo.date, '2027-01-17T10:30:00+05:30');
  assert.equal(thvDemo.venue, 'The Kasavu Courtyard, Thrissur');
  assert.match(thv, /data-thv data-date=\{template\.date\}/);
  assert.match(thv, /<time datetime=\{template\.date\}>\{dateLabel\} · \{timeLabel\}<\/time>/);
  assert.match(thv, /<span>\{template\.venue\}<\/span>/);
});

test('both canonical defaults produce a valid initial preview using the exact shared helper', () => {
  const ceremony = bloomDemo.events.find(event => event.id === bloomDemo.ceremonyId);
  const bloomDefaults = publicSampleDefaults({
    title: bloomDemo.partners.join(' & '), date: ceremony.startsAt, venue: ceremony.venue,
  });
  const thvDefaults = publicSampleDefaults({
    title: thvDemo.title, date: thvDemo.date, venue: thvDemo.venue ?? thvDemo.city,
  });
  assert.deepEqual(bloomDefaults, {
    title: 'Ira & Karthik', date: '2027-02-21T09:15', venue: 'The Copper Fern, Bengaluru',
  });
  assert.deepEqual(thvDefaults, {
    title: 'Vivek Chandran & Anjali Kurup', date: '2027-01-17T10:30', venue: 'The Kasavu Courtyard, Thrissur',
  });
  for (const fields of [bloomDefaults, thvDefaults]) assert.equal(validatePublicSample(fields).ok, true);
});

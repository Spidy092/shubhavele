import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { publicSampleDefaults, validatePublicSample } from '../src/lib/public-invitation-sample-preview.mjs';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const leaf = read('src/templates/cinematic-night/Invitation.astro');
const component = read('src/components/PublicInvitationSamplePreview.astro');
const fixture = JSON.parse(read('src/templates/cinematic-night/demo.json'));
const importLine = "import PublicInvitationSamplePreview from '../../components/PublicInvitationSamplePreview.astro';\n";
const mountLine = '    <PublicInvitationSamplePreview {template} />\n';

test('Cinematic canonical fictional details seed the existing sample card contract', () => {
  const defaults = publicSampleDefaults(fixture);
  assert.deepEqual(defaults, { title:'Shaurya Bedi & Tanvi Iyer', date:'2027-04-18T18:00', venue:'The Premiere Lawns, Bengaluru' });
  const initial = validatePublicSample(defaults);
  assert.equal(initial.ok,true);
  assert.deepEqual(initial.value, { title:defaults.title, localDateTime:defaults.date, timestamp:'2027-04-18T18:00:00+05:30', venue:defaults.venue });
  assert.match(component,/template: Pick<Template, 'id' \| 'name' \| 'title' \| 'date' \| 'venue'>/);
  const before=JSON.stringify(defaults);
  const edited=validatePublicSample({...defaults,title:'Fictional test celebration',date:'2028-02-29T09:00',venue:''});
  assert.equal(edited.ok,true);
  assert.deepEqual(edited.value,{title:'Fictional test celebration',localDateTime:'2028-02-29T09:00',timestamp:'2028-02-29T09:00:00+05:30',venue:''});
  assert.equal(JSON.stringify(defaults),before);
});

test('the independent card mounts once as a main-section sibling before the filmstrip', () => {
  assert.equal(leaf.split(importLine).length,2);
  assert.equal(leaf.split(mountLine).length,2);
  const main=leaf.indexOf('<main id="main" tabindex="-1">');
  const intro=leaf.indexOf('<section class="cn-intro">');
  const mount=leaf.indexOf(mountLine);
  const film=leaf.indexOf('<section class="cn-film-section">');
  assert.ok(main>=0 && main<intro && intro<mount && mount<film && film<leaf.indexOf('</main>'));
  assert.match(leaf,/<section class="cn-intro">[^\n]+<\/section>\n    <PublicInvitationSamplePreview \{template\} \/>\n    <section class="cn-film-section">/);
  assert.match(component,/data-public-invitation-sample hidden/);
  assert.match(component,/Only the card below changes\./);
  assert.match(component,/Nothing is saved, sent or published\./);
  assert.match(component,/data-pis-form/);
  assert.doesNotMatch(component,/\bdata-edit(?:-panel)?\b/);
});

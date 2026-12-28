import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, readFileSync } from 'node:fs';

const read = path => {
  const url = new URL('../' + path, import.meta.url);
  return existsSync(url) ? readFileSync(url, 'utf8') : '';
};
const helperSource = read('src/lib/public-invitation-sample-preview.mjs');
const helper = helperSource ? await import('data:text/javascript,' + encodeURIComponent(helperSource)) : {};
const details = read('src/templates/shared/details.ts');
const dateExpression = /export const formatDate = \(date: string\) =>\n  ([^;]+);/.exec(details);
const timeBody = /export function formatTime\(time: string\) \{([\s\S]+?)\n\}/.exec(details);
const formatDate = new Function('date', 'return ' + dateExpression[1]);
const formatTime = new Function('time', timeBody[1]);
const fixture = id => JSON.parse(read('src/templates/' + id + '/demo.json'));
const ids = ['panna','deepa-muhurtham','bengaluru-in-bloom','cinematic-night','kankotri','thiruvathira'];
const expected = [
  ['Rudra Pratap Singh & Vaidehi Chauhan', '2027-03-14T19:00', 'The Emerald Court, Panna'],
  ['Nandini & Aditya', '2027-03-14T07:45', 'Mysuru, Karnataka'],
  ['Ira & Karthik', '2027-02-21T09:15', 'The Copper Fern, Bengaluru'],
  ['Shaurya Bedi & Tanvi Iyer', '2027-04-18T18:00', 'The Premiere Lawns, Bengaluru'],
  ['Parth Trivedi & Hetvi Shah', '2027-02-21T09:00', 'The Heritage Pol Courtyard, Ahmedabad'],
  ['Vivek Chandran & Anjali Kurup', '2027-01-17T10:30', 'The Kasavu Courtyard, Thrissur'],
];

test('six exact descriptor tuples seed reusable fields; Bengaluru uses its declared ceremony', () => {
  assert.equal(typeof helper.publicSampleDefaults, 'function');
  const parser = read('src/templates/bengaluru-in-bloom/parse.ts');
  assert.match(parser, /events\.find\(event => event\.id === data\.ceremonyId\)/);
  assert.match(parser, /title: data\.partners\.join\(' & '\),\s*date: ceremony\.startsAt,\s*venue: ceremony\.venue/);
  for (const [index, id] of ids.entries()) {
    const source = fixture(id);
    // Mirror the three catalogue fields from the specialized public parser,
    // not the first event in the fixture (which is the preceding dinner).
    const ceremony = source.ceremonyId ? source.events?.find(event => event.id === source.ceremonyId) : undefined;
    const template = ceremony ? { title: source.partners.join(' & '), date: ceremony.startsAt, venue: ceremony.venue } : source;
    const defaults = helper.publicSampleDefaults(template);
    assert.deepEqual([defaults.title, defaults.date, defaults.venue], expected[index]);
    assert.equal(helper.validatePublicSample(defaults).ok, true);
  }
});

test('India wall time and strict local date validation reject rollovers and malformed fields', () => {
  assert.equal(typeof helper.validatePublicSample, 'function');
  assert.equal(helper.indiaWallTime('2027-02-20T20:00:00Z'), '2027-02-21T01:30');
  assert.equal(helper.indiaWallTime('invalid'), '');
  const valid = helper.validatePublicSample({title:'  Fictional couple  ', date:'2028-02-29T06:35', venue:'  Sample Hall  '});
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.value, {title:'Fictional couple', localDateTime:'2028-02-29T06:35', timestamp:'2028-02-29T06:35:00+05:30', venue:'Sample Hall'});
  assert.equal(helper.formatPublicSampleDate(valid.value, formatDate, formatTime), 'Tuesday, 29 February 2028 · 6:35 am IST');
  for (const date of ['','2027-02-29T09:00','2028-04-31T09:00','2028-12-01T24:00','2028-12-01T09:60','2028-12-01T09:00:00','0000-01-01T00:00','2028-12-01']) {
    const invalid = helper.validatePublicSample({title:'Sample',date,venue:''});
    assert.equal(invalid.ok, false);
    assert.ok(invalid.errors.date);
  }
  assert.equal(helper.validatePublicSample({title:'A'.repeat(160),date:'2028-02-29T00:00',venue:'V'.repeat(160)}).ok,true);
  assert.equal(helper.validatePublicSample({title:' ',date:'2028-02-29T00:00',venue:'V'.repeat(161)}).ok,false);
  assert.ok(helper.validatePublicSample({title:'A'.repeat(161),date:'2028-02-29T00:00',venue:''}).errors.title);
  assert.equal(helper.validatePublicSample({title:'Sample',date:'2028-02-29T00:00',venue:'  '}).value.venue,'');
});

function makeNode(value = '') {
  const attrs = new Map();
  const listeners = new Map();
  return {
    value, textContent: '', hidden: true, dateTime: '', focused: false, attrs, listeners,
    addEventListener(type, fn) { const list = listeners.get(type) || []; list.push(fn); listeners.set(type, list); },
    dispatch(type) { const event = { prevented: false, preventDefault() { this.prevented = true; } }; for (const fn of listeners.get(type) || []) fn(event); return event; },
    setAttribute(key, value) { attrs.set(key, value); },
    removeAttribute(key) { attrs.delete(key); },
    focus() { this.focused = true; },
  };
}
function makeRoot(defaults, omit = '') {
  const nodes = new Map();
  for (const key of ['form','reset','status','preview-title','preview-date','preview-venue']) nodes.set('[data-pis-' + key + ']', makeNode());
  for (const key of ['title','date','venue']) {
    nodes.set('[data-pis-input="' + key + '"]', makeNode(defaults[key]));
    nodes.set('[data-pis-error="' + key + '"]', makeNode());
  }
  if (omit) nodes.delete(omit);
  const root = { hidden:true, querySelector(selector) {
    // An attempt to query an original invitation marker fails this fixture.
    assert.match(selector, /^\[data-pis-/);
    return nodes.get(selector) || null;
  }};
  return {root, node: selector => nodes.get('[data-pis-' + selector + ']')};
}

test('scoped UI validates atomically, updates text and datetime, then resets only the card', () => {
  assert.equal(typeof helper.wirePublicInvitationSamplePreview, 'function');
  const defaults = helper.publicSampleDefaults(fixture('panna'));
  const {root, node} = makeRoot(defaults);
  assert.equal(helper.wirePublicInvitationSamplePreview(root,formatDate,formatTime),true);
  assert.equal(root.hidden,false);
  assert.equal(node('preview-title').textContent,expected[0][0]);
  assert.equal(node('preview-date').dateTime,'2027-03-14T19:00:00+05:30');
  assert.equal(node('preview-date').textContent,'Sunday, 14 March 2027 · 7:00 pm IST');
  assert.equal(node('preview-venue').textContent,expected[0][2]);

  node('input="title"').value = '<b>Fictional & guest</b>';
  node('input="date"').value = '2028-02-29T06:35';
  node('input="venue"').value = 'Private sample hall';
  assert.equal(node('form').dispatch('submit').prevented,true);
  assert.equal(node('preview-title').textContent,'<b>Fictional & guest</b>');
  assert.equal(node('preview-date').dateTime,'2028-02-29T06:35:00+05:30');
  assert.equal(node('preview-venue').textContent,'Private sample hall');
  assert.match(node('status').textContent,/not saved/);

  node('input="title"').value = ' ';
  node('input="date"').value = '2027-02-29T06:35';
  node('input="venue"').value = 'Different venue';
  node('form').dispatch('submit');
  assert.equal(node('preview-title').textContent,'<b>Fictional & guest</b>');
  assert.equal(node('preview-date').dateTime,'2028-02-29T06:35:00+05:30');
  assert.equal(node('preview-venue').textContent,'Private sample hall');
  assert.equal(node('input="title"').attrs.get('aria-invalid'),'true');
  assert.equal(node('input="title"').focused,true);
  assert.equal(node('error="date"').hidden,false);
  assert.match(node('status').textContent,/preview has not changed/);

  node('input="title"').value = 'Second sample';
  node('input="date"').value = '2028-02-29T07:00';
  node('input="venue"').value = '  ';
  node('form').dispatch('submit');
  assert.equal(node('preview-venue').textContent,'Venue to be announced');
  assert.equal(node('input="title"').attrs.has('aria-invalid'),false);
  assert.equal(node('error="date"').hidden,true);

  node('reset').dispatch('click');
  assert.equal(node('input="title"').value,defaults.title);
  assert.equal(node('input="date"').value,defaults.date);
  assert.equal(node('input="venue"').value,defaults.venue);
  assert.equal(node('preview-title').textContent,defaults.title);
  assert.equal(node('preview-date').dateTime,'2027-03-14T19:00:00+05:30');
  assert.equal(node('preview-venue').textContent,defaults.venue);
  assert.match(node('status').textContent,/restored · not saved/);
});

test('an incomplete component remains hidden and duplicate initialization does not bind twice', () => {
  assert.equal(typeof helper.wirePublicInvitationSamplePreview, 'function');
  const defaults = helper.publicSampleDefaults(fixture('panna'));
  const incomplete = makeRoot(defaults,'[data-pis-preview-date]');
  assert.equal(helper.wirePublicInvitationSamplePreview(incomplete.root,formatDate,formatTime),false);
  assert.equal(incomplete.root.hidden,true);
  assert.equal(incomplete.node('form').listeners.size,0);
  const complete = makeRoot(defaults);
  assert.equal(helper.wirePublicInvitationSamplePreview(complete.root,formatDate,formatTime),true);
  assert.equal(helper.wirePublicInvitationSamplePreview(complete.root,formatDate,formatTime),true);
  assert.equal(complete.node('form').listeners.get('submit').length,1);
  assert.equal(complete.node('reset').listeners.get('click').length,1);
});

test('pilot uses one scoped standalone component, honest preview-only copy and responsive input styling', () => {
  const comp = read('src/components/PublicInvitationSamplePreview.astro');
  const css = read('src/styles/public-invitation-sample-preview.css');
  const panna = read('src/templates/panna/Invitation.astro');
  assert.match(comp,/data-public-invitation-sample hidden/);
  assert.match(comp,/Only the card below changes/);
  assert.match(comp,/Nothing is saved, sent or published/);
  assert.match(comp,/data-pis-form autocomplete="off" novalidate/);
  assert.match(comp,/type="datetime-local" step="60"/);
  assert.match(comp,/formatPublicSampleDate\(preview, formatDate, formatTime\)/);
  assert.match(comp,/wirePublicInvitationSamplePreview\(root, formatDate, formatTime, projectPublicSampleReadiness\)/);
  assert.equal((panna.match(/<PublicInvitationSamplePreview \{template\} \/>/g)||[]).length,1);
  assert.match(panna,/data-panna-wish/);
  assert.match(panna,/data-panna-share/);
  assert.match(panna,/data-panna-audio/);
  assert.match(panna,/href=\{\x60\/invitations\/\$\{template.id\}\.ics\x60\}/);
  assert.doesNotMatch(comp,/data-(?:edit|wedding|event-|preview-|calendar|directions|share|aa-)/);
  assert.doesNotMatch(helperSource,/\b(?:fetch\s*\(|localStorage|sessionStorage|navigator\.|location\.|innerHTML|createObjectURL)/);
  assert.match(css,/\[data-public-invitation-sample\]\[hidden\]/);
  assert.match(css,/min-height: 44px/);
  assert.match(css,/:focus-visible/);
  assert.match(css,/@media \(max-width: 42rem\)/);
  assert.match(css,/grid-template-columns: minmax\(0, 1fr\)/);
});

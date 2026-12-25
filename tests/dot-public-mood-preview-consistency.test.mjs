import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const home = read('src/pages/index.astro');
const ids = ['emerald-arch', 'mysuru-royal', 'mallige-morning'];
const templates = ids.map(id => JSON.parse(read('src/templates/' + id + '/demo.json')));
const expected = [
  { title: 'Aarav Nair & Diya Shetty', meta: 'Sat 13 Feb 2027 · The Palm Courtyard, Bengaluru' },
  { title: 'Ira & Dhruv', meta: 'Sun 21 Feb 2027 · Lalitha Mahal Palace, Mysuru' },
  { title: 'Kavya & Rohan', meta: 'Sun 7 Mar 2027 · Lalbagh Botanical Garden, Bengaluru' },
];
const section = home.slice(home.indexOf('<section class="moods"'), home.indexOf('<section class="process'));

test('wedding mood copy accurately describes independent fictional demos, not draft transfer', () => {
  assert.ok(section.includes('Three weddings, three moods.'));
  assert.ok(section.includes('each with its own sample couple, date and venue'));
  assert.doesNotMatch(section, /no re-entering details|one couple’s dates/);
  assert.match(home, /Explore \{templates.length\} fictional invitation demos\./);
  assert.match(home, /Choose Customize Naadu to start a local invitation draft\./);
});

test('each mood gets names, local date and venue from its own public demo descriptor', () => {
  const helper = /function moodDetails\(id: string\) \{([\s\S]+?)\n\}/.exec(home);
  assert.ok(helper, 'Expected catalogue-backed mood details function');
  const details = new Function('templates', 'id', helper[1]);
  const actual = ids.map(id => details(templates, id));
  assert.deepEqual(actual, expected);
  for (const [id, key] of [[ids[0], 'emeraldMood'], [ids[1], 'mysuruMood'], [ids[2], 'malligeMood']]) {
    assert.ok(home.includes("const " + key + " = moodDetails('" + id + "');"));
    assert.ok(section.includes('data-mood="' + id + '" data-mood-title={' + key + '.title} data-mood-meta={' + key + '.meta}'));
  }
  assert.ok(section.includes('<h3 data-mood-preview-title>{emeraldMood.title}</h3>'));
  assert.ok(section.includes('data-mood-preview-meta>{emeraldMood.meta}</p>'));
});

test('the existing mood switch updates visible details, destination and art together in all three selections', () => {
  const configSource = /const moods: Record<string, MoodConfig> = (\{[\s\S]+?\n  \});/.exec(home);
  const switchSource = /function applyMood\(key: string(?:, title: string, meta: string)?\) \{([\s\S]+?)\n  \}/.exec(home);
  assert.ok(configSource && switchSource, 'Expected actual mood configuration and switch');
  const moods = new Function('return ' + configSource[1])();
  const pressed = {};
  const buttons = ids.map(id => ({ dataset: { mood: id }, setAttribute(name, value) {
    if (name === 'aria-pressed') pressed[id] = value;
  }}));
  const preview = { dataset: { activeMood: ids[0] }, href: moods[ids[0]].href };
  const controls = { querySelectorAll: () => buttons };
  const art = {};
  const title = { textContent: /<h3>([^<]+)<\/h3>/.exec(section)?.[1].replace('&amp;', '&') ?? expected[0].title };
  const meta = { textContent: /<p class="mood-meta">([^<]+)<\/p>/.exec(section)?.[1] ?? expected[0].meta };
  const badge = {};
  const desc = {};
  const cta = {};
  const status = {};
  const update = new Function('moods', 'moodControls', 'moodPreview', 'moodArt', 'moodBadge', 'moodTitle', 'moodMeta', 'moodDesc', 'moodCta', 'moodStatus', 'transitionMoodPreview',
    'return function (key, title, meta) {' + switchSource[1].replace('<HTMLButtonElement>', '') + '}');
  const switchMood = update(moods, controls, preview, art, badge, title, meta, desc, cta, status, (_preview, image, src, alt) => {
    image.src = src;
    image.alt = alt;
  });
  for (const index of [1, 2, 0]) {
    const id = ids[index];
    switchMood(id, expected[index].title, expected[index].meta);
    assert.equal(preview.dataset.activeMood, id);
    assert.equal(preview.href, '/invitations/' + id + '/');
    assert.equal(title.textContent, expected[index].title);
    assert.equal(meta.textContent, expected[index].meta);
    assert.equal(badge.textContent, moods[id].label);
    assert.equal(cta.textContent, 'Open ' + templates[index].name + ' demo');
    assert.equal(art.src, templates[index].art.src);
    assert.equal(art.alt, moods[id].alt);
    assert.equal(desc.textContent, moods[id].desc);
    assert.equal(status.textContent, 'Showing ' + moods[id].label);
    assert.deepEqual(pressed, Object.fromEntries(ids.map(value => [value, String(value === id)])));
  }
  assert.doesNotMatch(moods['mysuru-royal'].desc + moods['mallige-morning'].desc, /Same names|Same Aarav/);
  assert.ok(home.includes('applyMood(target.dataset.mood, target.dataset.moodTitle, target.dataset.moodMeta)'));
});

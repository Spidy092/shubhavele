import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

const markup = read('src/templates/kalyanam/Invitation.astro');
const css = read('src/templates/kalyanam/styles.css');
const handler = /const applyCoverState = \(opened: boolean, initial = false\) => \{([\s\S]+?)\n    \};/.exec(markup);

function harness({ reduced = false, keyboard = false, skipped = false, original = 'cover' } = {}) {
  assert.ok(handler, 'Existing local cover state handler');
  const classList = items => {
    const values = new Set(items);
    return { add: (...names) => names.forEach(name => values.add(name)),
      remove: (...names) => names.forEach(name => values.delete(name)),
      contains: name => values.has(name) };
  };
  const body = { classList: classList(['ky-locked']) };
  const doc = { body, activeElement: null };
  const attempts = [];
  const focusable = (name, canFocus = () => true) => ({
    focus({ preventScroll } = {}) {
      attempts.push({ name, preventScroll });
      if (canFocus()) doc.activeElement = this;
    },
  });
  const coverOpenBtn = focusable('cover');
  const coverChild = focusable('cover-child');
  const other = focusable('other');
  const scene = { classList: classList(skipped ? ['opened', 'skipped'] : ['opened']) };
  const heroOpenBtn = focusable('hero-open', () => !scene.classList.contains('opened'));
  const invitationTitle = focusable('title', () => /<h1\b[^>]*id="invite-title"[^>]*tabindex="-1"/.test(markup));
  const mainEl = { contains: element => element === other || element === invitationTitle || element === heroOpenBtn };
  const cover = {
    classList: classList([]),
    contains: element => element === coverOpenBtn || element === coverChild,
    get hidden() { return this.isHidden ?? false; },
    set hidden(value) {
      this.isHidden = value;
      if (value && this.contains(doc.activeElement)) doc.activeElement = body;
    },
  };
  const timers = new Map();
  let nextTimer = 0;
  const win = { setTimeout(fn, delay) { const id = ++nextTimer; timers.set(id, { fn, delay }); return id; },
    clearTimeout(id) { timers.delete(id); } };
  doc.activeElement = ({ cover: coverOpenBtn, 'cover-child': coverChild, other, body })[original];
  const create = new Function('window', 'document', 'cover', 'mainEl', 'scene', 'coverOpenBtn', 'heroOpenBtn', 'invitationTitle', 'musicFab', 'reducedMotion', 'startKeyboard',
    'let hideCoverTimer; let keyboardOpen = startKeyboard; return function applyCoverState(opened, initial = false) {' + handler[1] + '};');
  const apply = create(win, doc, cover, mainEl, scene, coverOpenBtn, heroOpenBtn, invitationTitle, null, { matches: reduced }, keyboard);
  const runTimer = () => { const [id, timer] = [...timers][0] ?? []; assert.ok(timer); timers.delete(id); timer.fn(); return timer.delay; };
  return { doc, body, cover, coverOpenBtn, invitationTitle, other, attempts, timers, apply, runTimer };
}

test('opened CSS hides the old button, so the visible invitation heading is programmatically focusable', () => {
  assert.match(css, /\.ky-hero:has\(\[data-scene\]\.opened\) \[data-open\] \{ display: none; \}/);
  assert.match(css, /\.ky :focus-visible\s*\{/);
  assert.match(markup, /<h1\b[^>]*id="invite-title"[^>]*tabindex="-1"/);
  assert.match(markup, /const invitationTitle = root\.querySelector<HTMLElement>\('#invite-title'\)/);
});

test('reduced, keyboard and skipped opening restore cover-owned focus to the visible heading', () => {
  for (const mode of [{ reduced: true }, { keyboard: true }, { skipped: true }, { reduced: true, original: 'cover-child' }]) {
    const h = harness(mode);
    h.apply(true);
    assert.equal(h.cover.hidden, true);
    assert.equal(h.body.classList.contains('ky-locked'), false);
    assert.equal(h.timers.size, 0);
    assert.equal(h.doc.activeElement, h.invitationTitle);
    assert.deepEqual(h.attempts, [{ name: 'title', preventScroll: true }]);
  }
});

test('animated opening retains timing and restores focus when the retiring cover lost focus to body', () => {
  const h = harness();
  h.apply(true);
  assert.equal(h.cover.hidden, false);
  assert.equal(h.timers.size, 1);
  // Model the old cover becoming visually hidden during the transition.
  h.doc.activeElement = h.body;
  assert.equal(h.runTimer(), 1080);
  assert.equal(h.cover.hidden, true);
  assert.equal(h.doc.activeElement, h.invitationTitle);
  assert.deepEqual(h.attempts, [{name: 'title', preventScroll: true}]);
});

test('animated opening does not steal focus if the guest moved to another control', () => {
  const h = harness();
  h.apply(true);
  h.doc.activeElement = h.other;
  assert.equal(h.runTimer(), 1080);
  assert.equal(h.doc.activeElement, h.other);
  assert.deepEqual(h.attempts, []);
});

test('initial state and originally unrelated focus are not redirected; replay still focuses the cover', () => {
  const initial = harness({ reduced: true });
  initial.apply(true, true);
  assert.deepEqual(initial.attempts, []);
  const unrelated = harness({ original: 'other' });
  unrelated.apply(true);
  assert.equal(unrelated.runTimer(), 1080);
  assert.equal(unrelated.doc.activeElement, unrelated.other);
  assert.deepEqual(unrelated.attempts, []);
  unrelated.apply(false);
  assert.equal(unrelated.cover.hidden, false);
  assert.equal(unrelated.body.classList.contains('ky-locked'), true);
  assert.equal(unrelated.doc.activeElement, unrelated.coverOpenBtn);
  assert.deepEqual(unrelated.attempts, [{name: 'cover', preventScroll: true}]);
});

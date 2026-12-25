import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const invitation = read('src/templates/peacock-hall-3d/Invitation.astro');
const css = read('src/templates/peacock-hall-3d/styles.css');
const stage = /<div class="ph-card-stage"[^>]*>/.exec(invitation)?.[0];
const hero = invitation.slice(invitation.indexOf('<section class="ph-section ph-hero"'), invitation.indexOf('<section class="ph-section round-save"'));

test('static card keeps artwork and native scroll without advertising a nonfunctional button', () => {
  assert.ok(stage);
  assert.doesNotMatch(stage, /tabindex=|role="button"|aria-label=|data-ph-card-ready/);
  assert.match(stage, /data-ph-card-stage/);
  const base = /\.ph-card-stage\s*\{([^}]+)\}/.exec(css)?.[1];
  assert.ok(base);
  assert.doesNotMatch(base, /touch-action:\s*none|cursor:\s*grab|user-select:\s*none/);
  assert.match(css, /\.ph-card-stage\[data-ph-card-ready\]\s*\{[^}]*touch-action:\s*none/);
  assert.match(css, /\.ph-card-stage,\s*\.ph-card-stage\[data-ph-card-ready\]\s*\{[^}]*touch-action:\s*auto/);
  assert.match(hero, /src=\{art.src\}/);
  assert.match(invitation, /<details><summary>Reveal the date<\/summary><p><time datetime=\{date\} data-event-date>/);
});

function card() {
  const attributes = new Map();
  return {
    attributes,
    setAttribute(name,value) { attributes.set(name,value); },
    removeAttribute(name) { attributes.delete(name); },
    hasAttribute(name) { return attributes.has(name); },
  };
}

test('actual card-input sync activates after listeners and switches semantics on normal/reduced preference changes', () => {
  const source = /const syncCardInput = \(\) => \{([\s\S]+?)\n      \};/.exec(invitation);
  assert.ok(source, 'Card activation must exist');
  assert.ok(invitation.indexOf("const syncCardInput") > invitation.indexOf("spinBtn?.addEventListener('click'"));
  assert.ok(invitation.indexOf("syncCardInput();") > invitation.indexOf("const syncCardInput"));
  assert.match(invitation, /reducedMotion\.addEventListener\('change', syncCardInput\)/);

  const node = card();
  const reduced = {matches:false};
  const sync = new Function('cardStage','reducedMotion','spinBtn',source[1]);
  const spin = {click() {}};
  sync(node,reduced,spin);
  assert.deepEqual(Object.fromEntries(node.attributes), {
    'data-ph-card-ready':'', tabindex:'0', role:'button', 'aria-label':'Turn the peacock invitation card',
  });
  reduced.matches = true;
  sync(node,reduced,spin);
  assert.equal(node.attributes.size,0);
  reduced.matches = false;
  sync(node,reduced,spin);
  assert.equal(node.attributes.get('tabindex'),'0');
  assert.equal(node.attributes.get('role'),'button');
  sync(node,reduced,null);
  assert.equal(node.attributes.size,0);
});

test('actual key handler does not cancel native keys unless normal-motion interaction is ready', () => {
  const source = /cardStage\.addEventListener\('keydown', \(event: KeyboardEvent\) => \{([\s\S]+?)\n      \}\);/.exec(invitation);
  assert.ok(source);
  const keydown = new Function('cardStage','reducedMotion','spinBtn','event',source[1]);
  const node = card();
  const reduced = {matches:false};
  let clicks = 0;
  const spin = {click() { clicks++; }};
  const press = (key, control = spin) => {
    const event = {key,cancelled:false,preventDefault() { this.cancelled = true; }};
    keydown(node,reduced,control,event);
    return event.cancelled;
  };
  assert.equal(press('Enter'),false);
  assert.equal(clicks,0);
  node.setAttribute('data-ph-card-ready','');
  assert.equal(press('Enter'),true);
  assert.equal(press(' '),true);
  assert.equal(press('ArrowDown'),false);
  assert.equal(clicks,2);
  reduced.matches = true;
  assert.equal(press(' '),false);
  assert.equal(clicks,2);
  reduced.matches = false;
  assert.equal(press('Enter',null),false);
  assert.equal(clicks,2);
});

test('native event details shortcut exists outside retired cover and remains suppressed while cover is visible', () => {
  const shortcut = /<a href="#details-title" class="ph-text-action" data-ph-direct-details>Go to event details<\/a>/;
  assert.match(hero,shortcut);
  assert.equal((invitation.match(/data-ph-direct-details/g) || []).length,1);
  assert.match(invitation, /<h2 id="details-title"[^>]*tabindex="-1"/);
  assert.match(invitation, /<div class="ph-cover" data-ph-cover[^>]*hidden>/);
  assert.match(invitation, /<a href="#details" class="ph-cover-skip" data-cover-skip>Skip opening<\/a>/);
  assert.match(css, /html:not\(\.js\) \.ph-cover\s*\{\s*display:\s*none !important;/);
  assert.match(css, /body\.ph-locked \.ph-hero \[data-ph-direct-details\],\s*html\.js \.ph:has\(\[data-ph-cover\]:not\(\[hidden\]\)\) \.ph-hero \[data-ph-direct-details\]\s*\{\s*display:\s*none;/);
  // Cover animation can outlast the body lock; the hidden-state selector is
  // intentionally tested separately from body.ph-locked.
  assert.match(invitation, /document\.body\.classList\.remove\('ph-locked'\)/);
  assert.match(invitation, /hideCoverTimer = window\.setTimeout\([\s\S]*?cover\.hidden = true;\s*\}, 260\)/);
});

test('scrolling the turned card uses start alignment when its vertically centered content overflows', () => {
  const back = /\.ph-scene-back\s*\{([^}]+)\}/.exec(css)?.[1];
  assert.ok(back);
  assert.match(back, /position:\s*absolute;\s*inset:\s*0;\s*padding:\s*26px 22px;/);
  assert.match(back, /display:\s*flex;\s*flex-direction:\s*column;/);
  assert.match(back, /justify-content:\s*flex-start;\s*justify-content:\s*safe center;/);
  assert.match(back, /overflow-y:\s*auto;/);
  assert.equal((back.match(/justify-content:/g) || []).length, 2);
});

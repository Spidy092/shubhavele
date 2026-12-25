import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const markup = readFileSync(new URL('../src/templates/cinematic-night/Invitation.astro', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/templates/cinematic-night/styles.css', import.meta.url), 'utf8');

const section = markup.match(/<section class="cn-film-section">[\s\S]*?<\/section>/)?.[0] ?? '';
const viewport = css.match(/\.cn-film-window\s*\{([^}]*)\}/)?.[1] ?? '';
const strip = css.match(/\.cn-film\s*\{([^}]*)\}/)?.[1] ?? '';
const script = markup.match(/<script>([\s\S]*?)<\/script>/)?.[1] ?? '';

test('filmstrip has visible instructions and an explicitly named focusable viewport', () => {
  assert.match(section, /id="cn-film-help"[^>]*>[^<]*Left or Right arrow key/);
  assert.match(section, /class="cn-film-window"[^>]*tabindex="0"[^>]*aria-label="Story filmstrip"[^>]*aria-describedby="cn-film-help"/);
  assert.doesNotMatch(section, /drag to scrub|Drag the film/);
});

test('filmstrip uses native horizontal overflow without requiring a script', () => {
  assert.match(viewport, /(?:^|;)overflow-x:auto(?:;|$)/);
  assert.match(viewport, /(?:^|;)overflow-y:hidden(?:;|$)/);
  assert.doesNotMatch(viewport, /(?:^|;)overflow:hidden|touch-action:pan-y|cursor:grab/);
  assert.match(strip, /display:flex;width:max-content/);
  assert.match(section, /milestones\.map\(\(m\) => <article><span>\{m.year\}<\/span><h3>\{m.title\}<\/h3><p>\{m.body\}<\/p><\/article>\)/);
});

test('filmstrip does not animate via a scripted scroll transform or pointer-only drag', () => {
  assert.ok(script.length > 0);
  assert.doesNotMatch(script, /\[data-film(?:-window)?\]|updateFilm|dragOffset|film\.style\.transform/);
  assert.doesNotMatch(strip, /will-change:transform/);
});

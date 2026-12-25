import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const source = read('../src/pages/save-the-date/index.astro');
const route = read('../src/pages/save-the-date/[id].astro');
const component = read('../src/components/SaveDatePersonalization.astro');
const css = read('../src/styles/save-date.css');

function noScriptNotice(source,assert) {
  assert.match(source, /<p class="svt-lede">[^<]+<\/p>\s*<noscript><p class="svt-lede">JavaScript is off\. Every sample still opens with its names and date visible\. Opening animations and sample edits are unavailable\.<\/p><\/noscript>/u, 'the catalogue explains the scriptless behavior immediately after the normal lede');
  assert.equal((source.match(/<noscript>/gu) ?? []).length,1,'the notice only appears without JavaScript');
}

function catalogueRetained(source,assert) {
  assert.match(source, /Try two names, a wedding date and an optional city or location in a fictional sample\./u);
  assert.match(source, /<a class="svt-card" href=\{`\/save-the-date\/\$\{design\.id\}\/`\} data-svt-category=\{design\.category\}>/u);
  assert.match(source, /<div class="svt-filters" data-svt-filters hidden role="group" aria-label="Filter designs">/u);
  assert.match(source, /filters\.hidden = false;/u);
}

function destinationsRemainReadable(route,component,css,assert) {
  assert.match(route,/saveDates\.map\(\(design\) => \(\{ params: \{ id: design\.id \}, props: \{ design \} \}\)\)/u);
  assert.match(route, /<h2 id="wedding-date" tabindex="-1"[^>]*>\{example\.first\} <em>&amp;<\/em> \{example\.second\}<\/h2>/u);
  assert.match(route, /<time\b[^>]*datetime=\{example\.date\}[^>]*data-svt-preview-date[^>]*>\{example\.dateLabel\}<\/time>/u);
  assert.match(route, /<button\b[^>]*data-svt-play\b[^>]*\bhidden>/u);
  assert.match(component, /<div class="svt-personalize" data-svt-personalize hidden>/u);
  assert.match(css, /\.svt \[hidden\]\{display:none!important\}/u);
}

test('the catalogue explains its scriptless public controls after the normal lede', () => noScriptNotice(source, assert));
test('normal catalogue text, links and filtering are unchanged', () => catalogueRetained(source, assert));
test('public detail routes keep static dates/names readable and script-only controls hidden', () => destinationsRemainReadable(route, component, css, assert));

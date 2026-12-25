import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../src/pages/save-the-date/[id].astro', import.meta.url), 'utf8');

function dateFocusDescription(source, assert) {
  const heading = source.match(/<h2\b[^>]*\bid="wedding-date"[^>]*>/u)?.[0];
  const time = source.match(/<time\b[^>]*\bdata-svt-preview-date\b[^>]*>/u)?.[0];
  assert.ok(heading && time, 'the existing focus target and preview date exist');
  const ids = heading.match(/\baria-describedby="([^"]+)"/u)?.[1].split(/\s+/u) ?? [];
  const id = time.match(/\bid="([^"]+)"/u)?.[1];
  assert.ok(id === 'svt-wedding-date-value' && ids.includes(id), 'the focus target references the existing visible date');
  assert.equal((source.match(/\bid="svt-wedding-date-value"/gu) ?? []).length, 1, 'the description target ID is unique');
}

function focusTargetRemains(source, assert) {
  assert.match(source, /<h2 id="wedding-date" tabindex="-1"[^>]*>\{example\.first\} <em>&amp;<\/em> \{example\.second\}<\/h2>/u);
  assert.match(source, /<a\b[^>]*href="#wedding-date"[^>]*data-svt-skip[^>]*>Skip to date<\/a>/u);
}

function visibleDateBindingRemains(source, assert) {
  assert.match(source, /<time\b[^>]*datetime=\{example\.date\}[^>]*\bdata-svt-preview-date\b[^>]*>\{example\.dateLabel\}<\/time>/u);
}

test('the public preview focus target describes the existing date', () => dateFocusDescription(source, assert));
test('the existing name heading and skip target remain intact', () => focusTargetRemains(source, assert));
test('the same dynamic visible date and datetime binding remain intact', () => visibleDateBindingRemains(source, assert));

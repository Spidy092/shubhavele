import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const source = readFileSync(new URL('../src/templates/shared/invitation-client.ts', import.meta.url), 'utf8');
const start = source.indexOf('  function refreshCountdown() {');
const end = source.indexOf('\n  if (countdown || root.querySelector', start);
assert(start >= 0 && end > start, 'existing countdown function must exist');
const implementation = stripTypeScriptTypes(source.slice(start, end), { mode: 'strip' });

function render(remaining, { prose = true, tiles = true } = {}) {
  const cells = Object.fromEntries(['days', 'hours', 'mins', 'secs'].map(key => [key, [{ textContent: '--' }, { textContent: '--' }]]));
  const countdown = prose ? { hidden: true, textContent: '', replaceChildren(...parts) {
    this.textContent = parts.map(part => part.textContent).join('');
  } } : null;
  const key = selector => selector.match(/^\[data-cd-(days|hours|mins|secs)\]$/)?.[1];
  const root = {
    querySelector: selector => tiles && key(selector) ? cells[key(selector)][0] : null,
    querySelectorAll: selector => tiles && key(selector) ? cells[key(selector)] : [],
  };
  const now = Date.parse('2027-04-04T16:00:00+05:30');
  const date = new Date(now + remaining).toISOString();
  runInNewContext(implementation + '\nrefreshCountdown();', {
    root, countdown, date,
    Date: { parse: Date.parse, now: () => now },
    document: {
      createElement: () => ({ style: {}, textContent: '' }),
      createTextNode: value => ({ textContent: value }),
    },
  });
  const first = Object.values(cells).map(nodes => nodes[0].textContent);
  assert.deepEqual(Object.values(cells).map(nodes => nodes[1].textContent), first, 'all duplicate tile sets agree');
  return { tiles: first, prose: countdown?.textContent, hidden: countdown?.hidden };
}

test('seconds tiles use a single consistent duration across minute rollover', () => {
  for (const [remaining, expected] of [[61_000,['00','00','01','01']],[60_000,['00','00','01','00']],[59_999,['00','00','01','00']],[59_000,['00','00','00','59']],[1,['00','00','00','01']]]) {
    assert.deepEqual(render(remaining).tiles, expected, String(remaining));
  }
});

test('hour and day boundaries do not borrow from rounded prose', () => {
  assert.deepEqual(render(3_599_000).tiles, ['00','00','59','59']);
  assert.deepEqual(render(3_600_000).tiles, ['00','01','00','00']);
  assert.deepEqual(render(86_399_000).tiles, ['00','23','59','59']);
  assert.deepEqual(render(86_400_000).tiles, ['01','00','00','00']);
  assert.deepEqual(render(172_861_000).tiles, ['02','00','01','01']);
});

test('exact expiry and past times stay zero, and prose stays truthful', () => {
  for (const remaining of [0, -1, -60000]) {
    const result = render(remaining);
    assert.deepEqual(result.tiles, ['00','00','00','00']);
    assert.equal(result.prose, 'The event date has passed.');
    assert.equal(result.hidden, false);
  }
  assert.equal(render(61_000, { tiles: false }).prose, '0 hours and 2 minutes to go');
  assert.equal(render(90_000, { tiles: false }).hidden, false);
  assert.deepEqual(render(61_000, { prose: false }).tiles, ['00','00','01','01']);
});

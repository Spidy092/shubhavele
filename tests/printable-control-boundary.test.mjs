import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const css = readFileSync(new URL('../src/printable/atelier.css', import.meta.url), 'utf8');
function block(selector) {
  const at = css.indexOf(selector + '{');
  assert.ok(at >= 0, 'missing source rule: ' + selector);
  return css.slice(at + selector.length + 1, css.indexOf('}', at));
}
function hex(value) {
  if (value === 'var(--muted)') value = block('.pa-app').match(/--muted:(#[a-f0-9]{6})/i)[1];
  assert.match(value, /^#[a-f0-9]{6}$/i);
  return value;
}
function luminance(value) {
  const c = hex(value).slice(1).match(/../g).map(part => parseInt(part, 16) / 255)
    .map(x => x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  return 0.2126*c[0] + 0.7152*c[1] + 0.0722*c[2];
}
function contrast(a,b) {
  const l = [luminance(a),luminance(b)].sort((x,y) => y-x);
  return (l[0]+0.05)/(l[1]+0.05);
}
function border(rule) { return rule.match(/border:1px solid ([^;]+);/)[1]; }
test('ordinary enabled printable button and input boundaries meet UX-01.A', () => {
  const paper = block('.pa-app').match(/--paper:(#[a-f0-9]{6})/i)[1];
  const surface = block('.pa-stage,.pa-editor').match(/background:(#[a-f0-9]{6})/i)[1];
  const button = block('.pa-app button');
  const inputs = block('.pa-app input:not([type=checkbox]):not([type=range])');
  const inputFill = inputs.match(/background:(#[a-f0-9]{6})/i)[1];
  for (const [label,edge,background] of [
    ['button on atelier paper',border(button),paper],
    ['button on editor paper',border(button),surface],
    ['input on editor paper',border(inputs),surface],
    ['input against its fill',border(inputs),inputFill]
  ]) {
    const ratio=contrast(edge,background);
    assert.ok(ratio >= 3, label+' '+ratio.toFixed(2)+':1');
  }
});
test('distinct primary, swatch, disabled and account save styles keep their intended borders', () => {
  assert.match(block('.pa-app .pa-main'), /border-color:var\(--ink\)/);
  assert.match(block('.pa-app .pa-swatch'), /border:1px solid transparent/);
  assert.match(block('.pa-app .pa-swatch[aria-pressed=true]'), /border:2px solid #536f54/);
  assert.match(block('.pa-app button:disabled:not(:where(.pa-main,.pa-swatch))'), /border-color:#bcb7a9/);
  assert.match(block('.pa-app button:disabled'), /opacity:\.48/);
  assert.match(block('.pa-app input:not([type=checkbox]):not([type=range]):disabled'), /border-color:#bab5a6/);
  assert.match(block('.pa-private .pa-draft [data-account=save]'), /border-color:#284d38/);
  assert.match(block('.pa-private .pa-draft [data-account=save]:disabled'), /border-color:#c1c4b8/);
});

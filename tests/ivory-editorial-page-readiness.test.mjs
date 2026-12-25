import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const invitation = readFileSync(new URL('../src/templates/ivory-editorial/Invitation.astro', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/templates/ivory-editorial/styles.css', import.meta.url), 'utf8');

// Scoped source-cascade guard, not a browser emulation. The selector pair
// must explicitly default to hidden and reveal only after actual wiring.
test('decorative page turn is unavailable until the normal-motion invitation is wired', () => {
  assert.match(invitation, /<div class="iv-page" data-page tabindex="0" role="group"[^>]*><span>Turn the page ↗<\/span><\/div>/);
  assert.match(invitation, /if \(leaf && !reduced\)\s*\{\s*root\.classList\.add\('iv-ready'\)/);
  assert.match(invitation, /if \(page && !reduced\)\s*\{[^\n]*page\.addEventListener\('pointerdown'/);
  assert.match(invitation, /page\.addEventListener\('focus'/);
  const defaults = [...css.matchAll(/(?:^|[{}\n])\s*\.iv-page\s*\{([^{}]*)\}/g)].map(m => m[1]);
  assert.ok(defaults.some(body => /(?:^|;)\s*visibility\s*:\s*hidden(?:;|$)/.test(body)), 'scriptless page-turn overlay must be invisible (and not focusable)');
  assert.match(css, /\.iv-ready\s+\.iv-page\s*\{[^{}]*visibility\s*:\s*visible(?:;|\})/);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)\s*\{\s*\.iv-page\s*\{\s*display:none\s*\}\s*\}/);
});

test('static image and essential invitation headings/details are separate from the decorative overlay', () => {
  assert.match(invitation, /<div class="iv-art"><img[^>]+alt=\{art\.alt\}[^>]*\/><canvas[^>]*><\/canvas><div class="iv-page"/);
  assert.match(invitation, /<h1 id="iv-title" data-event-title>/);
  assert.match(invitation, /<time datetime=\{date\} data-event-date>/);
  assert.match(invitation, /<section id="details" class="iv-section iv-details">/);
  assert.match(css, /\.iv-art img\{[^{}]*object-fit:cover/);
});

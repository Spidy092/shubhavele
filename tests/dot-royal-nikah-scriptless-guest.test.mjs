import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const css = read('../src/templates/royal-nikah-emerald/styles.css');
const invitation = read('../src/templates/royal-nikah-emerald/Invitation.astro');
const client = read('../src/templates/shared/invitation-client.ts');

test('Royal Nikah hides the cover, countdown placeholders and sample-only wish form when script is absent', () => {
  assert.match(css, /html:not\(\.js\) \.rne-cover,\s*html:not\(\.js\) \.rne \.round-count,\s*html:not\(\.js\) \.rne \[data-wish-form\] \{\s*display: none !important;\s*\}/);
  assert.doesNotMatch(css, /html:not\(\.js\)[^{}]*(?:details|data-wishes-list)[^{}]*\{\s*display:\s*none/);
});

test('native date reveal and existing sample wishes remain in the invitation', () => {
  assert.match(invitation, /<details><summary>Reveal the date<\/summary><p><time datetime=\{date\} data-event-date>\{canonicalDateText\}<\/time>/);
  assert.match(invitation, /<ul class="rne-wishes-list" data-wishes-list>[\s\S]*?<\/ul>\s*<form class="rne-form" data-wish-form>/);
  assert.match(invitation, /Leave a wish \(demo\)/);
});

test('countdown and sample-wish interactions retain their existing script wiring', () => {
  assert.match(invitation, /document\.documentElement\.classList\.add\('js'\)/);
  assert.match(invitation, /<div class="round-count" role="timer"[^>]*><span data-cd-days>--<\/span>/);
  assert.match(invitation, /wireInvitation\(root\)/);
  assert.match(client, /function refreshCountdown\(\) \{/);
  assert.match(client, /wishForm\.addEventListener\('submit', \(event\) => \{\s*event\.preventDefault\(\);/);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const invitation = readFileSync(new URL('../src/templates/little-moon/Invitation.astro', import.meta.url), 'utf8');

test('Little Moon states the limited scope of its demo language controls', () => {
  const controls = invitation.match(/<div class="lm-lang-toggle"[^>]*>/)?.[0];
  assert.ok(controls, 'language controls must exist');
  assert.match(controls, /aria-label="Language for selected demo labels"/);
  assert.match(controls, /aria-describedby="lm-language-scope"/);
  assert.match(controls, /data-lang-toggle/);
  const note = invitation.match(/<p id="lm-language-scope" class="lm-hint">([^<]+)<\/p>/);
  assert.ok(note, 'the same description must be visible text');
  assert.equal(note[1], 'Changes selected headings and an opening label. Other invitation text stays in English.');
  assert.equal(invitation.match(/id="lm-language-scope"/g)?.length, 1);
  const details = invitation.match(/<section class="lm-section" id="details"[\s\S]*?<\/section>/)?.[0];
  assert.ok(details?.includes(note[0]), 'scope note stays within event details');
  assert.ok(details.indexOf(controls) < details.indexOf(note[0]));
  assert.ok(details.indexOf(note[0]) < details.indexOf('id="details-title"'));
});

test('Little Moon retains its English and Kannada controls and default pressed state', () => {
  assert.match(invitation, /<button type="button" data-lang-btn="en" aria-pressed="true">English<\/button>/);
  assert.match(invitation, /<button type="button" data-lang-btn="kn" aria-pressed="false" lang="kn">ಕನ್ನಡ<\/button>/);
  assert.equal(invitation.match(/data-lang-btn=/g)?.length, 2);
});

test('Little Moon retains exactly the six existing bilingual demo labels', () => {
  const pairs = [...invitation.matchAll(/data-en="([^"]*)" data-kn="([^"]*)"/g)].map((match) => [match[1], match[2]]);
  assert.deepEqual(pairs, [
    ['Tea &amp; crescent moons', 'ಚಂದ್ರನ ಕೆಳಗೆ ಚಹಾ'],
    ['You’re invited.', 'ನಿಮ್ಮನ್ನು ಆಹ್ವಾನಿಸಲಾಗಿದೆ.'],
    ['Schedule', 'ವೇಳಾಪಟ್ಟಿ'],
    ['Venue', 'ಸ್ಥಳ'],
    ['Wishes for the Little One', 'ಪುಟ್ಟ ಮಗುವಿಗೆ ಶುಭಾಶಯಗಳು'],
    ['A little blessing', 'ಒಂದು ಚಿಕ್ಕ ಆಶೀರ್ವಾದ'],
  ]);
});

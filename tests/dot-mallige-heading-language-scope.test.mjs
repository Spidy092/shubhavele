import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/templates/mallige-morning/Invitation.astro', import.meta.url), 'utf8');

test('Mallige makes the limited heading-language scope visible and names the group with the same caption', () => {
  assert.match(source, /<p id="mallige-heading-language-label">Wishes and blessing heading language<\/p>/);
  assert.match(source, /<div class="mm-lang-toggle" role="group" aria-labelledby="mallige-heading-language-label" data-lang-toggle>/);
});

test('both language controls retain their existing labels and initial selection', () => {
  assert.match(source, /<button type="button" data-lang-btn="en" aria-pressed="true">English<\/button>/);
  assert.match(source, /<button type="button" data-lang-btn="kn" aria-pressed="false" lang="kn">ಕನ್ನಡ<\/button>/);
});

test('the existing translated headings match the limited scope', () => {
  const translatedHeadings = [...source.matchAll(/<h2\b[^>]*\bid="([^"]+)"[^>]*\bdata-en="[^"]+"[^>]*\bdata-kn="[^"]+"[^>]*>/g)].map(match => match[1]);
  assert.deepEqual(translatedHeadings, ['wishes-title', 'blessing-title']);
  assert.equal([...source.matchAll(/<[^>]*\bdata-en="[^"]+"[^>]*\bdata-kn="[^"]+"[^>]*>/g)].length, 2);
});

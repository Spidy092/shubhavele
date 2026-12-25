import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const invitation = readFileSync(new URL('../src/templates/petal-post/Invitation.astro', import.meta.url), 'utf8');
const client = readFileSync(new URL('../src/templates/shared/invitation-client.ts', import.meta.url), 'utf8');

test('Petal Post connects its existing revealed time to the sample date hook', () => {
  assert.match(invitation, /<details><summary>Reveal the date<\/summary><p><time datetime=\{date\} data-event-date>\{formatDate\(date\)\}<\/time> · \{template\.venue \?\? template\.city\}<\/p><\/details>/);
  assert.equal(invitation.match(/\bdata-event-date\b/g)?.length, 1);
});

test('the existing sample date field and inline preview are retained', () => {
  assert.match(invitation, /<div class="pp" data-invitation data-wedding data-date=\{date\}/);
  assert.match(invitation, /<label>Date and time in India<input type="datetime-local" name="date" required value=\{localDate\} \/><\/label>/);
  assert.match(invitation, /<p data-preview-date>\{formatDate\(date\)\} · \{formatTime\(localDate\.split\('T'\)\[1\]\)\} IST<\/p>/);
});

test('shared sample application already updates preview and marked time', () => {
  assert.match(client, /const dateNode = root\.querySelector<HTMLTimeElement>\('\[data-event-date\]'\)/);
  assert.match(client, /setText\(root, '\[data-preview-date\]', dateText\);\s*if \(dateNode\) \{\s*dateNode\.dateTime = date;\s*dateNode\.textContent = dateText;/);
  assert.match(client, /if \(isWedding\) \{\s*editor\.addEventListener\('input', \(\) => \{\s*editStatus\(''\);\s*applyForm\(editor, false\);/);
});

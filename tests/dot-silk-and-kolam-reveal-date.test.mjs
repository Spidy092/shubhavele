import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const invitation = readFileSync(new URL('../src/templates/silk-and-kolam/Invitation.astro', import.meta.url), 'utf8');
const client = readFileSync(new URL('../src/templates/shared/invitation-client.ts', import.meta.url), 'utf8');

test('native disclosure is the sole sample date target', () => {
  assert.match(invitation, /<details><summary>Reveal the date<\/summary><p><time datetime=\{date\} data-event-date>\{formatDate\(date\)\}<\/time>/);
  assert.equal((invitation.match(/\bdata-event-date\b/g) || []).length, 1);
});

test('original sample date field and inline preview are retained', () => {
  assert.match(invitation, /<div class="sk" data-invitation data-wedding data-date=\{date\}/);
  assert.match(invitation, /<label>Date and time in India<input type="datetime-local" name="date" required value=\{localDate\} \/><\/label>/);
  assert.match(invitation, /<p data-preview-date>\{formatDate\(date\)\} · \{formatTime\(localDate\.split\('T'\)\[1\]\)\} IST<\/p>/);
});

test('existing wiring updates the marked disclosure and preview date', () => {
  assert.match(invitation, /const root = document\.querySelector<HTMLElement>\('\[data-invitation\]'\)/);
  assert.match(invitation, /wireInvitation\(root\);/);
  assert.match(client, /const dateNode = root\.querySelector<HTMLTimeElement>\('\[data-event-date\]'\)/);
  assert.match(client, /setText\(root, '\[data-preview-date\]', dateText\);\s*if \(dateNode\) \{\s*dateNode\.dateTime = date;\s*dateNode\.textContent = dateText;/);
});

test('existing wedding input and submit both apply the sample', () => {
  assert.match(client, /if \(isWedding\) \{\s*editor\.addEventListener\('input', \(\) => \{\s*editStatus\(''\);\s*applyForm\(editor, false\);/);
  assert.match(client, /editor\.addEventListener\('submit', \(event\) => \{\s*event\.preventDefault\(\);\s*if \(applyForm\(editor\)\) editStatus\('Preview updated\.'\);/);
});

test('reset re-applies the form after native reset', () => {
  assert.match(client, /editor\.addEventListener\('reset', \(\) => \{\s*window\.setTimeout\(\(\) => \{\s*if \(applyForm\(editor\)\) editStatus\('Demo values restored\.'\);\s*\}, 0\);\s*\}\);/);
});

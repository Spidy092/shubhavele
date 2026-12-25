import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../src/components/SaveDatePersonalization.astro', import.meta.url), 'utf8');

function dialogAssociatesHelp(source,assert) {
  const dialog = source.match(/<dialog\b[^>]*\bdata-svt-edit-dialog\b[^>]*>/u)?.[0];
  assert.ok(dialog, 'the public sample dialog exists');
  assert.match(dialog, /\baria-labelledby="svt-edit-title"/u, 'the dialog keeps its title');
  const ids = dialog.match(/\baria-describedby="([^"]+)"/u)?.[1].split(/\s+/u) ?? [];
  assert.ok(ids.includes('svt-edit-help'), 'the dialog exposes the temporary sample explanation as its description');
}

function descriptionTargetExists(source,assert) {
  const help = source.match(/<p\b[^>]*\bid="svt-edit-help"[^>]*>([^<]+)<\/p>/u);
  assert.ok(help, 'the description target is an actual text paragraph');
  assert.equal((source.match(/\bid="svt-edit-help"/gu) ?? []).length, 1, 'the description target ID is unique');
  assert.match(help[1], /Only this tab changes/u);
  assert.match(help[1], /not saved or sent anywhere/u);
  assert.match(help[1], /cannot yet be purchased, shared or published here/u);
}

test('public sample dialog describes its tab-only behavior', () => dialogAssociatesHelp(source, assert));
test('public sample description is unique and states existing limits', () => descriptionTargetExists(source, assert));

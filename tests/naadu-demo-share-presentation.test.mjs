import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/templates/naadu/Invitation.astro',import.meta.url),'utf8');
test('public Naadu sample explains manual original-demo sharing without implying send, save or publish',()=>{
 const section=source.match(/<section class="na-edit-section" aria-label="Personalization preview">([\s\S]*?)<\/section>/)?.[1];
 assert.ok(section);
 assert.match(section,/Edits are temporary and visible on this page only\./);
 assert.match(section,/Share demo link uses your device’s share options, copies the original fictional demo link, or displays it for manual copying\./);
 assert.match(section,/Your edits are not included, saved or published by this action\./);
 assert.doesNotMatch(section,/share button sends/i);
 assert.match(section,/Changes appear as you type\./);
 assert.match(section,/<button class="na-btn na-btn--solid" type="submit">Update preview<\/button>/);
});
test('footer retains the hidden-until-wired demo action, with a visible associated non-sharing limitation',()=>{
 const footer=source.match(/<footer class="na-demo-footer na-wrap">([\s\S]*?)<\/footer>/)?.[1];
 assert.ok(footer);
 assert.match(footer,/<button type="button" data-share hidden aria-describedby="na-demo-share-hint">Share demo link<\/button>\s*<span id="na-demo-share-hint">Original fictional demo only; your edits are not included\.<\/span>/);
 assert.equal((source.match(/id="na-demo-share-hint"/g)||[]).length,1);
 assert.match(footer,/>Customize Naadu<\/a>/);
 assert.match(footer,/>Browse more invitations<\/a>/);
 assert.match(source,/<p role="status" class="na-status" data-status><\/p>/);
});

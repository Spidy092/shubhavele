import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src=readFileSync(new URL('../src/templates/rajdwar/Invitation.astro',import.meta.url),'utf8');
const start=src.indexOf('const applyCoverState =');
const block=src.slice(start,src.indexOf('    if (cover && scene',start));
test('existing invitation heading can receive focus, preserving opening controls',()=>{
 assert.match(src,/<h1 id="invite-title" class="rj-hero-title" data-event-title tabindex="-1">\{template.title\}<\/h1>/);
 assert.match(src,/const invitationTitle = root\.querySelector<HTMLElement>\('#invite-title'\);/);
 assert.match(src,/data-autoplay-ms="6400"/);
 assert.match(src,/data-open aria-controls="opening-scene" hidden/);
});
test('capture focus immediately before each actual cover retirement, preserving timing',()=>{
 assert.match(block,/const isCoverFocused = \(\) => \{\s*const active = document\.activeElement;\s*return !!active && \(active === coverOpenBtn \|\| cover\.contains\(active\)\);/);
 assert.match(block,/const restoreInvitationFocus = \(focusWasInCover: boolean\) => \{\s*const active = document\.activeElement;\s*if \(!initial && focusWasInCover && \(active === document\.body \|\| cover\.contains\(active\)\)\) \{\s*invitationTitle\?\.focus\(\{ preventScroll: true \}\);/);
 assert.equal((block.match(/const focusWasInCover = isCoverFocused\(\);/g)||[]).length,2);
 assert.match(block,/if \(instant\) \{\s*const focusWasInCover = isCoverFocused\(\);\s*cover\.classList\.add\('rj-cover--open', 'rj-cover--gone'\);\s*cover\.hidden = true;\s*restoreInvitationFocus\(focusWasInCover\);/);
 assert.match(block,/hideCoverTimer = window\.setTimeout\(\(\) => \{\s*const focusWasInCover = isCoverFocused\(\);\s*cover\.classList\.add\('rj-cover--gone'\);\s*cover\.hidden = true;\s*restoreInvitationFocus\(focusWasInCover\);\s*\}, 1040\);/);
 assert.doesNotMatch(block,/heroOpenBtn\?\.focus/);
 assert.match(block,/window\.clearTimeout\(hideCoverTimer\)/);
});
// Independent inert branch-state model; not execution of the template or browser.
test('retirement focus policy only restores displaced cover focus, including late cover entry',()=>{
 const shouldRestore=({initial,atRetirement,after})=>!initial&&atRetirement==='cover'&&(after==='body'||after==='cover');
 for(const [c,expected] of [
  [{initial:false,atRetirement:'cover',after:'body'},true], [{initial:false,atRetirement:'cover',after:'cover'},true],
  [{initial:false,atRetirement:'cover',after:'outside'},false], [{initial:false,atRetirement:'cover',after:'title'},false],
  [{initial:true,atRetirement:'cover',after:'body'},false], [{initial:false,atRetirement:'body',after:'body'},false],
  [{initial:false,atRetirement:'outside',after:'outside'},false], [{initial:false,atRetirement:'title',after:'title'},false]
 ]) assert.equal(shouldRestore(c),expected);
});

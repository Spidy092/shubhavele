import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { saveDates } from '../src/lib/save-dates.ts';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const css=read('src/styles/save-date.css');
const page=read('src/pages/save-the-date/index.astro');
test('card metadata permits long text to wrap without removing artwork clipping',()=>{
 assert.ok(css.includes('.svt-card-meta{padding:13px 15px 15px;overflow-wrap:anywhere}'));
 assert.match(css,/\.svt-card\{[^}]*overflow:hidden/);
 assert.match(css,/\.svt-card \.svt-art\{[^}]*overflow:hidden/);
});
test('existing desktop and responsive column counts and metadata padding stay intact',()=>{
 assert.ok(css.includes('.svt-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:20px}'));
 assert.ok(css.includes('.svt-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:15px}'));
 assert.ok(css.includes('.svt-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}'));
 assert.ok(css.includes('.svt-card-meta{padding:10px}'));
});
test('all seven original text labels and native catalogue links are unchanged',()=>{
 assert.deepEqual(saveDates.map(({id,name,category,action})=>[id,name,category,action]),[
 ['rose-post','Rose Post','Garden','Open the rose'],
 ['first-flame','First Flame','Tradition','Light the lamp'],
 ['monsoon-plume','Monsoon Plume','Tradition','Unfurl the plume'],
 ['blossom-passage','Blossom Passage','Garden','Open the gate'],
 ['wingbeat','Wingbeat','Garden','Release the butterflies'],
 ['silver-tide','Silver Tide','After dark','Raise the moon'],
 ['golden-coordinates','Golden Coordinates','Adventure','Follow the map'],
 ]);
 assert.ok(page.includes('href={`/save-the-date/${design.id}/`}'));
 assert.ok(page.includes('<h3>{design.name}</h3>'));
 assert.ok(page.includes('<span>Try: {design.action} <span aria-hidden="true">›</span></span>'));
});

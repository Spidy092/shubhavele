import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const atlasURL=new URL('../docs/phase0/design-wireframes/super-admin.html',import.meta.url);
const conceptURL=new URL('../docs/phase0/design-wireframes/sa-config-module-display-concept.html',import.meta.url);
const atlas=readFileSync(atlasURL,'utf8');
const concept=readFileSync(conceptURL,'utf8');
const once=(text,needle)=>assert.equal(text.split(needle).length-1,1,needle);
const hrefs=html=>[...html.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map(x=>x[1]);
const section=id=>{
 const start=atlas.indexOf('<section id="'+id+'"');
 assert.ok(start>=0,id);
 const end=atlas.indexOf('<section id=',start+1);
 return atlas.slice(start,end<0?atlas.length:end);
};

test('first native skip link targets the unique focusable main before the existing contents',()=>{
 once(atlas,'<body><a class="atlas-skip" href="#atlas-main">Skip to atlas content</a>');
 once(atlas,'<main id="atlas-main" tabindex="-1">');
 assert.equal(hrefs(atlas)[0],'#atlas-main');
 const ids=[...atlas.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
 assert.equal(new Set(ids).size,ids.length);
 assert.ok(hrefs(atlas).filter(h=>h.startsWith('#')).every(h=>ids.includes(h.slice(1))));
 const index=atlas.match(/<nav class="contents">[\s\S]*?<\/nav>/)?.[0]??'';
 assert.equal(hrefs(index).length,23);
 assert.ok(atlas.indexOf(index)<atlas.indexOf('<main id="atlas-main"'));
 assert.match(atlas,/\.atlas-skip\{[^}]*clip-path:inset\(50%\);[^}]*\}/);
 assert.match(atlas,/\.atlas-skip:focus\{[^}]*min-height:44px;[^}]*clip-path:none;[^}]*overflow-wrap:anywhere;[^}]*outline:2px solid var\(--accent\)/);
 once(atlas,'#atlas-main:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}');
});

test('two review documents link locally and descriptively, not to a product route',()=>{
 const settings=section('settings');
 once(settings,'<p class="intro">Business policies, feature gates, infrastructure and providers separate. Preserve existing Google/password capability.</p><p class="sa22-review-link"><a href="sa-config-module-display-concept.html">Review-only planning and AI configuration concept</a></p>');
 once(concept,'<p class="review-link"><a href="super-admin.html#settings">Back to the Super Admin screen atlas: settings overview</a></p>');
 assert.deepEqual(hrefs(settings),['sa-config-module-display-concept.html']);
 assert.deepEqual(hrefs(concept),['super-admin.html#settings']);
 assert.equal(new URL(hrefs(settings)[0],atlasURL).href,conceptURL.href);
 assert.equal(new URL(hrefs(concept)[0],conceptURL).href,atlasURL.href+'#settings');
 assert.match(settings,/<h3>Settings, policies &amp; integrations<\/h3>/);
 assert.match(concept,/Review-only display/);
 assert.match(concept,/This document has no approved current settings or activation evidence/);
 assert.doesNotMatch(concept,/<(?:script|form|input|button|iframe|img|audio|video|link)\b|\b(?:src|action|on\w+)\s*=|url\s*\(/i);
 assert.match(atlas,/#settings \.sa22-review-link a\{[^}]*min-height:44px;[^}]*overflow-wrap:anywhere\}/);
 assert.match(concept,/\.review-link a \{[^}]*min-height: 44px;[^}]*overflow-wrap: anywhere;/);
});

test('existing group navigation, frozen counts and table focus remain unchanged',()=>{
 const inventory=section('template-catalog');
 const groupNav=inventory.match(/<nav id="sa11-inventory-groups"[\s\S]*?<\/nav>/)?.[0]??'';
 assert.deepEqual(hrefs(groupNav),['#sa11-conventional-heading','#sa11-bespoke-heading','#sa11-absent-heading','#sa11-savedate-heading']);
 assert.equal(hrefs(inventory).filter(h=>h==='#sa11-inventory-groups').length,4);
 assert.equal([...inventory.matchAll(/data-sa11-id=/g)].length,36);
 assert.equal([...inventory.matchAll(/data-sa11-group=/g)].length,4);
 once(atlas,'role="region" tabindex="0" aria-labelledby="sa06-studio-table-heading"');
 once(atlas,'#studio-queue .table:focus-visible{outline:2px solid var(--accent);outline-offset:2px}');
 once(atlas,'#template-review .work > .intro + .intro,#privacy-media .work > .intro + .intro{overflow-wrap:anywhere}');
 once(atlas,'#refunds .work > .intro + .intro,#publishing .work > .intro + .intro{overflow-wrap:anywhere}');
});

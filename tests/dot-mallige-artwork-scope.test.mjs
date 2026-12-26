import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src=readFileSync(new URL('../src/templates/mallige-morning/Invitation.astro',import.meta.url),'utf8');
const viewer=readFileSync(new URL('../src/templates/mallige-morning/opening.ts',import.meta.url),'utf8');
const previous='<p class="sample-label">Sample imagery for the demo. Replace with your own shoot.</p>';
const note='<p class="sample-label">These sample photos and captions can be viewed, but not edited in this demo.</p>';
test('gallery visibly explains its sample-only editing boundary',()=>{
 assert.ok(src.includes(note)); assert.ok(!src.includes(previous));
 assert.ok(src.indexOf(note)>src.indexOf('id="shoot-title"'));
 assert.ok(src.indexOf(note)<src.indexOf('class="shoot-gallery"'));
});
test('temporary editor retains exactly four original form fields',()=>{
 const form=src.match(/<form class="mm-edit-form" data-edit>[\s\S]*?<\/form>/)?.[0]; assert.ok(form);
 assert.deepEqual([...form.matchAll(/<(?:input|textarea)\b[^>]*\bname="([^"]+)"/g)].map(m=>m[1]),['title','date','venue','description']);
 assert.doesNotMatch(src,/<input[^>]*type="file"/);
});
test('gallery retains existing caption, view control, close control and viewer wiring',()=>{
 assert.match(src,/\{photos\.map\(\(\{src,alt,label,width,height\}\) => <figure><img src=\{src\} alt=\{alt\}/);
 assert.match(src,/<figcaption><span data-mallige-photo-caption>\{label\}<\/span><button type="button" data-mallige-photo aria-label=\{\`View photo: \$\{label\.toLowerCase\(\)\}\`\} hidden>View photo<\/button><\/figcaption>/);
 assert.match(src,/data-mallige-viewer><form method="dialog"><button type="submit">Close photo<\/button><\/form>/);
 assert.match(viewer,/large\.src = photo\.currentSrc \|\| photo\.src;\s*large\.alt = photo\.alt;\s*caption\.textContent = label\.textContent \?\? '';\s*viewer\.showModal\(\);/);
});

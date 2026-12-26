import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const source=read('src/templates/mallige-morning/Invitation.astro');
const viewer=read('src/templates/mallige-morning/opening.ts');
test('existing authored photo captions have a unique visible viewer association',()=>{
 assert.match(source,/label:'Couple portrait'/);
 assert.match(source,/label:\['Jasmine buds','Verandah at dawn'\]\[index\]/);
 assert.match(source,/<figcaption><span data-mallige-photo-caption>\{label\}<\/span>/);
 assert.match(source,/<dialog class="shoot-modal" aria-label="Pre-wedding photo" aria-describedby="mallige-viewer-caption" data-mallige-viewer>/);
 assert.equal(source.match(/id="mallige-viewer-caption"/g)?.length,1);
 assert.match(source,/<p id="mallige-viewer-caption" data-mallige-viewer-caption><\/p>/);
});
test('existing image references and native close/viewing controls remain unchanged',()=>{
 assert.match(source,/<figure><img src=\{src\} alt=\{alt\} width=\{width\} height=\{height\} loading="lazy" \/>/);
 assert.match(source,/<button type="button" data-mallige-photo aria-label=\{\`View photo: \$\{label\.toLowerCase\(\)\}\`\} hidden>View photo<\/button>/);
 assert.match(source,/<form method="dialog"><button type="submit">Close photo<\/button><\/form>/);
 assert.match(source,/<img src=\{photos\[0\]\?\.src \?\? art\.src\} alt="" loading="lazy" \/>/);
});
test('selected existing authored caption is copied as plain text before existing modal opening',()=>{
 assert.match(viewer,/const caption = viewer\?\.querySelector<HTMLElement>\('\[data-mallige-viewer-caption\]'\);\s*if \(!viewer\?\.showModal \|\| !large \|\| !caption\) return;/);
 assert.match(viewer,/const figure = button\.closest\('figure'\);\s*const photo = figure\?\.querySelector\('img'\);\s*const label = figure\?\.querySelector<HTMLElement>\('\[data-mallige-photo-caption\]'\);\s*if \(!photo \|\| !label\) return;/);
 assert.match(viewer,/large\.src = photo\.currentSrc \|\| photo\.src;\s*large\.alt = photo\.alt;\s*caption\.textContent = label\.textContent \?\? '';\s*viewer\.showModal\(\);/);
 assert.doesNotMatch(viewer,/caption\.innerHTML\s*=/);
});

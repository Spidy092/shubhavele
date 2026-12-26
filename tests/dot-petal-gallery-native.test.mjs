import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source=readFileSync(new URL('../src/templates/petal-post/Invitation.astro',import.meta.url),'utf8');
const css=readFileSync(new URL('../src/templates/petal-post/styles.css',import.meta.url),'utf8');
const start=source.indexOf('<!-- (6) Gallery');
const gallery=source.slice(start,source.indexOf('</section>',start));
const dialog=source.match(/<dialog\b[^>]*\bdata-pp-lightbox\b[\s\S]*?<\/dialog>/)?.[0]??'';
const handlerStart=source.indexOf('/* ---------- Gallery lightbox ---------- */');
const handler=source.slice(handlerStart,source.indexOf('/* ---------- Slide + book page-turn',handlerStart));

test('the existing gallery source stays reachable through a native link',()=>{
 assert.match(gallery,/<a\s+href=\{item.src\}\s+class="pp-gallery-trigger"[\s\S]*?data-full=\{item.src\}[\s\S]*?data-caption=\{item.caption\}/);
 assert.match(gallery,/src=\{item.src\}[\s\S]*?srcset=\{srcsetFor\(item.src\)\}[\s\S]*?alt=\{item.alt\}/);
 assert.match(gallery,/<\/a>\s*<figcaption>/);
 assert.doesNotMatch(gallery,/<button\b/);
 assert.match(gallery,/pp-hint/);
});
test('native modal retains artwork markup and the existing close and caption controls',()=>{
 assert.ok(dialog);
 const opener=dialog.match(/<dialog[^>]*>/)?.[0];
 assert.match(opener,/aria-label="Enlarged artwork"/);
 assert.doesNotMatch(opener,/\bhidden\b|role="dialog"|aria-modal/);
 assert.match(dialog,/<img data-pp-lb-img src=\{art.src\} alt="" \/>/);
 assert.match(dialog,/data-pp-lb-close[^>]*aria-label="Close"/);
 assert.match(dialog,/data-pp-lb-caption/);
 assert.match(css,/\.pp-lightbox:not\(\[open\]\)\s*\{\s*display:\s*none;/);
 assert.match(css,/\.pp-lightbox\s*\{[^}]*margin:\s*0;[^}]*max-width:\s*none;[^}]*max-height:\s*none;[^}]*overflow:\s*auto;[^}]*justify-content:\s*safe center;/);
 assert.match(css,/\.pp-lightbox-close\s*\{[^}]*width:\s*46px;[^}]*height:\s*46px;/);
 assert.match(css,/\.pp-lightbox-close:focus-visible\s*\{[^}]*outline:/);
});
test('enhancement prevents native navigation only after successful opening and restores connected opener',()=>{
 assert.match(handler,/querySelector<HTMLDialogElement>\('\[data-pp-lightbox\]'\)/);
 assert.match(handler,/trigger\.getAttribute\('href'\)/);
 assert.match(handler,/!lightbox \|\| !lbImg \|\| !lbClose \|\| !source/);
 assert.match(handler,/typeof lightbox\.showModal !== 'function'/);
 assert.match(handler,/typeof lightbox\.close !== 'function' \|\| lightbox\.open\) return false/);
 assert.match(handler,/try\s*\{\s*lightbox\.showModal\(\);\s*\}\s*catch\s*\{\s*return false;/);
 assert.match(handler,/if \(!lightbox\.open\) return false;[\s\S]*?lastGalleryTrigger = trigger;[\s\S]*?lbImg\.src = source;[\s\S]*?lbClose\.focus\(\{ preventScroll: true \}\);\s*return true;/);
 assert.match(handler,/event\.defaultPrevented \|\| event\.button !== 0 \|\| event\.metaKey \|\| event\.ctrlKey \|\| event\.shiftKey \|\| event\.altKey\) return;\s*if \(openLightbox\(trigger\)\) event\.preventDefault\(\);/);
 assert.match(handler,/lbClose\?\.addEventListener\('click', closeLightbox\)/);
 assert.match(handler,/if \(event\.target === lightbox\) closeLightbox\(\)/);
 assert.match(handler,/addEventListener\('close', \(\) => \{\s*if \(lightbox\.open\) return;\s*const trigger = lastGalleryTrigger;\s*lastGalleryTrigger = null;\s*if \(trigger\?\.isConnected\) trigger\.focus\(\{ preventScroll: true \}\);/);
 assert.doesNotMatch(handler,/document\.addEventListener\('keydown'/);
});

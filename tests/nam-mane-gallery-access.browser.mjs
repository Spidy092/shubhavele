import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { bindGalleryDialog } from '../src/templates/shared/gallery-dialog.ts';
const astro = readFileSync(new URL('../src/templates/nam-mane/Invitation.astro', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/templates/nam-mane/styles.css', import.meta.url), 'utf8');

test('Nam Mane uses native modal and binds existing gallery controller', () => {
  assert.match(astro, /<dialog\s+class="nm-lightbox"\s+data-nm-lightbox\s+aria-modal="true"[\s\S]*?hidden\s*>[\s\S]*?data-nm-lb-close[\s\S]*?<\/dialog>/);
  assert.match(astro, /const galleryModal = bindGalleryDialog\(lightbox, lbClose\)/);
  assert.match(astro, /if \(!lightbox \|\| lightbox.open \|\| !lbImg\) return/);
  assert.match(astro, /lbImg\.alt = img\?\.alt \?\? ''/);
  assert.match(astro, /galleryModal\.open\(trigger\)/);
  assert.doesNotMatch(astro, /const closeLightbox =/);
  assert.match(css, /\.nm-lightbox\[hidden\],\s*\.nm-lightbox:not\(\[open\]\)\s*\{\s*display: none/);
  assert.match(css, /\.nm-lightbox\s*\{[^}]*max-width: none;[^}]*max-height: none;[^}]*box-sizing: border-box;[^}]*overscroll-behavior: contain;/);
});

test('exact shared controller restores activating control and overflow; blocks stale close event', () => {
  const oldDocument = globalThis.document;
  const doc = {activeElement:null, documentElement:{style:{overflow:'auto'}}};
  globalThis.document = doc;
  try {
    class Control extends EventTarget {
      focus(){doc.activeElement=this}
      getClientRects(){return [{}]}
    }
    const a=new Control(), b=new Control(), close=new Control();
    const dialog=new EventTarget();
    Object.assign(dialog,{hidden:true,open:false,contains: x=>x===close,
      showModal(){this.open=true},close(){this.open=false}});
    const m=bindGalleryDialog(dialog,close);
    assert.equal(m.open(a),true);
    assert.equal(doc.activeElement,close);
    assert.equal(doc.documentElement.style.overflow,'hidden');
    assert.equal(m.open(b),false);
    const tab = new Event('keydown',{cancelable:true});
    Object.defineProperty(tab,'key',{value:'Tab'});
    dialog.dispatchEvent(tab);
    assert.equal(tab.defaultPrevented,true);
    m.close();
    assert.equal(doc.activeElement,a);
    assert.equal(dialog.hidden,true);
    assert.equal(doc.documentElement.style.overflow,'auto');
    assert.equal(m.open(b),true);
    dialog.dispatchEvent(new Event('close'));
    assert.equal(dialog.open,true);
    assert.equal(doc.activeElement,close);
    const cancel=new Event('cancel',{cancelable:true});
    dialog.dispatchEvent(cancel);
    assert.equal(cancel.defaultPrevented,true);
    assert.equal(dialog.hidden,true);
    assert.equal(doc.activeElement,b);
    assert.equal(doc.documentElement.style.overflow,'auto');
  } finally {globalThis.document=oldDocument}
});

// Opt-in only: uses an existing locally built Astro route; no external requests.
if (process.env.NAM_MANE_BROWSER_BASE) test('actual route keyboard modal at five widths', async () => {
  const {chromium}=await import('playwright');
  const {origin}=new URL(process.env.NAM_MANE_BROWSER_BASE);
  assert.match(origin,/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/);
  const browser=await chromium.launch();
  try {
    for(const width of [320,360,390,768,1440]){
      const page=await browser.newPage({viewport:{width,height:740},reducedMotion:'reduce'});
      try {
        await page.route('**/*',route=>{const u=new URL(route.request().url());return u.origin!==origin||u.pathname.startsWith('/audio/')?route.abort():route.continue()});
        await page.goto(origin+'/invitations/nam-mane/');
        const skip=page.locator('[data-cover-skip]').first();
        if(await skip.isVisible()) await skip.click();
        const trigger=page.locator('[data-nm-gallery-item]').nth(1);
        const dialog=page.locator('[data-nm-lightbox]');
        const close=page.locator('[data-nm-lb-close]');
        const caption=page.locator('[data-nm-lb-caption]');
        const expected=await trigger.getAttribute('data-caption');
        await trigger.focus();await page.keyboard.press('Enter');
        assert.equal(await dialog.evaluate(d=>d.open),true);
        assert.equal(await caption.textContent(),expected);
        assert.equal(await close.evaluate(e=>e===document.activeElement),true);
        for(const key of ['Tab','Shift+Tab']){await page.keyboard.press(key);assert.equal(await close.evaluate(e=>e===document.activeElement),true)}
        await trigger.evaluate(e=>e.focus());
        assert.equal(await close.evaluate(e=>e===document.activeElement),true);
        await page.keyboard.press('Escape');
        assert.equal(await dialog.evaluate(d=>d.hidden),true);
        assert.equal(await trigger.evaluate(e=>e===document.activeElement),true);
      } finally {await page.close()}
    }
  } finally {await browser.close()}
});

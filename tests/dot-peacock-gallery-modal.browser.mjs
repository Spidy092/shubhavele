import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {transform} from 'esbuild';
import {chromium} from 'playwright';

// Actual local modal markup/callback and existing native modal controller only.
// Inert fictional text and empty image source; no mixed client, route or media.
const source=await readFile(new URL('../src/templates/peacock-hall-3d/Invitation.astro',import.meta.url),'utf8');
const style=await readFile(new URL('../src/templates/peacock-hall-3d/styles.css',import.meta.url),'utf8');
const base=await readFile(new URL('../src/styles/base.css',import.meta.url),'utf8');
const helper=await readFile(new URL('../src/templates/shared/gallery-dialog.ts',import.meta.url),'utf8');
const match=source.match(/<(div|dialog)\s+class="ph-lightbox"[\s\S]*?<\/\1>/);
assert.ok(match);const markup=match[0].replace(' src={art.src}','');assert.ok(!markup.includes('src={'));
const start=source.indexOf('    /* ---------- Gallery lightbox ---------- */'),end=source.indexOf('    /* ---------- Sync secondary',start);
assert.ok(start>=0&&end>start);
const callback=source.slice(start,end);
const native=source.includes("import { bindGalleryDialog } from '../shared/gallery-dialog';");
const code=(await transform((native?helper.replace('export function bindGalleryDialog','function bindGalleryDialog'):'')+"\nconst root=document.getElementById('root');\n"+callback,{loader:'ts',target:'es2022'})).code;
const selectors=['.ph','.ph :focus-visible','.ph-lightbox','.ph-lightbox-close','.ph-lightbox img','.ph-lightbox-caption'];
const rules=selectors.map(selector=>{const i=style.indexOf('\n'+selector+' {');assert.ok(i>=0,selector);return style.slice(i,style.indexOf('}',i)+1);}).join('\n');
const nativeRules=[style.match(/\.ph-lightbox\[hidden\],\s*\.ph-lightbox:not\(\[open\]\)\s*\{[^}]*\}/)?.[0],style.match(/\.ph-lightbox::backdrop\s*\{[^}]*\}/)?.[0]].filter(Boolean).join('\n');
const baseRules=['*,*::before,*::after{','[hidden]{','img{','body{',':focus-visible{','h1,h2,h3,p,figure{'].map(selector=>{const i=base.indexOf('\n'+selector);assert.ok(i>=0,selector);return base.slice(i,base.indexOf('}',i)+1);}).join('\n');
async function fixture(ctx,width){
 const page=await ctx.newPage();await page.setViewportSize({width,height:844});
 await page.setContent('<!doctype html><html><style>'+baseRules+rules+nativeRules+'</style><body><main class="ph" id="root"><button id="previous">Previous public action</button><button id="trigger" data-ph-gallery-item data-caption="Fictional caption"><img alt="Fictional artwork A">Enlarge fictional sample A</button><button id="background-next">Next public action</button><button id="trigger-b" data-ph-gallery-item data-caption="Second fictional caption"><img alt="Fictional artwork B">Enlarge fictional sample B</button>'+markup+'<button id="following">Following public action</button></main></body></html>');
 await page.evaluate(()=>{window.backgroundActivations=0;for(const id of ['previous','background-next','following'])document.getElementById(id).addEventListener('click',()=>window.backgroundActivations++);});
 await page.addScriptTag({content:code});return page;
}
const active=page=>page.evaluate(()=>document.activeElement.id||document.activeElement.getAttribute('data-ph-lb-close')!==null&&'close'||document.activeElement.tagName);
const close=page=>page.locator('[data-ph-lb-close]');
const modal=page=>page.getByRole('dialog',{name:'Enlarged artwork'});
async function openByKeyboard(page,id='trigger'){
 await page.locator('#'+id).focus();await page.keyboard.press('Enter');await modal(page).waitFor();assert.equal(await active(page),'close');
}
async function checkModal(page){
 assert.equal(await modal(page).getAttribute('aria-modal'),'true');
 await page.keyboard.press('Tab');console.log('Forward Tab active:',await active(page));assert.equal(await active(page),'close');
 await page.keyboard.press('Shift+Tab');assert.equal(await active(page),'close');
 await page.locator('#background-next').focus();assert.equal(await active(page),'close','background is inert even to attempted focus');
 assert.equal(await modal(page).isVisible(),true);
 const box=await close(page).boundingBox(),dialog=await modal(page).boundingBox(),viewport=page.viewportSize();
 assert.ok(box.width>=44&&box.height>=44);assert.ok(dialog.x>=-1&&dialog.y>=-1&&dialog.x+dialog.width<=viewport.width+1&&dialog.y+dialog.height<=viewport.height+1);
 assert.equal(await close(page).evaluate(el=>getComputedStyle(el).outlineStyle!=='none'),true);
}
async function closed(page,trigger){assert.equal(await modal(page).isVisible(),false);assert.equal(await active(page),trigger);assert.equal(await page.evaluate(()=>window.backgroundActivations),0);assert.equal(await page.evaluate(()=>document.documentElement.style.overflow),'');}

test('Peacock public sample modal contains keyboard focus, restores each trigger and keeps native backdrop/close behavior',{timeout:90000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 try{
  const requests=[],errors=[];
  const intercept=ctx=>ctx.route('**/*',route=>{requests.push(route.request().url());return route.abort('blockedbyclient');});
  const ctx=await browser.newContext({reducedMotion:'reduce'});await intercept(ctx);
  for(const width of [320,360,390,768,1440]){
   const page=await fixture(ctx,width);page.on('pageerror',err=>errors.push(err.message));
   assert.equal(await modal(page).isVisible(),false);await openByKeyboard(page);
   assert.equal(await page.locator('[data-ph-lb-caption]').innerText(),'Fictional caption');assert.equal(await page.locator('[data-ph-lb-img]').getAttribute('alt'),'Fictional artwork A');
   await checkModal(page);assert.equal(await page.evaluate(()=>document.documentElement.style.overflow),'hidden');
   await page.keyboard.press('Escape');await closed(page,'trigger');
   await openByKeyboard(page,'trigger-b');assert.equal(await page.locator('[data-ph-lb-caption]').innerText(),'Second fictional caption');assert.equal(await page.locator('[data-ph-lb-img]').getAttribute('alt'),'Fictional artwork B');
   await close(page).click();await closed(page,'trigger-b');
   await openByKeyboard(page);await page.mouse.click(2,2);await closed(page,'trigger');
   await page.close();
  }
  const touch=await browser.newContext({hasTouch:true,isMobile:true,reducedMotion:'reduce',viewport:{width:390,height:844}});await intercept(touch);
  const tp=await fixture(touch,390);await tp.locator('#trigger-b').tap();assert.equal(await modal(tp).isVisible(),true);assert.equal(await active(tp),'close');await close(tp).tap();await closed(tp,'trigger-b');
  assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);await ctx.close();await touch.close();
 }finally{await browser.close();}
});

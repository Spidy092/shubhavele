import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {transform} from 'esbuild';
import {chromium} from 'playwright';

// Test only the actual local cover-state callback and observer against an inert
// fictional text DOM. No mixed invitation script, audio, art, route or media.
const source=await readFile(new URL('../src/templates/marigold-courtyard/Invitation.astro',import.meta.url),'utf8');
const style=await readFile(new URL('../src/templates/marigold-courtyard/styles.css',import.meta.url),'utf8');
const start=source.indexOf('    let hideCoverTimer: number | undefined;');
const end=source.indexOf('      coverOpenBtn?.addEventListener',start);
assert.ok(start>=0&&end>start);
const callback=source.slice(start,end)+'    }';
const declarations=`const root=document.getElementById('root'),cover=root.querySelector('[data-mc-cover]'),mainEl=root.querySelector('#main'),scene=root.querySelector('#opening-scene'),heroOpenBtn=root.querySelector('[data-open]'),coverOpenBtn=root.querySelector('[data-mc-cover-open]'),musicFab=null,reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');`;
const code=(await transform(declarations+callback,{loader:'ts',target:'es2022'})).code;
const selectors=['body.mc-locked','html:not(.js) .mc-cover','.mc-cover','.mc-cover--open','.mc-cover--gone','.mc-hero:has([data-scene].opened) [data-open], .mc-hero [data-replay], .mc-hero [data-flip], .mc-hero [data-mc-spin]'];
const rules=selectors.map(selector=>{const index=style.indexOf('\n'+selector+' {');assert.ok(index>=0,selector);return style.slice(index,style.indexOf('}',index)+1);}).join('\n');
const autoMs=Number(source.match(/data-autoplay-ms="(\d+)"/)?.[1]);assert.equal(autoMs,3400);
const retirementMs=Number(callback.match(/},\s*(\d+)\);/)?.[1]);assert.equal(retirementMs,260);

async function fixture(ctx,{width=390,scale=100,reduced='no-preference',initialOpened=false}={}){
 const page=await ctx.newPage();await page.setViewportSize({width,height:844});await page.emulateMedia({reducedMotion:reduced});
 await page.setContent(`<!doctype html><html class="js" style="font-size:${scale}%"><style>${rules}</style><body><div id="root"><div class="mc-cover" data-mc-cover role="dialog" aria-label="Wedding invitation cover" hidden><div class="mc-cover-inner"><button data-mc-cover-open type="button" id="cover-open">Open the Invitation</button><a href="#details" data-cover-skip id="cover-skip">Skip opening</a></div></div><main id="main"><section class="mc-hero"><figure id="opening-scene" data-scene="sample" class="${initialOpened?'opened':''}"></figure><h1 id="invite-title">Fictional invitation</h1><button data-open id="hero-open">Open invitation</button></section><section id="details" tabindex="-1">Fictional date <a href="#details" id="next">Go to date</a></section></main></div><button id="outside">Other task</button></body></html>`);
 await page.addScriptTag({content:code});return page;
}
const active=page=>page.evaluate(()=>document.activeElement.id||document.activeElement.tagName);
const open=page=>page.evaluate(()=>document.getElementById('opening-scene').classList.add('opened'));
const retire=page=>page.waitForFunction(()=>document.querySelector('[data-mc-cover]').hidden,{timeout:5000});
const titleFocus=async page=>{assert.equal(await active(page),'invite-title');assert.equal(await page.locator('#invite-title').getAttribute('tabindex'),'-1');assert.equal(await page.locator('[data-open]').isVisible(),false);await page.keyboard.press('Tab');assert.equal(await active(page),'next');};

test('Marigold retiring cover restores only displaced focus, including automatic, instant and replay timing',{timeout:90000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 try{
  const ctx=await browser.newContext();const requests=[];await ctx.route('**/*',route=>{requests.push(route.request().url());return route.abort();});
  for(const width of [320,360,390])for(const scale of [100,200]){
   const page=await fixture(ctx,{width,scale});
   await page.keyboard.press('Tab');assert.equal(await active(page),'cover-open');
   if(scale===200){await page.keyboard.press('Tab');assert.equal(await active(page),'cover-skip');}
   if(width===320&&scale===100)await page.evaluate(ms=>setTimeout(()=>document.getElementById('opening-scene').classList.add('opened'),ms),autoMs);
   else await open(page);
   await page.waitForFunction(()=>document.querySelector('[data-mc-cover]').classList.contains('mc-cover--open'));
   await retire(page);console.log(`${width}/${scale} retired active=${await active(page)}`);await titleFocus(page);await page.close();
  }
  // Reduced motion: retirement is immediate and must also restore displaced Skip focus.
  const reduced=await fixture(ctx,{reduced:'reduce'});await reduced.keyboard.press('Tab');await reduced.keyboard.press('Tab');assert.equal(await active(reduced),'cover-skip');await open(reduced);await retire(reduced);await titleFocus(reduced);await reduced.close();
  // Focus already moved by the shared explicit-open/skip action or outside
  // the cover must never be stolen. This models the prior focus handoff only.
  for(const target of ['invite-title','details','outside']){
   const page=await fixture(ctx);await page.keyboard.press('Tab');
   await page.evaluate(id=>{const el=document.getElementById(id);if(id==='invite-title')el.setAttribute('tabindex','-1');el.focus();},target);
   await open(page);await retire(page);assert.equal(await active(page),target);await page.close();
  }
  // Late movement outside during the existing retirement delay is not stolen.
  const late=await fixture(ctx);await late.keyboard.press('Tab');await open(late);await late.waitForFunction(()=>document.querySelector('[data-mc-cover]').classList.contains('mc-cover--open'));
  await late.locator('#outside').focus();await retire(late);assert.equal(await active(late),'outside');await late.close();
  // Initial-open state hides the cover without inventing a focus target.
  const initial=await fixture(ctx,{initialOpened:true});await retire(initial);assert.equal(await active(initial),'BODY');assert.equal(await initial.locator('#invite-title').getAttribute('tabindex'),null);await initial.close();
  // Replay/cancel before retirement cancels the pending timer and leaves cover intact.
  const replay=await fixture(ctx);await replay.keyboard.press('Tab');await open(replay);await replay.waitForFunction(()=>document.querySelector('[data-mc-cover]').classList.contains('mc-cover--open'));
  await replay.evaluate(()=>document.getElementById('opening-scene').classList.remove('opened'));
  await replay.waitForFunction(()=>!document.querySelector('[data-mc-cover]').classList.contains('mc-cover--open'));
  await replay.waitForTimeout(retirementMs+50);assert.equal(await replay.locator('[data-mc-cover]').isVisible(),true);assert.equal(await active(replay),'cover-open');
  await open(replay);await retire(replay);await titleFocus(replay);await replay.close();
  assert.deepEqual(requests,[]);await ctx.close();
 }finally{await browser.close();}
});

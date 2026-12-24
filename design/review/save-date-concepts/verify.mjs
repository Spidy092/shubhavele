import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';import AxeBuilder from '@axe-core/playwright';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import fs from 'node:fs/promises';
const pageUrl=new URL('./index.html',import.meta.url).href;
const captureDir=process.env.STD_CONCEPT_CAPTURE_DIR;
const specs={hampi:'.ha-sun',lacquer:'.la-top-a',silk:'.si-shuttle',coffee:'.co-steam',kite:'.ki-kite-a',puppet:'.pu-curtain-left',press:'.pr-platen',cascade:'.ca-falls path'};
async function page(t,opts={}) { const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined}); t.after(()=>browser.close());const context=await browser.newContext(opts),p=await context.newPage();const network=[];p.on('request',r=>{if(!r.url().startsWith('file:')&&!r.url().startsWith('data:'))network.push(r.url())});t.after(()=>assert.deepEqual(network,[]));await p.goto(pageUrl);return p}
test('eight distinct scenes and finite named gesture animations; no autoplay or network',async t=>{
 const p=await page(t,{viewport:{width:390,height:844},reducedMotion:'no-preference'});const scenes=await p.locator('.story').all();assert.equal(scenes.length,8);
 const ids=await p.locator('[id]').evaluateAll(els=>els.map(e=>e.id));assert.equal(new Set(ids).size,ids.length);
 const names=new Set();
 for(const story of scenes){const name=await story.getAttribute('data-story');const layer=story.locator(specs[name]).first(),action=story.locator('button');assert.equal(await layer.evaluate(el=>getComputedStyle(el).animationName),'none');assert.equal(await story.locator('.inscription').evaluate(el=>getComputedStyle(el).opacity),'0');await action.click();const animation=await layer.evaluate(el=>({name:getComputedStyle(el).animationName,iterations:getComputedStyle(el).animationIterationCount,duration:getComputedStyle(el).animationDuration}));assert.notEqual(animation.name,'none',name);assert.equal(animation.iterations,'1',name);assert.notEqual(animation.duration,'0s',name);names.add(animation.name)}
 assert.equal(names.size,8);await p.waitForFunction(()=>![...document.querySelectorAll('.story')].some(el=>el.classList.contains('playing')));
 assert.equal(await p.locator('.story.revealed').count(),8);
 const first=scenes[0];await first.locator('button').click();assert.equal(await first.evaluate(el=>el.classList.contains('playing')),true);
});
test('keyboard skip, reduced-motion and complete no-script date at five viewport widths',async t=>{
 const p=await page(t,{viewport:{width:320,height:800},reducedMotion:'reduce'});if(captureDir)await fs.mkdir(captureDir,{recursive:true});
 for(const width of [320,360,390,768,1440]){
  await p.setViewportSize({width,height:844});assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
  for(const story of await p.locator('.story').all()){const name=await story.getAttribute('data-story');const action=story.locator('button');assert.ok((await action.boundingBox()).height>=44);await action.focus();await p.keyboard.press('Enter');assert.equal(await story.evaluate(el=>el.classList.contains('revealed')&&!el.classList.contains('playing')),true);assert.equal(await story.locator(specs[name]).first().evaluate(el=>getComputedStyle(el).animationName),'none');assert.equal(await story.locator('.inscription').evaluate(el=>getComputedStyle(el).opacity),'1');
   const b=await story.locator('.inscription').boundingBox(),a=await story.locator('.stage').boundingBox();assert.ok(b.x>=a.x && b.y>=a.y && b.x+b.width<=a.x+a.width+1 && b.y+b.height<=a.y+a.height+1,name);
   await story.locator('.skip').focus();await p.keyboard.press('Enter');assert.equal(await story.locator('.details').evaluate(el=>document.activeElement===el),true);
   if(captureDir&&width===390)await story.locator('.stage').screenshot({path:path.join(captureDir,name+'.png')});
  }
 }
 if(captureDir)await p.screenshot({path:path.join(captureDir,'desktop.png'),fullPage:true});
 const b=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined});t.after(()=>b.close());const nojs=await b.newPage({javaScriptEnabled:false,viewport:{width:320,height:800}});await nojs.goto(pageUrl);assert.equal(await nojs.locator('.details:visible').count(),8);assert.equal(await nojs.locator('.story .action:visible').count(),0);assert.equal(await nojs.locator('.skip:visible').count(),8);assert.equal(await nojs.locator('#compare-form [name=first]').isDisabled(),true);assert.equal(await nojs.getByRole('button',{name:'Update all story previews'}).isDisabled(),true);assert.equal(await nojs.locator('.details time[datetime="2027-04-24"]').count(),8)
});


test('visible causal scene poses, direct illustrated gesture and persistent final state',async t=>{
 const p=await page(t,{viewport:{width:390,height:844},reducedMotion:'no-preference'});
 const selected={hampi:'.ha-sun',lacquer:'.la-top-a',silk:'.si-cloth',coffee:'.co-steam',kite:'.ki-banner',puppet:'.pu-curtain-left',press:'.pr-sheet',cascade:'.ca-mist'};
 const pose=el=>{const c=getComputedStyle(el),zero=v=>v==='none'||/^0(?:px|deg)?(?: 0px)?$/.test(v)?'0':v,one=v=>v==='none'||/^1(?: 1)?$/.test(v)?'1':v;return [zero(c.translate),zero(c.rotate),one(c.scale),Math.round(Number(c.opacity)*100)/100]};
 for(const story of await p.locator('.story').all()){
  const name=await story.getAttribute('data-story'),target=story.locator(selected[name]).first();const before=await target.evaluate(pose);await story.locator('.stage').click();
  const frames=await target.evaluate((el)=>{const a=el.getAnimations()[0];if(!a)throw Error('no visible animation');a.pause();const {duration:d,delay}=a.effect.getTiming();const frame=t=>{a.currentTime=t;const c=getComputedStyle(el),zero=v=>v==='none'||/^0(?:px|deg)?(?: 0px)?$/.test(v)?'0':v,one=v=>v==='none'||/^1(?: 1)?$/.test(v)?'1':v;return [zero(c.translate),zero(c.rotate),one(c.scale),Math.round(Number(c.opacity)*100)/100]};return {start:frame(0),mid:frame(delay+d*.6),end:frame(delay+d)}});
  assert.deepEqual(frames.start,before,name+' starting pose jumps');assert.notDeepEqual(frames.mid,before,name+' no causal change');await story.locator('.skip').click();const after=await target.evaluate(pose);assert.deepEqual(after,frames.end,name+' final pose jumps after settle');assert.equal(await story.locator('.details').evaluate(e=>e===document.activeElement),true);
 }
});
test('actual personalisation of all eight, Kannada long names and legible fitting at 320/390',async t=>{
 const p=await page(t,{viewport:{width:390,height:844},reducedMotion:'reduce'});await p.locator('[name=first]').fill('ಅನನ್ಯಾ');await p.locator('[name=second]').fill('ಕಿರಣ್');await p.getByRole('button',{name:'Update all story previews'}).click();await p.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});assert.ok(await p.locator('.story:not(.date-only)').count()>=6,'short Kannada art fitting');const audit=await new AxeBuilder({page:p}).include('.compare-editor').analyze();assert.deepEqual(audit.violations.map(x=>x.id),[]);const first='ಶ್ರೀಲಕ್ಷ್ಮಿ ವೆಂಕಟಸುಬ್ರಹ್ಮಣ್ಯ ಚಂದ್ರಶೇಖರ್',second='ಶ್ರೀ ಕಿರಣ್ ಕುಮಾರ್ ಸುಬ್ರಹ್ಮಣ್ಯ';await p.locator('[name=first]').fill(first);await p.locator('[name=second]').fill(second);await p.locator('[name=date]').fill('2027-06-18');await p.locator('[name=city]').fill('ಮೈಸೂರು');await p.getByRole('button',{name:'Update all story previews'}).click();await p.getByText('All eight private tab previews updated.').waitFor();
 await p.evaluate(()=>document.fonts.ready);assert.equal(await p.evaluate(()=>document.fonts.check('16px "Noto Sans Kannada"','ಕನ್ನಡ')),true);
 for(const width of [320,390]){await p.setViewportSize({width,height:844});await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
  for(const story of await p.locator('.story').all()){await story.locator('.stage').click();assert.equal(await story.locator('[data-full-names]').textContent(),first+' & '+second);assert.equal(await story.locator('.details .city').textContent(),'ಮೈಸೂರು');assert.equal(await story.locator('.details time').getAttribute('datetime'),'2027-06-18');const fit=await story.locator('.inscription').evaluate(el=>{const n=el.querySelector('.names'),d=el.querySelector('time'),box=el.getBoundingClientRect(),nr=n.getBoundingClientRect(),dr=d.getBoundingClientRect();return {compact:getComputedStyle(n).display==='none',font:parseFloat(getComputedStyle(d).fontSize),gap:dr.top-nr.bottom,dateWithin:dr.top>=box.top-1&&dr.bottom<=box.bottom+1}});assert.ok(fit.font>=13&&fit.dateWithin);assert.ok(fit.compact||fit.gap>=3);if(captureDir&&width===390){const scene=await story.getAttribute('data-story');await story.locator('.stage').screenshot({path:path.join(captureDir,'long-'+scene+'.png')});if(scene==='hampi')await story.screenshot({path:path.join(captureDir,'long-hampi-article.png')})}}
 }
 await p.getByRole('button',{name:'Restore fictional sample'}).click();assert.equal(await p.locator('[data-full-names]').first().textContent(),'Asha & Kiran');
});

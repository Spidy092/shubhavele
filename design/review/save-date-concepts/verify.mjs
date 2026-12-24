import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import fs from 'node:fs/promises';
const pageUrl=new URL('./index.html',import.meta.url).href;
const captureDir=process.env.STD_CONCEPT_CAPTURE_DIR;
const specs={hampi:'.ha-sun',lacquer:'.la-top-a',silk:'.si-shuttle',coffee:'.co-steam',kite:'.ki-kite-a',puppet:'.pu-curtain-left',press:'.pr-platen',cascade:'.ca-falls path'};
async function page(t,opts={}) { const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined}); t.after(()=>browser.close());const p=await browser.newPage(opts);const network=[];p.on('request',r=>{if(!r.url().startsWith('file:')&&!r.url().startsWith('data:'))network.push(r.url())});t.after(()=>assert.deepEqual(network,[]));await p.goto(pageUrl);return p}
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
 const b=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined});t.after(()=>b.close());const nojs=await b.newPage({javaScriptEnabled:false,viewport:{width:320,height:800}});await nojs.goto(pageUrl);assert.equal(await nojs.locator('.details:visible').count(),8);assert.equal(await nojs.locator('.action:visible').count(),0);assert.equal(await nojs.locator('.skip:visible').count(),8);assert.equal(await nojs.locator('.details time[datetime="2027-04-24"]').count(),8)
});


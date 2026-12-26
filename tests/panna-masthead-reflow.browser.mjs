import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdir,stat} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {chromium} from '@playwright/test';

// Actual built public Panna route, served through local browser interception.
// No external request, music/media or real guest/account data.
const dist=resolve(process.env.PANNA_STATIC_DIST||'dist');
const origin='http://127.0.0.1:48912';
const path='/invitations/panna/';
const widths=[320,360,390,768,1440];
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2','.woff':'font/woff','.webp':'image/webp','.png':'image/png','.ico':'image/x-icon','.webmanifest':'application/manifest+json'};
const overlap=(a,b)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1;

test('actual Panna masthead preserves visible logo, label and programme at narrow enlarged text and keyboard use',{timeout:120000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM);
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 t.after(()=>browser.close());const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});t.after(()=>context.close());
 const forbidden=[];const missing=[];
 const intercept=async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin!==origin||req.resourceType()==='media'||url.pathname.startsWith('/audio/')){forbidden.push(req.url());return route.abort();}
  try{let file=resolve(dist,'.'+decodeURIComponent(url.pathname));if(file!==dist&&!file.startsWith(dist+sep))throw Error('outside fixture');
   if((await stat(file)).isDirectory())file=resolve(file,'index.html');
   return route.fulfill({status:200,contentType:mime[extname(file)]||'application/octet-stream',body:await readFile(file)});
  }catch{missing.push(url.pathname);return route.fulfill({status:404,body:'Not included in isolated route fixture'});}
 };
 await context.route('**/*',intercept);const page=await context.newPage();
 const capture=process.env.PANNA_MASTHEAD_CAPTURE_DIR;if(capture)await mkdir(capture,{recursive:true});const measurements=[];
 for(const width of widths){for(const scale of [100,200]){
  await page.setViewportSize({width,height:width>=768?900:844});
  const res=await page.goto(origin+path,{waitUntil:'networkidle'});assert.equal(res.status(),200);
  if(scale===200)await page.addStyleTag({content:'html{font-size:200% !important}'});
  await page.evaluate(()=>document.fonts.ready);
  const mast=page.locator('.panna-masthead');assert.equal(await mast.count(),1);
  const label=mast.locator('p');assert.match(await label.textContent(),/The Emerald Court\s*·\s*Panna/);
  assert.equal(await mast.getByRole('link',{name:'Shubhavele home'}).getAttribute('href'),'/');
  assert.equal(await mast.getByRole('link',{name:'Programme',exact:true}).getAttribute('href'),'#details');
  const geometry=await mast.evaluate(e=>{
   const rect=r=>({left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height});
   const box=n=>rect(n.getBoundingClientRect());
   const ranges=n=>{let list=[],w=document.createTreeWalker(n,NodeFilter.SHOW_TEXT);for(let x=w.nextNode();x;x=w.nextNode()){if(!x.textContent.trim())continue;const r=document.createRange();r.selectNodeContents(x);list.push(...Array.from(r.getClientRects(),rect));}return list;};
   const logo=e.querySelector('.brand-lockup'),img=logo.querySelector('img'),label=e.querySelector('p'),programme=e.querySelector('a:last-child');
   return {mast:box(e),logo:box(logo),img:box(img),loaded:img.complete&&img.naturalWidth>0,label:ranges(label),programme:box(programme),programmeText:ranges(programme),rootSize:getComputedStyle(document.documentElement).fontSize};
  });
  measurements.push({width,scale,...geometry});
  if(capture)await page.screenshot({path:resolve(capture,`panna-${width}-${scale}.png`)});
 }}
 // Native keyboard order and actual same-document programme destination.
 await page.setViewportSize({width:320,height:844});await page.goto(origin+path,{waitUntil:'networkidle'});
 const focus=[];for(let i=0;i<3;i++){await page.keyboard.press('Tab');focus.push(await page.evaluate(()=>({href:document.activeElement?.getAttribute('href'),outline:getComputedStyle(document.activeElement).outlineStyle})));}
 assert.deepEqual(focus.map(x=>x.href),['#main','/','#details']);assert.ok(focus.slice(1).every(x=>x.outline!=='none'));
 await page.keyboard.press('Enter');assert.equal(new URL(page.url()).hash,'#details');assert.ok(await page.locator('#details').isVisible());
 // Existing guest information and masthead also remain available without JS.
 const nojs=await browser.newContext({javaScriptEnabled:false,viewport:{width:320,height:844},reducedMotion:'reduce'});t.after(()=>nojs.close());await nojs.route('**/*',intercept);const nojsPage=await nojs.newPage();await nojsPage.goto(origin+path,{waitUntil:'networkidle'});
 assert.equal(await nojsPage.locator('.panna-masthead p').isVisible(),true);assert.equal(await nojsPage.locator('#details').isVisible(),true);
 assert.deepEqual(forbidden,[]);assert.ok(missing.every(p=>p.startsWith('/brand/favicon')||p==='/site.webmanifest'||p==='/brand/apple-touch-icon.png'),JSON.stringify(missing));
 // All baseline captures precede the distinguishing measured overlap assertion.
 for(const v of measurements){const label=`${v.width}px ${v.scale}% text`;assert.equal(v.loaded,true,`actual logo ${label}`);assert.ok(v.logo.width>=44&&v.logo.height>=44&&v.programme.width>=44&&v.programme.height>=44,`44px masthead targets ${label}`);
  assert.ok(v.label.length>0&&v.programmeText.length>0,`actual text rectangles ${label}`);
  for(const r of [...v.label,...v.programmeText,v.logo,v.img,v.programme])assert.ok(r.left>=v.mast.left-1&&r.right<=v.mast.right+1,`masthead content stays within bounds ${label}`);
  for(const r of v.label){assert.ok(!overlap(r,v.img),`label overlaps visible logo ${label}: ${JSON.stringify({label:r,img:v.img})}`);assert.ok(!overlap(r,v.logo),`label overlaps home link ${label}`);assert.ok(!overlap(r,v.programme),`label overlaps Programme ${label}`);}
  assert.ok(!overlap(v.logo,v.programme),`home and Programme overlap ${label}`);
 }
});

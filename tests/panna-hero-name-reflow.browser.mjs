import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdir,stat} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {chromium} from '@playwright/test';

// Actual built public Panna demo. No account, production route, external
// requests, audio/media or new assets; uses exact existing fictional names.
const dist=resolve(process.env.PANNA_STATIC_DIST||'dist');
const origin='http://127.0.0.1:48913',path='/invitations/panna/';
const widths=[320,360,390,768,1440];
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2','.woff':'font/woff','.webp':'image/webp','.png':'image/png','.ico':'image/x-icon','.webmanifest':'application/manifest+json'};

test('actual Panna hero keeps the existing fictional name words intact when usable width permits enlarged text',{timeout:120000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM);
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});t.after(()=>browser.close());
 const context=await browser.newContext({reducedMotion:'reduce'});t.after(()=>context.close());
 const forbidden=[],missing=[];
 const intercept=async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin!==origin||req.resourceType()==='media'||url.pathname.startsWith('/audio/')){forbidden.push(req.url());return route.abort();}
  try{let file=resolve(dist,'.'+decodeURIComponent(url.pathname));if(file!==dist&&!file.startsWith(dist+sep))throw Error('outside fixture');
   if((await stat(file)).isDirectory())file=resolve(file,'index.html');
   return route.fulfill({status:200,contentType:mime[extname(file)]||'application/octet-stream',body:await readFile(file)});
  }catch{missing.push(url.pathname);return route.fulfill({status:404,body:'Not included in isolated route fixture'});}
 };
 await context.route('**/*',intercept);const page=await context.newPage();
 const capture=process.env.PANNA_HERO_CAPTURE_DIR;if(capture)await mkdir(capture,{recursive:true});const measured=[];
 for(const width of widths){for(const scale of [100,200]){
  await page.setViewportSize({width,height:width>=768?900:844});
  const res=await page.goto(origin+path,{waitUntil:'networkidle'});assert.equal(res.status(),200);
  if(scale===200)await page.addStyleTag({content:'html{font-size:200% !important}'});
  await page.evaluate(()=>document.fonts.ready);
  const inner=page.locator('.panna-hero-inner');assert.equal(await inner.count(),1);
  const m=await inner.evaluate(e=>{
   const h=e.querySelector('h1'),intro=e.querySelector('.panna-intro'),art=e.querySelector('.panna-keepsake'),img=art.querySelector('img');
   const rect=r=>({left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height});
   const words=[];for(const span of h.querySelectorAll(':scope > span')){
    const node=span.firstChild;
    for(const word of node.textContent.matchAll(/\S+/g)){const range=document.createRange();range.setStart(node,word.index);range.setEnd(node,word.index+word[0].length);words.push({word:word[0],rects:[...range.getClientRects()].map(rect)});}
   }
   return {words,inner:rect(e.getBoundingClientRect()),intro:rect(intro.getBoundingClientRect()),art:rect(art.getBoundingClientRect()),fontSize:getComputedStyle(h).fontSize,loaded:img.complete&&img.naturalWidth>0,rootSize:getComputedStyle(document.documentElement).fontSize};
  });
  measured.push({width,scale,...m});
  if(capture)await page.screenshot({path:resolve(capture,`hero-${width}-${scale}.png`)});
 }}
 // Existing native sequential keyboard navigation to the actual programme.
 await page.setViewportSize({width:768,height:900});await page.goto(origin+path,{waitUntil:'networkidle'});await page.addStyleTag({content:'html{font-size:200% !important}'});
 const focus=[];for(let i=0;i<3;i++){await page.keyboard.press('Tab');focus.push(await page.evaluate(()=>({href:document.activeElement?.getAttribute('href'),outline:getComputedStyle(document.activeElement).outlineStyle})));}
 assert.deepEqual(focus.map(x=>x.href),['#main','/','#details']);assert.ok(focus.slice(1).every(x=>x.outline!=='none'));
 await page.keyboard.press('Enter');assert.equal(new URL(page.url()).hash,'#details');assert.equal(await page.locator('#details').isVisible(),true);
 const nojs=await browser.newContext({javaScriptEnabled:false,viewport:{width:768,height:900},reducedMotion:'reduce'});t.after(()=>nojs.close());await nojs.route('**/*',intercept);const nojsPage=await nojs.newPage();await nojsPage.goto(origin+path,{waitUntil:'networkidle'});
 assert.equal(await nojsPage.locator('.panna h1').isVisible(),true);assert.equal(await nojsPage.locator('#details').isVisible(),true);
 assert.deepEqual(forbidden,[]);assert.ok(missing.every(p=>p.startsWith('/brand/favicon')||p==='/site.webmanifest'||p==='/brand/apple-touch-icon.png'),JSON.stringify(missing));
 // Distinguishing actual Range evidence, after all baseline screenshots.
 for(const m of measured){const label=`${m.width}px ${m.scale}% text`;assert.equal(m.loaded,true,`existing hero art ${label}`);
  assert.deepEqual(m.words.map(w=>w.word),['Rudra','Pratap','Singh','Vaidehi','Chauhan']);
  for(const w of m.words){assert.equal(w.rects.length,1,`avoidable midword wrap ${w.word} ${label}: ${JSON.stringify(w.rects)}`);for(const r of w.rects)assert.ok(r.left>=m.inner.left-1&&r.right<=m.inner.right+1,`visible name text within hero ${label}`);}
  if(m.width===768&&m.scale===200){assert.ok(m.intro.width>=m.inner.width*.95,`enlarged tablet intro uses the available width ${label}`);assert.ok(m.art.top>=m.intro.bottom-1,`art follows named content in the reflowed layout ${label}`);}
  if((m.width===768&&m.scale===100)||m.width===1440){assert.ok(m.intro.width<m.inner.width*.6&&m.art.left>=m.intro.right-1,`existing two-column layout retained ${label}`);}
  if(m.width<=390){assert.ok(m.intro.width>=m.inner.width*.95&&m.art.bottom<=m.intro.top+1,`existing mobile art-first flow retained ${label}`);}
 }
});

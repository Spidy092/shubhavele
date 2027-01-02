import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

// Verify the actual literal requirements indicator and introductory copy,
// outside the previously checked card, in a blank inert document. No setup
// script, account, control, QR/secret, protected route, or action.
const source=readFileSync(new URL('../src/pages/app/operator-mfa/index.astro',import.meta.url),'utf8');
const css=readFileSync(new URL('../public/app/operator-mfa.css',import.meta.url),'utf8');
const intro=source.match(/<p class="intro">[^<]+<\/p>/)?.[0];
const steps=source.match(/<ol class="steps" aria-label="Admin access requirements">[\s\S]*?<\/ol>/)?.[0];
const heading=source.match(/<h1>[^<]+<\/h1>/)?.[0];
assert.ok(intro&&steps&&heading);
assert.doesNotMatch(css,/@import|url\s*\(|<\/style|<script/i);
assert.doesNotMatch(intro+steps+heading,/<(?:script|form|input|button|a|img|canvas|iframe|output)\b/i);
const html='<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><main id="operator-main" tabindex="-1">'+heading+intro+steps+'</main></body></html>';
const labels=['Verified account','Authenticator','Approved permission'];
test('actual security requirements indicator keeps every label in its own cell at mobile enlarged text and desktop',{timeout:90000},async()=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use existing designated Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 const measured=[];
 try{
  for(const width of [320,390,1440])for(const scale of [100,200]){
   const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'}),requests=[],errors=[];
   await context.route('**/*',route=>{requests.push(route.request().url());return route.abort()});
   try{
    const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.setContent(html);
    if(scale===200)await page.addStyleTag({content:'html{font-size:200% !important}'});
    assert.equal(await page.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).fontSize)),16*scale/100);
    const list=page.getByRole('list',{name:'Admin access requirements',exact:true});
    assert.equal(await list.count(),1);assert.equal(await list.isVisible(),true);
    assert.deepEqual(await list.getByRole('listitem').allTextContents(),labels);
    assert.equal(await list.locator('li[aria-current="step"]').count(),1);
    assert.equal(await list.locator('li[aria-current="step"]').textContent(),'Authenticator');
    const geometry=await list.evaluate(el=>{
     const box=r=>({left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height});
     const listRect=box(el.getBoundingClientRect());
     const cells=[...el.querySelectorAll(':scope > li')].map(li=>{
      const cell=box(li.getBoundingClientRect()),range=document.createRange();range.selectNodeContents(li);
      const lines=[...range.getClientRects()].map(box).filter(r=>r.width>0&&r.height>0);
      return {label:li.textContent,cell,lines,scrollWidth:li.scrollWidth,clientWidth:li.clientWidth,computedFontSize:getComputedStyle(li).fontSize,
       contained:lines.length>0&&lines.every(line=>line.left>=cell.left-1&&line.right<=cell.right+1&&line.top>=cell.top-1&&line.bottom<=cell.bottom+1)};
     });
     const overlaps=[];
     for(let i=0;i<cells.length;i++)for(let j=i+1;j<cells.length;j++)for(const a of cells[i].lines)for(const b of cells[j].lines){
      if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)
       overlaps.push([cells[i].label,cells[j].label,a,b]);
     }
     return {rootWidth:document.documentElement.scrollWidth,viewport:innerWidth,listRect,cells,overlaps};
    });
    const record={width,scale,...geometry};measured.push(record);
    console.log('MFA requirements indicator layout '+JSON.stringify(record));
    assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
   }finally{await context.close()}
  }
 }finally{await browser.close()}
 // Capture every requested case, including the desktop control, before any
 // distinguishing geometry failure. Never weaken these containment checks.
 assert.equal(measured.length,6);
 for(const m of measured){
  const label=m.width+'px / '+m.scale+'%';
  assert.ok(m.rootWidth<=m.viewport+1,'document overflow: '+label);
  assert.ok(m.listRect.left>=-1&&m.listRect.right<=m.viewport+1,'list overflow: '+label);
  assert.equal(m.cells.length,3);
  for(const c of m.cells){
   assert.ok(c.cell.width>0&&c.cell.height>0&&c.cell.left>=m.listRect.left-1&&c.cell.right<=m.listRect.right+1,'cell outside list: '+label+' '+c.label);
   assert.equal(c.contained,true,'label leaves own cell: '+label+' '+c.label+' '+JSON.stringify(c));
   assert.ok(c.scrollWidth<=c.clientWidth+1,'cell intrinsic overflow: '+label+' '+c.label);
  }
  assert.deepEqual(m.overlaps,[],'labels overlap: '+label);
 }
});

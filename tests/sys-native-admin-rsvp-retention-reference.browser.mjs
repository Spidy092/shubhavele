import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

// Mount only the actual passive Admin policy reference and its own CSS in a
// blank document. No application route, authenticated data, Save, API or
// protected settings operation is run.
const source=readFileSync(new URL('../workers/application/admin-customer-settings.mjs',import.meta.url),'utf8');
const reference=source.match(/<section id="invitation-access-reference" aria-labelledby="invitation-access-heading">[\s\S]*?<\/section>/)?.[0];
const css=source.match(/<title>Customer settings<\/title><style>([\s\S]*?)<\/style>/)?.[1]?.replace(/\$\{heading\.style\.(wordBreak|overflowWrap|hyphens)\}/g,(_,k)=>({wordBreak:'normal',overflowWrap:'normal',hyphens:'none'}[k]));
assert.ok(reference&&css);
assert.doesNotMatch(css,/@import|url\s*\(|\$\{|<\/style|<script/i);
assert.doesNotMatch(reference,/<(?:script|iframe|img|link|style)\b|\$\{/i);
const heading='Invitation preview and publishing rules';
const approved='RSVP is off by default. The invitation owner must explicitly opt in. The approved RSVP response retention default is during active hosting plus up to 30 days of recovery, editable by Super Admin, with earlier removal on request. This reference does not confirm current configuration, availability or recovery.';
const html='<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><main>'+reference+'</main></body></html>';
for(const width of [320,1440])test('native read-only RSVP policy reference at '+width+'px, ordinary and enlarged text',{timeout:90000},async()=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use existing designated Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 try{
  for(const scale of [100,200]){
   const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'}),requests=[],errors=[];
   await context.route('**/*',route=>{requests.push(route.request().url());return route.abort()});
   try{
    const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.setContent(html);
    if(scale===200)await page.addStyleTag({content:'html{font-size:200% !important}'});
    assert.equal(await page.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).fontSize)),16*scale/100);
    const region=page.getByRole('region',{name:heading,exact:true});
    assert.equal(await region.count(),1);assert.equal(await region.isVisible(),true);
    assert.equal(await region.getAttribute('id'),'invitation-access-reference');
    assert.equal(await region.getByRole('heading',{name:heading,exact:true}).count(),1);
    assert.deepEqual(await region.locator('dl > dt').allTextContents(),['Private preview','Shared previews','Public invitation','RSVP retention']);
    assert.equal(await region.locator('dl > dd').count(),4);
    const policy=region.locator('dl > dd').last();
    assert.equal(await policy.textContent(),approved);assert.equal(await policy.isVisible(),true);
    assert.equal(await region.getByText('Read-only policy reference, not current feature availability.',{exact:true}).count(),1);
    assert.equal(await region.locator('a,button,input,select,textarea,form,[tabindex],[contenteditable],[role="button"],[role="link"]').count(),0);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    // Scroll is expected at enlarged text. Nothing may clip otherwise visible
    // policy text or extend horizontally outside the actual reference panel.
    const layout=await region.evaluate(el=>{
     const panel=el.getBoundingClientRect();
     return {panelFits:panel.left>=-1&&panel.right<=innerWidth+1,unclipped:el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1,
      rows:Array.from(el.querySelectorAll('h2,p,dt,dd')).map(row=>{
       const range=document.createRange();range.selectNodeContents(row);
       return {visible:row.getBoundingClientRect().height>0,linesFit:Array.from(range.getClientRects()).every(rect=>rect.left>=panel.left-1&&rect.right<=panel.right+1)};
      })};
    });
    assert.equal(layout.panelFits,true);assert.equal(layout.unclipped,true);
    assert.ok(layout.rows.length>=10&&layout.rows.every(row=>row.visible&&row.linesFit),JSON.stringify(layout));
    assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
   }finally{await context.close()}
  }
 }finally{await browser.close()}
});

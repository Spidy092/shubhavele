import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium} from '@playwright/test';

// Ordinary guest route only; current native Delivery module with one
// controlled fictional storage read failure. No app/auth/provider, access
// settings, publication command, media or external resources.
const root=fileURLToPath(new URL('../',import.meta.url));
const origin='https://guest-fallback.example.invalid';
const publicId='fictional-guest-retry-01',missingId='fictional-guest-missing-01';
const livePath='/i/'+publicId+'/',missingPath='/i/'+missingId+'/';
const key='live/'+publicId+'/index.html',missingKey='live/'+missingId+'/index.html';
const body='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Fictional invitation</title><main><h1>Fictional celebration</h1><p>Fictional venue</p></main></html>';
const browserAccept='text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';
const wrapper=String.raw`
import delivery from './delivery.mjs';
export default {fetch(request,env){
 const observed={async get(name){
  const acknowledgement=await env.OBSERVE.fetch('https://observe.fixture.invalid/read',{method:'POST',
    headers:{'content-type':'application/json'},body:JSON.stringify({mode:env.FIXTURE_MODE,name})});
  if(acknowledgement.status!==204)throw Error('Fixture read observer failed');
  // Only the exact selected ordinary synthetic key faults; missing is
  // always real native R2, never mistaken for a transient error.
  if(env.FIXTURE_MODE==='transient'&&name==='live/fictional-guest-retry-01/index.html')throw Error('Fictional controlled read failure');
  return env.PUBLISHED_HTML.get(name);
 }};
 return delivery.fetch(request,{PUBLISHED_HTML:observed});
}};`;
test('ordinary native guest browser receives distinct recoverable 503, and explicit reload reaches the same immutable invitation',{timeout:90000},async t=>{
 const source=await readFile(resolve(root,'workers/delivery/index.mjs'),'utf8');
 const reads=[],outside=[],unexpected=[],errors=[];let runtime,browser;
 t.after(async()=>{try{await browser?.close();}finally{await runtime?.dispose();assert.deepEqual(outside,[]);}});
 function observed(req){
  if(req.method!=='POST'||new URL(req.url).pathname!=='/read')throw Error('Unexpected fixture observation');
  return req.json().then(value=>{
   assert.ok(['transient','normal'].includes(value.mode));assert.ok([key,missingKey].includes(value.name));
   reads.push(value);return new Response(null,{status:204});
  });
 }
 const worker=(name,mode)=>({name,compatibilityDate:'2026-12-10',modules:[
   {type:'ESModule',path:'wrapper.mjs',contents:wrapper},
   {type:'ESModule',path:'delivery.mjs',contents:source}],
   bindings:{FIXTURE_MODE:mode},r2Buckets:{PUBLISHED_HTML:'fictional-guest-fallback-only'},
   serviceBindings:{OBSERVE:observed},outboundService:'deny'});
 runtime=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  worker('guest-transient','transient'),worker('guest-normal','normal'),
  {name:'deny',compatibilityDate:'2026-12-10',modules:true,
   script:'export default {fetch(r,e){return e.RECORD.fetch(r)}}',
   serviceBindings:{RECORD(r){outside.push(new URL(r.url).origin);return new Response(null,{status:502});}}}
 ]}));
 const transient=await runtime.getWorker('guest-transient'),normal=await runtime.getWorker('guest-normal');
 const bucket=await runtime.getR2Bucket('PUBLISHED_HTML','guest-normal');
 // Sole inert immutable fictional guest object, not a publication workflow or
 // real record. The fault never touches it; recovery does an actual native R2 read.
 const seeded=await bucket.put(key,body,{customMetadata:{kind:'live',publicId,generation:'1'},httpMetadata:{contentType:'text/html; charset=utf-8'}});
 assert.ok(seeded);
 const snapshot=async()=>{
  const listing=await bucket.list();assert.equal(listing.truncated,false);
  assert.deepEqual(listing.objects.map(x=>x.key),[key]);
  const o=await bucket.get(key);assert.ok(o);
  return {key:o.key,version:o.version,etag:o.etag,size:o.size,metadata:o.customMetadata,http:o.httpMetadata,body:await o.text()};
 };
 const immutable=await snapshot();assert.equal(immutable.body,body);
 const fetchRead=async(which,pathname,method,accept)=>{
  const before=reads.length;
  const response=await which.fetch(origin+pathname,{method,headers:accept===undefined?{}:{Accept:accept}});
  assert.equal(reads.length,before+1);
  assert.deepEqual(reads.at(-1),{mode:which===transient?'transient':'normal',name:pathname===livePath?key:missingKey});
  return response;
 };
 const generic=(r,status,retry)=>{
  assert.equal(r.status,status);assert.equal(r.headers.get('cache-control'),'no-store, max-age=0');
  assert.equal(r.headers.get('x-content-type-options'),'nosniff');
  assert.equal(r.headers.get('retry-after'),retry);
  assert.equal(r.headers.get('etag'),null);assert.equal(r.headers.get('location'),null);
 };
 // Preserve exact historic 503 plaintext for non-browser clients and all 404
 // behavior, including GET/HEAD. Collect HTML-specific baseline observations
 // without early assertion so native recovery proof is not skipped on red.
 for(const accept of [undefined,'*/*','text/plain','text/html;q=0,*/*;q=1']){
  const r=await fetchRead(transient,livePath,'GET',accept);generic(r,503,'30');
  assert.equal(r.headers.get('content-type'),'text/plain; charset=utf-8');
  assert.equal(await r.text(),'Invitation temporarily unavailable.');
  const head=await fetchRead(transient,livePath,'HEAD',accept);generic(head,503,'30');
  assert.equal(head.headers.get('content-type'),r.headers.get('content-type'));assert.equal(await head.text(),'');
 }
 const plain404=await fetchRead(transient,missingPath,'GET',undefined);generic(plain404,404,null);
 assert.equal(plain404.headers.get('content-type'),'text/plain; charset=utf-8');assert.equal(await plain404.text(),'Invitation not found.');
 const html404=await fetchRead(normal,missingPath,'GET',browserAccept);generic(html404,404,null);
 assert.equal(html404.headers.get('content-type'),'text/html; charset=utf-8');
 const missing=await html404.text();
 assert.match(missing,/<h1>Invitation not found\.<\/h1>/);
 assert.match(missing,/Please check the invitation link or ask the person who invited you for the correct link\./);
 assert.doesNotMatch(missing,/fictional-guest-missing-01|<script\b|<img\b|<a\b|<form\b/);
 const head404=await fetchRead(transient,missingPath,'HEAD',browserAccept);generic(head404,404,null);
 assert.equal(head404.headers.get('content-type'),'text/html; charset=utf-8');assert.equal(await head404.text(),'');
 const unavailable=await fetchRead(transient,livePath,'GET',browserAccept);generic(unavailable,503,'30');
 const unavailableType=unavailable.headers.get('content-type'),unavailableBody=await unavailable.text();
 const unavailableHead=await fetchRead(transient,livePath,'HEAD',browserAccept);generic(unavailableHead,503,'30');
 assert.equal(unavailableHead.headers.get('content-type'),unavailableType);assert.equal(await unavailableHead.text(),'');
 // Fixture browser network is intercepted and directly served real Worker
 // responses. No network, scripts, storage use, external asset or media fetch.
 const executablePath=process.env.LOCAL_CHROMIUM||process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
 browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{}),
  args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--blink-settings=defaultFontSize=32']});
 const browserResults=[];
 for(const width of [320,390]){
  const context=await browser.newContext({viewport:{width,height:844},javaScriptEnabled:false,serviceWorkers:'block',reducedMotion:'reduce'});
  try{
   let which=transient,requests=0;
   await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!==origin||url.pathname!==livePath||url.search||req.method()!=='GET'){
     unexpected.push(req.method()+' '+url.origin+url.pathname);return route.abort();
    }
    requests++;
    const accept=req.headers()['accept'];
    assert.equal(typeof accept,'string');
    assert.ok(accept.split(',').some(part=>{
     const [type,...params]=part.trim().toLowerCase().split(';').map(token=>token.trim());
     const weights=params.filter(token=>/^q\s*=/.test(token));
     return type==='text/html'&&(weights.length===0||(weights.length===1&&Number(weights[0].split('=')[1])>0));
    }), 'actual browser navigation must explicitly prefer HTML');
    const actual=await fetchRead(which,livePath,'GET',accept);
    await route.fulfill({status:actual.status,headers:Object.fromEntries(actual.headers),body:Buffer.from(await actual.arrayBuffer())});
   });
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   let r=await page.goto(origin+livePath,{waitUntil:'load'});assert.equal(r.status(),503);
   assert.equal(r.headers()['retry-after'],'30');assert.equal(r.headers()['cache-control'],'no-store, max-age=0');
   assert.equal(requests,1);
   const semantic=await page.evaluate(()=>{
    const main=document.querySelector('main'),heading=document.querySelector('main h1'),text=main?.textContent?.replace(/\s+/g,' ').trim()??'';
    const boxes=[];
    if(main){
     const walker=document.createTreeWalker(main,NodeFilter.SHOW_TEXT);
     for(let node=walker.nextNode();node;node=walker.nextNode()){
      if(!node.textContent?.trim())continue;
      const range=document.createRange();range.selectNodeContents(node);
      for(const r of range.getClientRects())boxes.push({left:r.left,right:r.right,top:r.top,bottom:r.bottom});
     }
    }
    return {lang:document.documentElement.lang,rootFont:getComputedStyle(document.documentElement).fontSize,
     documentWidth:document.documentElement.scrollWidth,mainCount:document.querySelectorAll('main').length,
     headingCount:document.querySelectorAll('main h1').length,heading:heading?.textContent??'',text,boxes,
     robots:document.querySelector('meta[name="robots"]')?.getAttribute('content')??'',
     activeResources:document.querySelectorAll('script,img,link,form,a,iframe,audio,video').length};
   });
   browserResults.push({width,semantic});
   // User's deliberate reload only: exact same URL, actual native ordinary
   // read against restored R2, no synthetic HTML substitution.
   which=normal;
   r=await page.reload({waitUntil:'load'});assert.equal(r.status(),200);
   assert.equal(page.url(),origin+livePath);assert.equal(requests,2);
   assert.equal(await r.text(),body);
   assert.equal(await page.getByRole('heading',{name:'Fictional celebration',exact:true}).count(),1);
   assert.equal(r.headers()['cache-control'],'public, no-cache, max-age=0, must-revalidate');
   assert.ok(r.headers()['etag']);assert.equal(r.headers()['retry-after'],undefined);
  }finally{await context.close();}
 }
 assert.deepEqual(await snapshot(),immutable,'the immutable fictional snapshot was not changed by failure or reload');
 assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
 t.diagnostic('GUEST_TRANSIENT_BROWSER '+JSON.stringify({unavailableType,bodyIsPlain:unavailableBody==='Invitation temporarily unavailable.',browserResults,reads:reads.length}));
 // Only remaining assertions are the proposed semantic Retry guidance. On
 // the existing plaintext fallback they fail after all native controls above.
 assert.equal(unavailableType,'text/html; charset=utf-8','explicit browser HTML preference must get readable transient retry guidance');
 assert.match(unavailableBody,/^<!doctype html>/i);
 assert.doesNotMatch(unavailableBody,/fictional-guest-retry-01|live\/|<script\b|<img\b|<form\b|<a\b|<link\b|https?:|url\(/i);
 for(const {width,semantic:s} of browserResults){
  assert.equal(s.lang,'en');assert.equal(s.rootFont,'32px','genuine native default 32px required');
  assert.equal(s.documentWidth,width);assert.equal(s.mainCount,1);assert.equal(s.headingCount,1);
  assert.equal(s.heading,'Invitation temporarily unavailable.');
  assert.match(s.text,/reload this page/i);
  assert.match(s.robots,/\bnoindex\b/i);assert.equal(s.activeResources,0);
  assert.ok(s.boxes.length>0);
  for(const rect of s.boxes)assert.ok(rect.left>=-0.5&&rect.right<=width+0.5&&rect.top>=-0.5&&rect.bottom<=844.5,JSON.stringify({width,rect}));
 }
});
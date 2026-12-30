import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {createLocalPublicOfferJournalStore as create} from '../tools/rehearsal/public-invitation-offer-d1-journal.mjs';
import {readLocalCurrentInvitationOffer as current} from '../tools/rehearsal/public-invitation-offer-current-read.mjs';

const offer='fixture-invitation',other='other-fixture';
const gate={APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_PUBLIC_OFFER_JOURNAL_D1:'enabled'};
const unavailable={publicInvitationOffer:{state:'unavailable'}};
const op=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const terms={currency:'INR',sellingAmountPaisa:17239,referenceAmountPaisa:28613,hostingCalendarMonths:12,hostingStartBasis:'first-successful-publication',advertisedTotalTaxInclusive:true};
const publish=(expectedVersion,n,patch={})=>({action:'publish',expectedVersion,operationId:op(n),terms:{...terms,...patch}});
const withdraw=(expectedVersion,n)=>({action:'withdraw',expectedVersion,operationId:op(n)});
const result=(version,patch={})=>({publicInvitationOffer:{state:'available',offerId:offer,version,...terms,...patch}});
async function ddl(db){
 let buf='',trigger=false;
 for(const line of (await fs.readFile('tools/rehearsal/migrations/public-invitation-offer-journal.local.sql','utf8')).split(/\r?\n/)){
  if(!line.trim()||line.trim().startsWith('--'))continue;buf+=line+'\n';
  if(/CREATE TRIGGER/i.test(line))trigger=true;
  if((trigger&&/\bEND;\s*$/i.test(line))||(!trigger&&/;\s*$/.test(line))){await db.prepare(buf.trim()).run();buf='';trigger=false;}
 }
 assert.equal(buf.trim(),'');
}


for(const width of [320,390,1280])test('disposable actual #694 reader mounted display '+width+'px',{timeout:120000},async t=>{
 const entry=`import {readLocalCurrentInvitationOffer as current} from './tools/rehearsal/public-invitation-offer-current-read.mjs';
 export default {async fetch(request,env){
  if(request.method!=='GET'&&request.method!=='HEAD')return new Response(null,{status:405});
  // Server-fixture mapping fixed at composition; query, body, host and path do not choose the offer.
  const body=await current(env,'fixture-invitation');
  return new Response(request.method==='HEAD'?null:JSON.stringify(body),{headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }};`;
 const paths=['tools/rehearsal/public-invitation-offer-current-read.mjs','tools/rehearsal/public-invitation-offer-d1-journal.mjs','tools/rehearsal/public-invitation-offer-journal.mjs','tools/rehearsal/public-invitation-offer-projection.mjs','workers/application/public-invitation-offer-response.mjs'];
 const modules=[{type:'ESModule',path:'fixture.mjs',contents:entry},...await Promise.all(paths.map(async path=>({type:'ESModule',path,contents:await fs.readFile(path,'utf8')})))];
 const spec=(name,bindings,d1)=>({name,modules,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],bindings,d1Databases:d1});
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'writer',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:'fictional-public-journal'}},
  spec('reader',gate,{PUBLIC_OFFER_JOURNAL:'fictional-public-journal',DB:'fictional-distinct-application'}),
 ]}));t.after(()=>mf.dispose());
 const writerDB=await mf.getD1Database('DB','writer'),privateDB=await mf.getD1Database('DB','reader');
 const reader=await mf.getWorker('reader');
 await privateDB.prepare('CREATE TABLE fictional_private_marker(value TEXT)').run();
 await privateDB.prepare("INSERT INTO fictional_private_marker(value) VALUES('fictional-private-marker')").run();
 const privateRows=()=>privateDB.prepare('SELECT value FROM fictional_private_marker').all();
 const beforePrivate=(await privateRows()).results;
 const writer=create({...gate,DB:writerDB});assert.ok(writer);

 const rows=async()=>(await writerDB.prepare('SELECT * FROM local_public_offer_journal ORDER BY offer_id,version').all()).results;
 await ddl(writerDB);
 // Test-only browser mount, deliberately not the application or a product route.
 const origin='https://offer.fixture.invalid';
 const html='<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><main aria-label="Disposable offer presentation fixture"><p id="status" role="status">Invitation offer unavailable.</p><dl id="values" hidden><dt>Selling price</dt><dd id="selling"></dd><dt id="reference-label">Reference price</dt><dd id="reference"></dd><dt>Hosting</dt><dd id="term"></dd><dt>Tax</dt><dd id="tax"></dd></dl><button id="refresh">Read fixture offer</button></main><style>body{margin:.5rem;font:1rem/1.4 sans-serif}main{overflow-wrap:anywhere}button{font:inherit}</style><script type="module" src="/fixture.js"></script>';
 const module=String.raw`
 import {presentCustomerPublicOffer} from '/presenter.js';
 import {formatPublicOfferAmountPaisa} from '/formatter.js';
 const el=id=>document.getElementById(id);
 const clear=status=>{el('status').textContent=status;el('values').hidden=true;for(const id of ['selling','reference','term','tax'])el(id).textContent='';el('reference-label').hidden=true;el('reference').hidden=true;};
 async function refresh(){
  el('refresh').disabled=true;clear('Checking fixture offer…');
  try{
   const r=await fetch('/offer',{cache:'no-store'});if(!r.ok)throw Error('unavailable');
   const data=await r.json(),view=presentCustomerPublicOffer(data?.publicInvitationOffer,formatPublicOfferAmountPaisa);
   if(view.state!=='available'){clear('Invitation offer unavailable.');return;}
   el('selling').textContent=view.selling;el('reference').textContent=view.reference??'';
   el('reference-label').hidden=view.reference===null;el('reference').hidden=view.reference===null;
   el('term').textContent=view.term;el('tax').textContent=view.tax;
   el('values').hidden=false;el('status').textContent='Fixture offer read.';
  }catch{clear('Invitation offer unavailable.');}finally{el('refresh').disabled=false;}
 }
 el('refresh').addEventListener('click',refresh);void refresh();
`;
 const presenter=await fs.readFile('public/app/customer-public-offer.js','utf8'),formatter=await fs.readFile('tools/rehearsal/public-invitation-offer-minor-units.mjs','utf8');
 const browser=await chromium.launch({headless:true,args:['--mute-audio','--blink-settings=defaultFontSize='+(width<500?32:16)]});t.after(()=>browser.close());
 const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});t.after(()=>ctx.close());
 const page=await ctx.newPage(),outside=[],mutations=[],unknown=[],errors=[],reads=[];
 page.on('pageerror',e=>errors.push(e.message));
 let mode='actual',release,held;
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(req.method()!=='GET'){mutations.push(req.method()+' '+u.pathname);return route.abort();}
  if(u.search){unknown.push(u.pathname+u.search);return route.abort();}
  const p=u.pathname;
  if(p==='/')return route.fulfill({body:html,contentType:'text/html; charset=utf-8'});
  if(p==='/fixture.js'||p==='/presenter.js'||p==='/formatter.js')return route.fulfill({body:p==='/fixture.js'?module:p==='/presenter.js'?presenter:formatter,contentType:'text/javascript; charset=utf-8'});
  if(p!=='/offer'){unknown.push(p);return route.abort();}
  const requestMode=mode;
  const response=await reader.fetch('https://fixture.invalid/offer');
  assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');
  const actual=await response.json();reads.push({mode:requestMode,state:actual.publicInvitationOffer.state,version:actual.publicInvitationOffer.version??null});
  if(requestMode==='held')await held;
  if(requestMode==='failed')return route.fulfill({status:503,body:'Unavailable',headers:{'Cache-Control':'no-store'}});
  const body=requestMode==='missing'?{}:requestMode==='malformed'?{publicInvitationOffer:{...actual.publicInvitationOffer,unexpected:true}}:actual;
  return route.fulfill({status:200,body:JSON.stringify(body),contentType:'application/json; charset=utf-8',headers:{'Cache-Control':'no-store'}});
 });
 await page.goto(origin+'/',{waitUntil:'load'});
 const status=page.locator('#status'),values=page.locator('#values'),refresh=page.locator('#refresh');
 const empty=async()=>{await expect(status).toHaveText('Invitation offer unavailable.');await expect(values).toBeHidden();for(const id of ['selling','reference','term','tax'])await expect(page.locator('#'+id)).toHaveText('');};
 const inspect=async(selling,reference)=>{
  await expect(status).toHaveText('Fixture offer read.');await expect(values).toBeVisible();
  await expect(page.locator('#selling')).toHaveText(selling);
  await expect(page.locator('#reference')).toHaveText(reference??'');
  if(reference===null){await expect(page.locator('#reference')).toBeHidden();await expect(page.locator('#reference-label')).toBeHidden();}else await expect(page.locator('#reference')).toBeVisible();
  await expect(page.locator('#term')).toHaveText('12 calendar months from first successful publication');await expect(page.locator('#tax')).toHaveText('Tax included.');
  assert.doesNotMatch(await page.locator('main').innerText(),/fixture-invitation|checkoutEnabled|operation_id|fingerprint/);
  const bounds=await values.evaluate(e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width};});
  assert.ok(bounds.width>0&&bounds.left>=-1&&bounds.right<=width+1);
 };
 const refreshRead=async()=>{await expect(refresh).toBeEnabled();await refresh.click();await expect(refresh).toBeEnabled();};
 await empty();
 const first=publish(0,2);assert.deepEqual(await writer.apply(offer,first),{ok:true,receipt:{version:1,state:'published',replayed:false}});
 await refreshRead();await inspect('₹172.39','₹286.13');
 const second=publish(1,3,{sellingAmountPaisa:19579,referenceAmountPaisa:19579});assert.deepEqual(await writer.apply(offer,second),{ok:true,receipt:{version:2,state:'published',replayed:false}});
 await refreshRead();await inspect('₹195.79',null);
 assert.deepEqual(await writer.apply(offer,first),{ok:true,receipt:{version:1,state:'published',replayed:true}});
 await refreshRead();await inspect('₹195.79',null);
 const third=withdraw(2,4);assert.deepEqual(await writer.apply(offer,third),{ok:true,receipt:{version:3,state:'withdrawn',replayed:false}});
 await refreshRead();await empty();
 assert.deepEqual(await writer.apply(offer,first),{ok:true,receipt:{version:1,state:'published',replayed:true}});
 await refreshRead();await empty();
 const fourth=publish(3,5,{sellingAmountPaisa:20591,referenceAmountPaisa:null});assert.deepEqual(await writer.apply(offer,fourth),{ok:true,receipt:{version:4,state:'published',replayed:false}});
 await refreshRead();await inspect('₹205.91',null);
 const final=await rows();
 for(const fault of ['missing','malformed','failed']){mode=fault;await refreshRead();await empty();mode='actual';await refreshRead();await inspect('₹205.91',null);}
 mode='held';held=new Promise(resolve=>{release=resolve;});
 try{await refresh.click();await expect(status).toHaveText('Checking fixture offer…');await expect(values).toBeHidden();await expect(page.locator('#selling')).toHaveText('');}finally{release();}
 await inspect('₹205.91',null);await expect(refresh).toBeEnabled();
 assert.deepEqual(await rows(),final);assert.deepEqual((await privateRows()).results,beforePrivate);
 assert.equal(await page.locator('button').count(),1);assert.equal(await page.locator('a,form').count(),0);
 assert.deepEqual(outside,[]);assert.deepEqual(mutations,[]);assert.deepEqual(unknown,[]);assert.deepEqual(errors,[]);
 t.diagnostic(JSON.stringify({width,reads,outside,mutations,unknown,errors,localJournalUnchanged:true,privateRowsUnchanged:true,productMount:false}));
});

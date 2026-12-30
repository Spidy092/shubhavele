import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {createLocalPublicOfferJournalStore as create} from '../tools/rehearsal/public-invitation-offer-d1-journal.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
const origin='https://localhost:8788';
const offer='fixture-invitation',other='other-fixture';
const gate={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_PUBLIC_OFFER_APP_READ:'enabled',TEST_PUBLIC_OFFER_JOURNAL_D1:'enabled'};
const unavailable={state:'unavailable'};
const op=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const terms={currency:'INR',sellingAmountPaisa:17239,referenceAmountPaisa:28613,hostingCalendarMonths:12,hostingStartBasis:'first-successful-publication',advertisedTotalTaxInclusive:true};
const publish=(expectedVersion,n,patch={})=>({action:'publish',expectedVersion,operationId:op(n),terms:{...terms,...patch}});
const withdraw=(expectedVersion,n)=>({action:'withdraw',expectedVersion,operationId:op(n)});
const result=(version,patch={})=>({state:'available',offerId:offer,version,...terms,...patch});
async function ddl(db){
 let buf='',trigger=false;
 for(const line of (await fs.readFile('tools/rehearsal/migrations/public-invitation-offer-journal.local.sql','utf8')).split(/\r?\n/)){
  if(!line.trim()||line.trim().startsWith('--'))continue;buf+=line+'\n';
  if(/CREATE TRIGGER/i.test(line))trigger=true;
  if((trigger&&/\bEND;\s*$/i.test(line))||(!trigger&&/;\s*$/.test(line))){await db.prepare(buf.trim()).run();buf='';trigger=false;}
 }
 assert.equal(buf.trim(),'');
}
async function bundle(contents){
 const {outputFiles}=await build({stdin:{contents,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 return outputFiles[0].text;
}
test('actual local application catalogue joins only the fresh separate public offer and leaves its existing capabilities unchanged',{timeout:120000},async t=>{
 const adapter=await bundle("import {createLocalPublicOfferApp} from './tools/rehearsal/public-invitation-offer-app-entry.mjs'; export default createLocalPublicOfferApp('fixture-invitation');");
 const defaultApp=await bundle("export {default} from './workers/application/index.mjs';");
 const spec=(name,bindings,d1,contents=adapter)=>({name,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],bindings,d1Databases:d1,modules:[{type:'ESModule',path:'application.mjs',contents}],outboundService:'no-egress'});
 const d1={DB:'fictional-distinct-app',PUBLIC_OFFER_JOURNAL:'fictional-public-journal'};
 const egress=[];
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'writer',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:'fictional-public-journal'}},
  spec('enabled',gate,d1),
  spec('default',gate,d1,defaultApp),
  spec('disabled',{...gate,TEST_PUBLIC_OFFER_APP_READ:'off'},d1),
  spec('production',{...gate,APP_ENV:'production'},d1),
  spec('without-public',gate,{DB:'fictional-distinct-app'}),
  spec('without-schema',gate,{DB:'fictional-distinct-app',PUBLIC_OFFER_JOURNAL:'fictional-empty'}),
  {name:'no-egress',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(request,env){return env.RECORD.fetch(request)}}',serviceBindings:{RECORD(request){egress.push(new URL(request.url).hostname);return new Response(null,{status:502});}}}
 ]}));t.after(async()=>{await mf.dispose();assert.deepEqual(egress,[]);});
 const writerDB=await mf.getD1Database('DB','writer'),privateDB=await mf.getD1Database('DB','enabled');
 const worker=async name=>mf.getWorker(name);
 const app=await worker('enabled'),base=await worker('default'),disabled=await worker('disabled'),production=await worker('production'),missing=await worker('without-public'),schema=await worker('without-schema');
 await privateDB.prepare('CREATE TABLE fictional_private_marker(value TEXT)').run();
 await privateDB.prepare("INSERT INTO fictional_private_marker(value) VALUES('fictional-private-marker')").run();
 const privateRows=()=>privateDB.prepare('SELECT value FROM fictional_private_marker').all();
 const beforePrivate=(await privateRows()).results;
 const get=async(w,url=origin+'/api/templates')=>{
  const response=await w.fetch(url);assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');
  assert.equal(response.headers.get('x-content-type-options'),'nosniff');
  const raw=await response.text();assert.doesNotMatch(raw,/operation_id|fingerprint|fictional-private-marker|privateRevision/);
  return JSON.parse(raw);
 };
 const baseline=await get(base);assert.ok(baseline.templates.some(x=>x.id==='naadu'));assert.equal(baseline.checkoutEnabled,false);assert.equal(baseline.sandboxPrice,null);assert.equal(Object.hasOwn(baseline,'publicInvitationOffer'),false);
 const expect=async(w,expected,url)=>assert.deepEqual(await get(w,url),{...baseline,publicInvitationOffer:expected});
 await expect(app,unavailable);await ddl(writerDB);await expect(app,unavailable);
 const writer=create({...gate,DB:writerDB});assert.ok(writer);
 const rows=async()=>(await writerDB.prepare('SELECT * FROM local_public_offer_journal ORDER BY offer_id,version').all()).results;
 assert.deepEqual(await writer.apply(other,publish(0,1)),{ok:true,receipt:{version:1,state:'published',replayed:false}});
 await expect(app,unavailable,origin+'/api/templates?offerId=other-fixture&amount=1');
 const first=publish(0,2);assert.deepEqual(await writer.apply(offer,first),{ok:true,receipt:{version:1,state:'published',replayed:false}});
 await expect(app,result(1));await expect(app,result(1),origin+'/api/templates?offerId=other-fixture&version=99&checkoutEnabled=true');
 assert.deepEqual(await get(base),baseline);assert.deepEqual(await get(disabled),baseline);
 assert.equal(Object.hasOwn(await get(production),'publicInvitationOffer'),false);
 assert.equal(Object.hasOwn(await get(app,'https://fixture.invalid/api/templates'),'publicInvitationOffer'),false);
 await expect(missing,unavailable);await expect(schema,unavailable);
 const head=await app.fetch(origin+'/api/templates',{method:'HEAD'});assert.equal(head.status,200);assert.equal(head.headers.get('cache-control'),'no-store');assert.equal(await head.text(),'');
 const second=publish(1,3,{sellingAmountPaisa:19579,referenceAmountPaisa:19579});await writer.apply(offer,second);
 await expect(app,result(2,{sellingAmountPaisa:19579,referenceAmountPaisa:null}));
 await writer.apply(offer,first);await expect(app,result(2,{sellingAmountPaisa:19579,referenceAmountPaisa:null}));
 await writer.apply(offer,withdraw(2,4));await expect(app,unavailable);
 await writer.apply(offer,first);await expect(app,unavailable);
 await writer.apply(offer,publish(3,5,{sellingAmountPaisa:20591,referenceAmountPaisa:null}));
 const final=await rows();await expect(app,result(4,{sellingAmountPaisa:20591,referenceAmountPaisa:null}));await expect(app,result(4,{sellingAmountPaisa:20591,referenceAmountPaisa:null}));
 assert.equal(final.length,5);assert.deepEqual(await rows(),final);assert.deepEqual((await privateRows()).results,beforePrivate);
 t.diagnostic('Actual local application /api/templates: unchanged existing catalogue/checkout fields, separate journal current v1/v2/withdrawal/v4; stale replay, caller selector, missing binding/schema and wrong origin do not show stale offer; default/production compositions unchanged; no provider egress or DB writes by reads.');
});

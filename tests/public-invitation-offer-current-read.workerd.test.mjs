import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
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

test('missing distinct primary read binding or failed primary cannot expose an offer or use fallback',async()=>{
 let calls=[];
 const fail=()=>{calls.push('non-primary');throw Error('unexpected fallback');};
 const errorDB={prepare:fail,batch:fail,withSession(mode){calls.push(mode);return {prepare(){calls.push('primary');throw Error('fictional primary read failure')}}}};
 assert.deepEqual(await current({},offer),unavailable);
 assert.deepEqual(await current({...gate,DB:errorDB},offer),unavailable);
 assert.deepEqual(await current({...gate,PUBLIC_OFFER_JOURNAL:errorDB,DB:errorDB},offer),unavailable);
 assert.deepEqual(await current({...gate,PUBLIC_OFFER_JOURNAL:{prepare:fail,batch:fail}},offer),unavailable);
 assert.deepEqual(await current({...gate,APP_ENV:'production',PUBLIC_OFFER_JOURNAL:errorDB},offer),unavailable);
 assert.deepEqual(await current({...gate,AUTH_LOCAL_DEV:'false',PUBLIC_OFFER_JOURNAL:errorDB},offer),unavailable);
 assert.deepEqual(calls,[]);
 assert.deepEqual(await current({...gate,PUBLIC_OFFER_JOURNAL:errorDB},offer),unavailable);
 assert.deepEqual(calls,['first-primary','primary']);
 assert.deepEqual(await current({...gate,PUBLIC_OFFER_JOURNAL:errorDB},'bad offer'),unavailable);
 assert.deepEqual(calls,['first-primary','primary']);
});
test('actual native mounted local reader uses fresh separate public D1 and strict safe field through publish/republish/withdraw/replay',async t=>{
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
  spec('missing-binding',gate,{DB:'fictional-distinct-application'}),
  spec('missing-schema',gate,{PUBLIC_OFFER_JOURNAL:'fictional-empty-public'}),
  spec('disabled',{...gate,TEST_PUBLIC_OFFER_JOURNAL_D1:'off'},{PUBLIC_OFFER_JOURNAL:'fictional-public-journal'}),
 ]}));t.after(()=>mf.dispose());
 const writerDB=await mf.getD1Database('DB','writer'),privateDB=await mf.getD1Database('DB','reader');
 const reader=await mf.getWorker('reader'),missing=await mf.getWorker('missing-binding'),schema=await mf.getWorker('missing-schema'),disabled=await mf.getWorker('disabled');
 await privateDB.prepare('CREATE TABLE fictional_private_marker(value TEXT)').run();
 await privateDB.prepare("INSERT INTO fictional_private_marker(value) VALUES('fictional-private-marker')").run();
 const privateRows=()=>privateDB.prepare('SELECT value FROM fictional_private_marker').all();
 const beforePrivate=(await privateRows()).results;
 const writer=create({...gate,DB:writerDB});assert.ok(writer);
 const get=async(worker,expected,url='https://fixture.invalid/offer')=>{
  const response=await worker.fetch(url);assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');
  const body=await response.text();assert.doesNotMatch(body,/operation_id|fingerprint|private-marker|checkoutEnabled|privateRevision/);
  assert.deepEqual(JSON.parse(body),expected);
 };
 const rows=async()=>(await writerDB.prepare('SELECT * FROM local_public_offer_journal ORDER BY offer_id,version').all()).results;
 await get(reader,unavailable);await ddl(writerDB);
 await get(reader,unavailable);await get(missing,unavailable);await get(schema,unavailable);
 assert.deepEqual(await rows(),[]);
 assert.deepEqual(await writer.apply(other,publish(0,1)),{ok:true,receipt:{version:1,state:'published',replayed:false}});
 await get(reader,unavailable,'https://fixture.invalid/offer?offerId=other-fixture&version=1&amount=1');
 const first=publish(0,2);assert.deepEqual(await writer.apply(offer,first),{ok:true,receipt:{version:1,state:'published',replayed:false}});
 const v1=result(1);const firstRows=await rows();
 await get(reader,v1);await get(reader,v1,'https://fixture.invalid/offer?offerId=other-fixture&version=99&amount=1&checkoutEnabled=true');
 await get(disabled,unavailable);await get(missing,unavailable);await get(schema,unavailable);
 const head=await reader.fetch('https://fixture.invalid/offer',{method:'HEAD'});assert.equal(head.status,200);assert.equal(head.headers.get('cache-control'),'no-store');assert.equal(await head.text(),'');
 const denied=await reader.fetch('https://fixture.invalid/offer',{method:'POST',body:'{}'});assert.equal(denied.status,405);
 assert.deepEqual(await rows(),firstRows);
 const second=publish(1,3,{sellingAmountPaisa:19579,referenceAmountPaisa:19579});
 assert.deepEqual(await writer.apply(offer,second),{ok:true,receipt:{version:2,state:'published',replayed:false}});
 const v2=result(2,{sellingAmountPaisa:19579,referenceAmountPaisa:null});await get(reader,v2);
 assert.deepEqual(await writer.apply(offer,first),{ok:true,receipt:{version:1,state:'published',replayed:true}});
 await get(reader,v2);const third=withdraw(2,4);
 assert.deepEqual(await writer.apply(offer,third),{ok:true,receipt:{version:3,state:'withdrawn',replayed:false}});
 await get(reader,unavailable);assert.deepEqual(await writer.apply(offer,first),{ok:true,receipt:{version:1,state:'published',replayed:true}});
 await get(reader,unavailable);
 const fourth=publish(3,5,{sellingAmountPaisa:20591,referenceAmountPaisa:null});
 assert.deepEqual(await writer.apply(offer,fourth),{ok:true,receipt:{version:4,state:'published',replayed:false}});
 const v4=result(4,{sellingAmountPaisa:20591,referenceAmountPaisa:null});const final=await rows();
 await get(reader,v4);await get(reader,v4);await get(missing,unavailable);await get(schema,unavailable);
 assert.equal(final.length,5);assert.deepEqual(await rows(),final);assert.deepEqual((await privateRows()).results,beforePrivate);
 t.diagnostic('Actual separate public D1 binding: latest primary v1/v2/withdrawn/v4; old replay cannot restore stale output; caller-supplied query ignored; GET/HEAD no-store, POST405; exact public field only; private and journal rows unchanged by reads.');
});

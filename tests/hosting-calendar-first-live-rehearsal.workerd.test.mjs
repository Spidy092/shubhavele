import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {addHostingCalendarMonthsIst} from '../workers/application/hosting-calendar-term.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
const hash=s=>createHash('sha256').update(s).digest('hex');
const publicId='fictional-c07-first-calendar-carrier';
const rendered='<!doctype html><html lang="en"><title>Fictional calendar carrier</title><p>Only local public fixture content.</p></html>';
const sold=(now,overrides={})=>({contract:'hosting-sold-term/v1',kind:'calendar-months',invitationId:'fixture-private-invitation',orderId:'fixture-private-paid-order',offerRevision:'fixture-private-offer-v1',paidRevisionId:'fixture-private-paid-revision',purchasedAtMs:now,months:12,calendar:'Asia/Kolkata',...overrides});
const prep=(s,id=publicId)=>({soldTerm:s,publicId:id,revisionId:'fixture-public-revision',rendered});
const live=id=>'live/'+id+'/index.html';
const meta=a=>({publicId:a.publicId,generation:'1',kind:a.kind,revisionId:a.revisionId,months:'12',calendar:'Asia/Kolkata',sha256:a.sha256});
const appSource=`
 import {prepareFirstCalendarArtifact,registerCalendarFirst,publishCalendarFirst,finalizeCalendarFirst} from './tests/fixtures/hosting-calendar-first-live-rehearsal.mjs';
 globalThis.fetch=async()=>{throw Error('Unexpected outbound request')};
 export default {async fetch(request,env){
  const path=new URL(request.url).pathname,data=await request.json();
  try{
   if(path==='/prepare')return Response.json(await prepareFirstCalendarArtifact(data));
   if(path==='/register')return Response.json(await registerCalendarFirst(env,data));
   if(path==='/finalize')return Response.json(await finalizeCalendarFirst(env,data));
   if(['/fail-first','/lose-first-ack','/publish'].includes(path)){
    if(path!=='/publish'){
     const bucket=env.PUBLISHED_HTML;
     env={...env,PUBLISHED_HTML:{head:bucket.head.bind(bucket),get:bucket.get.bind(bucket),
      async put(key,value,options){
       if(path==='/fail-first')throw Error('fictional native first put failure');
       const result=await bucket.put(key,value,options);
       if(result)throw Error('fictional native first put ACK lost');
       return result;
      }}};
    }
    return Response.json(await publishCalendarFirst(env,data));
   }
   return new Response(null,{status:404});
  }catch(error){return Response.json({error:error.code||error.message},{status:409})}
 }};
`;
const guestSource=`
 import {calendarGuestFetch} from './tests/fixtures/hosting-calendar-first-live-rehearsal.mjs';
 // Test-only virtual clock seam, unavailable on any deployed route. Inject
 // the explicit clock into a function that has only the native R2 binding.
 export default {fetch(request,env){return calendarGuestFetch(request,env,Number(request.headers.get('x-fixture-clock')))}};
`;
async function fixture(t){
 const bundle=async contents=>(await build({stdin:{contents,resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module']})).outputFiles[0].text;
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'calendar-publisher-fixture',compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'app.mjs',contents:await bundle(appSource)}],d1Databases:{DB:'receipt-local'},r2Buckets:{PUBLISHED_HTML:'calendar-local-bucket'}},
  {name:'calendar-guest-r2-only',compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'guest.mjs',contents:await bundle(guestSource)}],r2Buckets:{PUBLISHED_HTML:'calendar-local-bucket'}},
  {name:'unchanged-shipping-guest',compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'delivery.mjs',contents:await read('workers/delivery/index.mjs')}],r2Buckets:{PUBLISHED_HTML:'calendar-local-bucket'}}
 ]}));
 t.after(()=>runtime.dispose());
 const app=await runtime.getWorker('calendar-publisher-fixture'),guest=await runtime.getWorker('calendar-guest-r2-only'),oldGuest=await runtime.getWorker('unchanged-shipping-guest');
 const db=await runtime.getD1Database('DB','calendar-publisher-fixture'),bucket=await runtime.getR2Bucket('PUBLISHED_HTML','calendar-publisher-fixture');
 await db.batch((await read('tests/fixtures/hosting-calendar-first-live-rehearsal.sql')).split('\n-- statement\n').map(s=>db.prepare(s)));
 const call=async(path,data,status=200)=>{
  const response=await app.fetch('https://app.fixture'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
  assert.equal(response.status,status,await response.clone().text());return response.json();
 };
 const row=id=>db.prepare('SELECT * FROM calendar_first_live_rehearsal WHERE invitation_id=?').bind(id).first();
 const snapshot=async id=>{
  const obj=await bucket.get(live(id));
  return obj?{uploaded:obj.uploaded.getTime(),version:obj.version,etag:obj.httpEtag,metadata:obj.customMetadata,html:await obj.text()}:null;
 };
 const guestRead=(id,at,headers={},method='GET')=>guest.fetch('https://guest.fixture/i/'+id+'/',{method,headers:{'x-fixture-clock':String(at),...headers}});
 return {call,db,bucket,row,snapshot,guestRead,oldGuest};
}
const payload=(s,a)=>({invitationId:s.invitationId,orderId:s.orderId,artifact:a});
const pause=()=>new Promise(r=>setTimeout(r,40));
const denied=async r=>{assert.equal(r.status,404);assert.match(r.headers.get('cache-control'),/no-store/);await r.body?.cancel();};

test('native initial R2 upload-derived 12 month India cutoff: failure/no guest, lost ACK, exact same URL fixed expiry and old replay',async t=>{
 const f=await fixture(t),s=sold(Date.now()-1000),a=await f.call('/prepare',prep(s));
 assert.equal(a.kind,'calendar-first-live-v1');assert.equal(a.generation,1);
 assert.equal(a.sha256,hash(a.html));assert.ok(!Object.hasOwn(a,'expiresAt'));
 for(const privateValue of [s.orderId,s.invitationId,s.offerRevision,s.paidRevisionId])assert.ok(!a.html.includes(privateValue));
 await f.call('/register',{soldTerm:s,artifact:a});
 assert.match((await f.call('/fail-first',payload(s,a),409)).error,/fictional native first put failure/);
 assert.equal(await f.snapshot(publicId),null);assert.equal((await f.row(s.invitationId)).activation_json,null);
 await denied(await f.guestRead(publicId,Date.now()));
 assert.match((await f.call('/lose-first-ack',payload(s,a),409)).error,/fictional native first put ACK lost/);
 const first=await f.snapshot(publicId);
 assert.equal(first.html,a.html);assert.deepEqual(first.metadata,meta(a));
 assert.ok(first.uploaded>s.purchasedAtMs);assert.equal((await f.row(s.invitationId)).activation_json,null);
 assert.ok(!Object.hasOwn(first.metadata,'expiresAt'));
 for(const value of [s.orderId,s.invitationId,s.offerRevision,s.paidRevisionId])assert.ok(!JSON.stringify(first.metadata).includes(value));
 const cutoff=addHostingCalendarMonthsIst(first.uploaded,12);
 // Guest delivery works without D1 or a confirmed term row, yet exact
 // native upload-based anniversary is enforced; no null indefinite expiry.
 await denied(await f.guestRead(publicId,first.uploaded-1));
 let guest=await f.guestRead(publicId,cutoff-1);
 assert.equal(guest.status,200);assert.equal(guest.headers.get('ETag'),first.etag);assert.equal(await guest.text(),a.html);
 guest=await f.guestRead(publicId,cutoff-1,{},'HEAD');assert.equal(guest.status,200);assert.equal(await guest.text(),'');
 await denied(await f.guestRead(publicId,cutoff,{'If-None-Match':first.etag}));
 await denied(await f.guestRead(publicId,cutoff+1));
 // Unchanged shipping Worker must fail closed on the distinct first kind;
 // it cannot interpret this as ordinary null-expiry live content.
 await denied(await f.oldGuest.fetch('https://guest.fixture/i/'+publicId+'/'));
 assert.equal((await f.call('/finalize',payload(s,a),409)).error,'calendar-first-receipt-required');
 assert.deepEqual(await f.snapshot(publicId),first);
 await f.db.prepare(`CREATE TRIGGER fixture_receipt_failure BEFORE UPDATE ON calendar_first_live_rehearsal
  BEGIN SELECT RAISE(ABORT,'fictional native first receipt failure'); END;`).run();
 assert.match((await f.call('/publish',payload(s,a),409)).error,/fictional native first receipt failure/);
 assert.equal((await f.row(s.invitationId)).activation_json,null);assert.deepEqual(await f.snapshot(publicId),first);
 await f.db.prepare('DROP TRIGGER fixture_receipt_failure').run();
 const recorded=(await f.call('/publish',payload(s,a))).activation;
 assert.equal(recorded.firstSuccess.firstSucceededAtMs,first.uploaded);assert.equal(recorded.expiresAtMs,cutoff);
 const privateReceipt=await f.row(s.invitationId),raw=JSON.parse(privateReceipt.receipt_json);
 assert.equal(raw.uploaded,first.uploaded);assert.equal(raw.version,first.version);assert.equal(raw.etag,first.etag);
 assert.deepEqual(await f.snapshot(publicId),first,'exact same native upload recovered, no rewriting');
 await pause();
 const final=await f.call('/finalize',payload(s,a));
 assert.deepEqual(final.activation,recorded);
 const current=await f.snapshot(publicId);
 assert.equal(current.metadata.publicId,publicId);assert.equal(current.metadata.generation,'2');assert.equal(current.metadata.kind,'live');
 assert.equal(current.metadata.revisionId,first.metadata.revisionId);assert.equal(current.metadata.expiresAt,String(cutoff));
 assert.equal(current.html.split('\n').slice(2).join('\n'),first.html.split('\n').slice(2).join('\n'));
 assert.ok(current.uploaded>first.uploaded);assert.notEqual(current.version,first.version);assert.notEqual(current.etag,first.etag);
 guest=await f.guestRead(publicId,cutoff-1,{'If-None-Match':first.etag});
 assert.equal(guest.status,200);assert.equal(guest.headers.get('ETag'),current.etag);assert.equal(await guest.text(),current.html);
 guest=await f.guestRead(publicId,cutoff-1,{'If-None-Match':current.etag});
 assert.equal(guest.status,304);assert.equal(await guest.text(),'');
 await denied(await f.guestRead(publicId,cutoff,{'If-None-Match':current.etag}));
 // Same normal fixed-expiry artifact remains compatible with the unchanged
 // shipping guest in this local fixture; no special live route was deployed.
 guest=await f.oldGuest.fetch('https://guest.fixture/i/'+publicId+'/');
 assert.equal(guest.status,200);assert.equal(await guest.text(),current.html);
 assert.deepEqual((await f.call('/finalize',payload(s,a))).activation,recorded);
 const replay=await f.call('/publish',payload(s,a));
 assert.equal(replay.outcome,'superseded');assert.deepEqual(replay.activation,recorded);
 assert.deepEqual(await f.snapshot(publicId),current);assert.deepEqual(await f.row(s.invitationId),privateReceipt);
});

test('native first calendar guest fails closed on mismatched marker, digest, calendar, generation, identity or injected expiry',async t=>{
 const f=await fixture(t),s=sold(Date.now()-1000);
 const invalidSold=await f.call('/prepare',prep({...s,calendar:'UTC'}),409);
 assert.equal(invalidSold.error,'first-calendar-sold-term-unavailable');
 for(const [n,change] of [
  ['marker',a=>{const html=a.html.replace(':12:Asia/Kolkata -->',':13:Asia/Kolkata -->');return {html,metadata:{...meta(a),sha256:hash(html)}}}],
  ['hash',a=>({html:a.html,metadata:{...meta(a),sha256:'0'.repeat(64)}})],
  ['calendar',a=>({html:a.html,metadata:{...meta(a),calendar:'UTC'}})],
  ['months',a=>({html:a.html,metadata:{...meta(a),months:'13'}})],
  ['generation',a=>({html:a.html,metadata:{...meta(a),generation:'2'}})],
  ['identity',a=>({html:a.html,metadata:{...meta(a),publicId:'fixture-other-public-id'}})],
  ['expiry',a=>({html:a.html,metadata:{...meta(a),expiresAt:String(Date.now()+100000)}})]
 ]){
  const id='fictional-c07-bad-calendar-'+n,a=await f.call('/prepare',prep(s,id)),bad=change(a);
  // Deliberate synthetic invalid storage fixture only. No legitimate
  // publisher would create these records; never touch actual R2.
  await f.bucket.put(live(id),bad.html,{customMetadata:bad.metadata});
  await denied(await f.guestRead(id,Date.now()));
  await denied(await f.guestRead(id,Date.now(),{},'HEAD'));
  await denied(await f.oldGuest.fetch('https://guest.fixture/i/'+id+'/'));
 }
 assert.equal(await f.row(s.invitationId),null);
});

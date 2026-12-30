import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {assessLocalReaderCompatibility} from './fixtures/calendar-reader-compatibility-preflight.mjs';
import {prepareFirstCalendarArtifact,registerCalendarFirst,publishCalendarFirst,finalizeCalendarFirst} from './fixtures/hosting-calendar-first-live-rehearsal.mjs';

const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
const source=await read('workers/delivery/index.mjs');
const hash=s=>createHash('sha256').update(s).digest('hex');
const esc=v=>encodeURIComponent(v).replaceAll('-','%2D');
const key=id=>'live/'+id+'/index.html';
const sold=name=>({contract:'hosting-sold-term/v1',kind:'calendar-months',invitationId:'fixture-private-'+name+'-invite',
 orderId:'fixture-private-'+name+'-order',offerRevision:'fixture-private-offer',paidRevisionId:'fixture-private-paid',
 purchasedAtMs:Date.now()-2000,calendar:'Asia/Kolkata',months:12});
const rendered='<!doctype html><html lang="en"><title>Fictional compatibility fixture</title><p>Local only</p></html>';
const first=(s,id)=>prepareFirstCalendarArtifact({soldTerm:s,publicId:id,revisionId:'fixture-public-revision',rendered});
const payload=(s,a)=>({invitationId:s.invitationId,orderId:s.orderId,artifact:a});
function normal(publicId,generation,kind='live',expiresAt=Date.now()+3600000){
 const revisionId=kind==='live'?'fixture-public-revision':null;
 if(kind==='tombstone')expiresAt=null;
 const html=`<!doctype html>\n<!-- sv:1:${esc(publicId)}:${generation}:${kind}:${esc(revisionId||'')}:${expiresAt??''} -->\n<html lang="en"><title>Fictional ${kind}</title><p>Local only</p></html>`;
 const metadata={publicId,generation:String(generation),kind,sha256:hash(html)};
 if(revisionId)metadata.revisionId=revisionId;
 if(expiresAt!==null)metadata.expiresAt=String(expiresAt);
 return {html,metadata};
}
async function fixture(t){
 const r2Buckets={PUBLISHED_HTML:'compatibility-local'};
 const worker=(name,bindings={})=>({name,compatibilityDate:'2026-12-01',modules:[{type:'ESModule',path:'delivery.mjs',contents:source}],r2Buckets,bindings});
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  worker('default-off'),worker('local-enabled',{DELIVERY_ENV:'local-test',CALENDAR_FIRST_LIVE_VERSION:'calendar-first-live-v1'}),
  {name:'storage-fixture',compatibilityDate:'2026-12-01',r2Buckets,d1Databases:{DB:'compatibility-fixture-private'},
   modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}'}
 ]}));
 t.after(()=>runtime.dispose());
 const bucket=await runtime.getR2Bucket('PUBLISHED_HTML','storage-fixture'),db=await runtime.getD1Database('DB','storage-fixture');
 await db.batch((await read('tests/fixtures/hosting-calendar-first-live-rehearsal.sql')).split('\n-- statement\n').map(s=>db.prepare(s)));
 const env={DB:db,PUBLISHED_HTML:bucket},off=await runtime.getWorker('default-off'),on=await runtime.getWorker('local-enabled');
 // All legitimate synthetic writes in this test go through the in-process
 // closed/open fence. It is not a real production lock or a request flag.
 let state='open',epoch=1;
 const write=async fn=>{assert.equal(state,'open','synthetic writer must be fenced');try{return await fn();}finally{epoch++;}};
 const close=()=>{state='closed';epoch++;};
 const open=()=>{state='open';epoch++;};
 const fence=()=>({scope:'synthetic-local-only',state,epoch});
 const assess=(storage=bucket,pageSize=1,readWriterFence=fence)=>assessLocalReaderCompatibility(storage,{readWriterFence,pageSize});
 const row=id=>db.prepare('SELECT * FROM calendar_first_live_rehearsal WHERE invitation_id=?').bind(id).first();
 const snapshot=async id=>{
  const o=await bucket.get(key(id));return o?{html:await o.text(),metadata:o.customMetadata,version:o.version,etag:o.httpEtag,uploaded:o.uploaded.getTime()}:null;
 };
 const get=(worker,id)=>worker.fetch('https://localhost/i/'+id+'/');
 return {bucket,db,env,off,on,write,close,open,fence,assess,row,snapshot,get};
}
async function denial(r){assert.equal(r.status,404);assert.match(r.headers.get('cache-control'),/no-store/);await r.body?.cancel();}
async function seed(f,s,a){
 await f.write(()=>registerCalendarFirst(f.env,{soldTerm:s,artifact:a}));
 return f.write(()=>publishCalendarFirst(f.env,payload(s,a)));
}
test('local native multi-page inventory blocks old/default-off reader while any exact first marker remains, then proves fixed bridge and conditional denial',async t=>{
 const f=await fixture(t),aId='fixture-compatibility-bridge-a',bId='fixture-compatibility-withdraw-b',legacyId='fixture-compatibility-zz-legacy';
 const sA=sold('bridge-a'),sB=sold('withdraw-b'),a=await first(sA,aId),b=await first(sB,bId);
 const activationA=(await seed(f,sA,a)).activation,activationB=(await seed(f,sB,b)).activation;
 const legacy=normal(legacyId,1);
 await f.write(()=>f.bucket.put(key(legacyId),legacy.html,{customMetadata:legacy.metadata}));
 assert.equal((await f.assess()).reason,'writer-quiescence-unconfirmed');
 f.close();
 const initialA=await f.snapshot(aId),initialB=await f.snapshot(bId),initialLegacy=await f.snapshot(legacyId);
 const firstInventory=await f.assess();
 assert.equal(firstInventory.status,'blocked');assert.equal(firstInventory.reason,'calendar-first-markers-unresolved');
 assert.equal(firstInventory.count,3);assert.ok(firstInventory.pages>=3);
 assert.equal(firstInventory.productionEligible,false);
 assert.deepEqual(firstInventory.firstMarkers.map(x=>x.key).sort(),[key(aId),key(bId)].sort());
 assert.deepEqual(await f.snapshot(aId),initialA);assert.deepEqual(await f.snapshot(bId),initialB);assert.deepEqual(await f.snapshot(legacyId),initialLegacy);
 // The new explicitly local gated reader actually serves valid guest bytes,
 // but the current default-off reader would unlawfully lose availability.
 for(const artifact of [a,b]){
  const on=await f.get(f.on,artifact.publicId);assert.equal(on.status,200);assert.equal(await on.text(),artifact.html);
  await denial(await f.get(f.off,artifact.publicId));
 }
 const receiptA=await f.row(sA.invitationId),receiptB=await f.row(sB.invitationId);
 f.open();
 const bridge=await f.write(()=>finalizeCalendarFirst(f.env,payload(sA,a)));
 assert.deepEqual(bridge.activation,activationA);
 f.close();
 const fixed=await f.snapshot(aId),middle=await f.assess();
 assert.equal(middle.reason,'calendar-first-markers-unresolved');
 assert.deepEqual(middle.firstMarkers.map(x=>x.key),[key(bId)]);
 assert.notEqual(middle.inventoryDigest,firstInventory.inventoryDigest);
 assert.equal(fixed.metadata.kind,'live');assert.equal(fixed.metadata.expiresAt,String(activationA.expiresAtMs));
 const compatibleGuest=await f.get(f.off,aId);assert.equal(compatibleGuest.status,200);assert.equal(await compatibleGuest.text(),fixed.html);
 assert.deepEqual(await f.row(sA.invitationId),receiptA);
 // Isolated previously-authorized synthetic denial only. This is the
 // existing generation/ETag conditional tombstone contract, not a new
 // application withdrawal path, authority, or term remedy.
 f.open();
 const denied=normal(bId,2,'tombstone');
 const put=await f.write(()=>f.bucket.put(key(bId),denied.html,{customMetadata:denied.metadata,onlyIf:new Headers({'If-Match':initialB.etag})}));
 assert.ok(put);assert.notEqual(put.version,initialB.version);
 f.close();
 const last=await f.assess();
 assert.equal(last.status,'compatible-local-snapshot');assert.equal(last.count,3);
 assert.deepEqual(last.firstMarkers,[]);assert.equal(last.productionEligible,false);assert.equal(last.requiresContinuedWriterFence,true);
 assert.notEqual(last.inventoryDigest,middle.inventoryDigest);
 // Valid first site continues on exactly its old URL; separately authorized
 // denial stays denied on both readers and its original term does not reset.
 const oldA=await f.get(f.off,aId);assert.equal(oldA.status,200);assert.equal(await oldA.text(),fixed.html);
 await denial(await f.get(f.off,bId));await denial(await f.get(f.on,bId));
 assert.deepEqual(await f.row(sB.invitationId),receiptB);assert.equal(JSON.parse(receiptB.activation_json).expiresAtMs,activationB.expiresAtMs);
 assert.deepEqual(await f.snapshot(legacyId),initialLegacy);
 assert.deepEqual(await f.assess(),last,'unchanged closed-fence snapshot produces exact same receipt');
});

test('native inventory fails closed for changing/unknown/malformed or incomplete object snapshot and writer-fence loss',async t=>{
 const f=await fixture(t),id='fixture-compatibility-race',first=normal(id,1),second=normal(id,2);
 await f.write(()=>f.bucket.put(key(id),first.html,{customMetadata:first.metadata}));
 f.close();
 assert.equal((await assessLocalReaderCompatibility(f.bucket)).reason,'writer-quiescence-unconfirmed');
 const stable=await f.assess();assert.equal(stable.status,'compatible-local-snapshot');assert.equal(stable.productionEligible,false);
 // Deliberate missed writer-fence update: real native R2 generation writes
 // between read and second complete scan; inventory must detect it anyway.
 let changed=false;
 const race={list:f.bucket.list.bind(f.bucket),async get(k){
  const object=await f.bucket.get(k);
  if(!changed){changed=true;const update=await f.bucket.put(k,second.html,{customMetadata:second.metadata,onlyIf:new Headers({'If-Match':object.httpEtag})});assert.ok(update);}
  return object;
 }};
 const held=await f.assess(race);
 assert.equal(held.status,'blocked');assert.ok(['inventory-changed','inventory-object-changed','inventory-artifact-mismatch'].includes(held.reason),held.reason);
 const updated=await f.assess();assert.equal(updated.status,'compatible-local-snapshot');assert.notEqual(updated.inventoryDigest,stable.inventoryDigest);
 const mutable={scope:'synthetic-local-only',state:'closed',epoch:1};let checks=0;
 const lostFence=await f.assess(f.bucket,1,()=>{if(checks++)mutable.epoch++;return mutable;});
 assert.equal(lostFence.reason,'writer-quiescence-changed');
 const incomplete={list:async()=>({objects:[],truncated:true}),get:f.bucket.get.bind(f.bucket)};
 assert.equal((await f.assess(incomplete)).reason,'inventory-incomplete-list');
 const missing={list:f.bucket.list.bind(f.bucket),get:async()=>null};
 assert.equal((await f.assess(missing)).reason,'inventory-key-or-object-invalid');
 // An unknown kind or inconsistent object bytes cannot certify rollback.
 f.open();const bad=normal('fixture-compatibility-invalid',1);
 await f.write(()=>f.bucket.put(key(bad.metadata.publicId),bad.html,{customMetadata:{...bad.metadata,kind:'unrecognized'}}));f.close();
 assert.equal((await f.assess()).reason,'inventory-unknown-kind');
 f.open();await f.write(()=>f.bucket.put(key(bad.metadata.publicId),bad.html,{customMetadata:{...bad.metadata,sha256:'0'.repeat(64)}}));f.close();
 assert.equal((await f.assess()).reason,'inventory-artifact-mismatch');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {configureAliasNamespace} from '../workers/application/hosting-alias-ledger.mjs';
import {platformSubdomainRehearsalNamespace,reserveLocalPlatformSubdomain,readLocalPlatformSubdomain,retireLocalPlatformSubdomain} from '../tools/rehearsal/platform-subdomain-reservation.mjs';
import {createLocalPlatformSubdomainMaterializer as create} from '../tools/rehearsal/platform-subdomain-r2-materializer.mjs';

const base='fictional-platform.test',policyVersion='fictional-projection-policy';
const policy={namespace:platformSubdomainRehearsalNamespace(base),version:policyVersion,syntax:'lowercase-ascii-label',retirement:'hold-no-reuse',rename:'disabled',
 minLength:3,maxLength:63,reserved:['live','www','send','rsend','studio-pilot','api','admin','app','future-edge']};
const root=host=>'subdomain-routes/'+host+'/';
const key=site=>'live/'+site.publicId+'/index.html';
const notApplied={status:'not-applied'},unavailable={status:'unavailable'};
const anchor=r=>({schema:1,hostname:r.hostname,bindingId:r.bindingId,publicId:r.publicId});
const active=(r,generation,access,expiry,n=1)=>({...anchor(r),policyVersion,reservationVersion:1,projectionVersion:n,state:'active',
 publicationGeneration:generation,accessMode:'public',accessRevision:access,expiresAt:expiry});
const tombstone=(r,state,n)=>({...anchor(r),policyVersion,reservationVersion:state==='retired'?2:1,projectionVersion:n,state});
async function schema(db,path){
 const s=(await fs.readFile(path,'utf8')).replace(/^\s*--.*$/gm,'');
 await db.batch(s.split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
}
const currentText=async(maps,host)=>{const o=await maps.get(root(host)+'current.json');return o?o.text():null};
const allKeys=async(maps,host)=>(await maps.list({prefix:root(host)})).objects.map(o=>o.key).sort();
const proofRequest=(site,action='activate',expectedProjectionVersion=0)=>({hostname:site.hostname,action,expectedProjectionVersion});
const exactCurrent=async(maps,r,expected)=>assert.equal(await currentText(maps,r.hostname),JSON.stringify(expected));
test('actual local D1 reservation + independent synthetic paid/sponsor receipts + durable R2 projection, CAS and terminal hold', {timeout:120000},async t=>{
 const worker=name=>({name,modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response(null,{status:404})}}',
  d1Databases:{DB:'fixture-projection-d1'},r2Buckets:{MAPS:'fixture-projection-maps',LIVE:'fixture-projection-live'},outboundService:'denied'});
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[worker('writer-a'),worker('writer-b'),{name:'denied',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){throw Error("fixture egress denied")}}'}]}));
 t.after(()=>mf.dispose());
 const db=await mf.getD1Database('DB','writer-a'),db2=await mf.getD1Database('DB','writer-b');
 const maps=await mf.getR2Bucket('MAPS','writer-a'),maps2=await mf.getR2Bucket('MAPS','writer-b'),live=await mf.getR2Bucket('LIVE','writer-a');
 assert.notEqual(maps,maps2);assert.notEqual(db,db2);
 await schema(db,'workers/application/migrations/0002_invitations.sql');
 await schema(db,'tools/rehearsal/hosting-alias.sql');
 assert.deepEqual(await configureAliasNamespace(db,policy),{status:'configured'});
 const common={APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_PLATFORM_SUBDOMAIN_R2_MATERIALIZER:'enabled',
  TEST_PLATFORM_SUBDOMAIN_RESERVATION_D1:'enabled',TEST_PLATFORM_SUBDOMAIN_BASE_HOST:base,TEST_PLATFORM_SUBDOMAIN_POLICY_VERSION:policyVersion,
  TEST_PLATFORM_SUBDOMAIN_POLICY:policy,PUBLISHED_HTML:live};
 const env={...common,DB:db,SUBDOMAIN_MAPPINGS:maps},env2={...common,DB:db2,SUBDOMAIN_MAPPINGS:maps2};
 const sites=new Map(),authority=new Map(),publication=new Map(),expiry=Date.now()+600_000;
 async function site(name,source){
  const x={id:'fixture-invitation-'+name,owner:'fixture-owner-'+name,publicId:'fixture-public-id-'+name,hostname:name+'.'+base};
  await db.prepare("INSERT INTO invitations(id,owner_id,public_id,template_id,draft,draft_version,created_at,updated_at) VALUES(?,?,?,'naadu','{}',1,1,1)").bind(x.id,x.owner,x.publicId).run();
  const reservation=await reserveLocalPlatformSubdomain(env,x.owner,{invitationId:x.id,hostname:x.hostname,operationId:crypto.randomUUID()});
  assert.equal(reservation.status,'recorded');x.reservation=reservation.receipt;sites.set(x.hostname,x);
  authority.set(x.hostname,{...anchor(x.reservation),reservationVersion:1,source,state:'active',authorityRevision:1,receiptId:'fictional-receipt-'+name,publicationGeneration:1,accessRevision:1,expiresAt:expiry});
  publication.set(x.publicId,{schema:1,publicId:x.publicId,publicationGeneration:1,kind:'live',accessMode:'public',accessRevision:1,expiresAt:expiry});
  await putLive(x);return x;
 }
 async function putLive(x,override={}){
  const p=publication.get(x.publicId);
  await live.put(key(x),'<!doctype html><p>Fictional '+x.id+'</p>',{httpMetadata:{contentType:'text/html; charset=utf-8'},
   customMetadata:{kind:p.kind,publicId:x.publicId,generation:String(p.publicationGeneration),accessMode:p.accessMode,accessRevision:String(p.accessRevision),expiresAt:String(p.expiresAt),...override}});
 }
 function observersFor(e){
  return {
   async readReservation({hostname}){const x=sites.get(hostname);if(!x)return null;
    const r=await readLocalPlatformSubdomain(e,x.owner,{invitationId:x.id});
    return {...r,policyVersion,observedAt:Date.now()};
   },
   async readAuthority({hostname}){const a=authority.get(hostname);return a?{...a,observedAt:Date.now()}:null},
   async readPublication({publicId}){const p=publication.get(publicId);return p?{...p,observedAt:Date.now()}:null}
  };
 }
 const sponsors=await site('school-fixture','synthetic-approved-sponsor'),paid=await site('paid-fixture','synthetic-verified-paid');
 const negative=await site('negative-fixture','synthetic-approved-sponsor'),race=await site('race-fixture','synthetic-verified-paid');
 const partial=await site('partial-fixture','synthetic-approved-sponsor'),quarantine=await site('quarantine-fixture','synthetic-approved-sponsor');
 const publisher=create(env,observersFor(env)),other=create(env2,observersFor(env2));assert.ok(publisher&&other);
 assert.equal(create({...env,APP_ENV:'production'},observersFor(env)),null);
 assert.equal(create({...env,TEST_PLATFORM_SUBDOMAIN_POLICY:{...policy,reserved:['future-edge']}},observersFor(env)),null);
 assert.equal(create({...env,TEST_PLATFORM_SUBDOMAIN_BASE_HOST:'shubhavele.life'},observersFor(env)),null);
 assert.equal(create(env,{...observersFor(env),callerGrant:true}),null);
 const originalInvites=(await db.prepare('SELECT * FROM invitations ORDER BY id').all()).results;
 const originalEvents=(await db.prepare('SELECT * FROM rehearsal_alias_event ORDER BY site_id,revision').all()).results;
 assert.equal((await maps.list()).objects.length,0);
 for(const slug of policy.reserved)assert.deepEqual(await publisher.apply({hostname:slug+'.'+base,action:'activate',expectedProjectionVersion:0}),notApplied);
 for(const hostname of [base,'deep.'+sponsors.hostname,sponsors.hostname+':443','_domainconnect.'+base,'_dmarc.'+base,'resend._domainkey.'+base,'real.shubhavele.life'])assert.deepEqual(await publisher.apply({hostname,action:'activate',expectedProjectionVersion:0}),notApplied);
 assert.deepEqual(await publisher.apply({...proofRequest(sponsors),paid:true}),notApplied);
 assert.deepEqual(await publisher.apply({hostname:'unknown.'+base,action:'activate',expectedProjectionVersion:0}),notApplied);
 // Exact independent authority and public observations. No write on any
 // missing, held, controlled, stale, foreign or malformed assertion.
 const normal=observersFor(env),a=authority.get(negative.hostname),p=publication.get(negative.publicId);
 for(const altered of [
  {readReservation:async()=>null},
  {readReservation:async()=>({...await normal.readReservation({hostname:negative.hostname}),policyVersion:'wrong'})},
  {readReservation:async()=>({...await normal.readReservation({hostname:paid.hostname})})},
  {readAuthority:async()=>null},
  {readAuthority:async()=>({...a,observedAt:1})},
  {readAuthority:async()=>({...a,source:'paid',observedAt:Date.now()})},
  {readAuthority:async()=>({...a,state:'held',observedAt:Date.now()})},
  {readAuthority:async()=>({...a,state:'suspended',observedAt:Date.now()})},
  {readAuthority:async()=>({...a,publicId:paid.publicId,observedAt:Date.now()})},
  {readAuthority:async()=>({...a,bindingId:paid.reservation.bindingId,observedAt:Date.now()})},
  {readAuthority:async()=>({...a,expiresAt:Date.now()-1000,observedAt:Date.now()})},
  {readAuthority:async()=>({...a,publicationGeneration:2,observedAt:Date.now()})},
  {readAuthority:async()=>({...a,approved:true,observedAt:Date.now()})},
  {readPublication:async()=>null},
  {readPublication:async()=>({...p,observedAt:1})},
  {readPublication:async()=>({...p,accessMode:'password',observedAt:Date.now()})},
  {readPublication:async()=>({...p,accessMode:'private',observedAt:Date.now()})},
  {readPublication:async()=>({...p,kind:'tombstone',observedAt:Date.now()})},
  {readPublication:async()=>({...p,accessRevision:2,observedAt:Date.now()})}
 ]){
  const candidate=create(env,{...normal,...altered});assert.ok(candidate);
  assert.deepEqual(await candidate.apply(proofRequest(negative)),notApplied);
  assert.deepEqual(await allKeys(maps,negative.hostname),[]);
 }
 for(const meta of [{kind:'tombstone'},{accessMode:'password'},{generation:'2'},{accessRevision:'2'},{expiresAt:'1'},{publicId:paid.publicId}]){
  await putLive(negative,meta);assert.deepEqual(await publisher.apply(proofRequest(negative)),notApplied);
  assert.deepEqual(await allKeys(maps,negative.hostname),[]);
 }
 await live.delete(key(negative));assert.deepEqual(await publisher.apply(proofRequest(negative)),notApplied);
 await putLive(negative);
 let authorityReads=0;
 const changedBefore=create(env,{...normal,async readAuthority(q){const v=await normal.readAuthority(q);return ++authorityReads===1?v:{...v,state:'held'}}});
 assert.deepEqual(await changedBefore.apply(proofRequest(negative)),notApplied);assert.equal(authorityReads,2);
 assert.deepEqual(await allKeys(maps,negative.hostname),[]);

 const originalLive=(await live.list()).objects.map(o=>[o.key,o.etag]);
 for(const x of [sponsors,paid]){
  const expected=active(x.reservation,1,1,expiry);
  assert.deepEqual(await publisher.apply(proofRequest(x)),{status:'recorded',replayed:false,projection:expected});
  assert.equal(await (await maps.get(root(x.hostname)+'binding.json')).text(),JSON.stringify(anchor(x.reservation)));
  assert.equal(await (await maps.get(root(x.hostname)+'versions/1.json')).text(),JSON.stringify(expected));
  await exactCurrent(maps,x,expected);
  assert.deepEqual(await publisher.apply(proofRequest(x)),{status:'recorded',replayed:true,projection:expected});
  assert.deepEqual(await allKeys(maps,x.hostname),[root(x.hostname)+'binding.json',root(x.hostname)+'current.json',root(x.hostname)+'versions/1.json'].sort());
  for(const field of ['ownerId','source','receiptId','authorityRevision','price','payment','checkout'])assert.equal(Object.hasOwn(expected,field),false);
 }
 assert.deepEqual((await live.list()).objects.map(o=>[o.key,o.etag]),originalLive);
 // A malicious-looking but internally coherent foreign reservation projection
 // cannot replace an already immutable anchor, even from a fixture observer.
 const foreign=create(env,{...normal,async readReservation(){return {status:'current',policyVersion,observedAt:Date.now(),reservation:{...paid.reservation,hostname:sponsors.hostname}}},
 async readAuthority(){return {...authority.get(paid.hostname),hostname:sponsors.hostname,observedAt:Date.now()}}});
 assert.deepEqual(await foreign.apply(proofRequest(sponsors,'activate',1)),notApplied);
 await exactCurrent(maps,sponsors,active(sponsors.reservation,1,1,expiry));
 const paidV1=active(paid.reservation,1,1,expiry);
 authority.set(paid.hostname,{...authority.get(paid.hostname),publicationGeneration:2,accessRevision:2,authorityRevision:2});
 publication.set(paid.publicId,{...publication.get(paid.publicId),publicationGeneration:2,accessRevision:2});
 await putLive(paid);
 assert.deepEqual(await publisher.apply(proofRequest(paid)),notApplied);
 const paidV2=active(paid.reservation,2,2,expiry,2);
 const versionRace=await Promise.all([publisher.apply(proofRequest(paid,'activate',1)),other.apply(proofRequest(paid,'activate',1))]);
 assert.ok(versionRace.some(x=>x.status==='recorded'));
 for(const r of versionRace)if(r.status==='recorded')assert.deepEqual(r.projection,paidV2);
 await exactCurrent(maps,paid,paidV2);
 assert.equal(await (await maps.get(root(paid.hostname)+'versions/1.json')).text(),JSON.stringify(paidV1));
 // A stale suspension observation cannot suppress a newer exact public projection.
 const authorityNow=authority.get(paid.hostname);
 authority.set(paid.hostname,{...authorityNow,state:'suspended',publicationGeneration:1,accessRevision:1});
 assert.deepEqual(await publisher.apply(proofRequest(paid,'suspend',2)),notApplied);
 authority.set(paid.hostname,{...authorityNow,state:'suspended',authorityRevision:3});
 const hold=tombstone(paid.reservation,'suspended',3);
 assert.deepEqual(await publisher.apply(proofRequest(paid,'suspend',2)),{status:'recorded',replayed:false,projection:hold});
 authority.set(paid.hostname,{...authorityNow,state:'active'});
 assert.deepEqual(await publisher.apply(proofRequest(paid,'activate',3)),notApplied);
 assert.deepEqual(await publisher.apply(proofRequest(paid,'activate',1)),notApplied);
 await exactCurrent(maps,paid,hold);
 const retired=await retireLocalPlatformSubdomain(env,paid.owner,{invitationId:paid.id,bindingId:paid.reservation.bindingId,expectedMappingVersion:1,operationId:crypto.randomUUID()});
 assert.equal(retired.status,'recorded');
 const ended=tombstone(paid.reservation,'retired',4);
 assert.deepEqual(await publisher.apply(proofRequest(paid,'retire',3)),{status:'recorded',replayed:false,projection:ended});
 await exactCurrent(maps,paid,ended);
 assert.deepEqual(await publisher.apply(proofRequest(paid,'activate',4)),notApplied);
 assert.equal(await (await maps.get(root(paid.hostname)+'versions/2.json')).text(),JSON.stringify(paidV2));

 // Same exact initial operation from independent R2/D1 bindings. It may
 // acknowledge/replay only the one immutable binding/version or fail closed.
 const racers=await Promise.all([publisher.apply(proofRequest(race)),other.apply(proofRequest(race))]);
 assert.ok(racers.some(x=>x.status==='recorded'));
 const raceExpected=active(race.reservation,1,1,expiry);
 for(const x of racers)if(x.status==='recorded')assert.deepEqual(x.projection,raceExpected);
 await exactCurrent(maps,race,raceExpected);
 assert.equal((await allKeys(maps,race.hostname)).length,3);

 // No recovery by guessing when the current pointer was never committed.
 const partialMaps={get:k=>maps.get(k),list:o=>maps.list(o),put:(k,v,o)=>k===root(partial.hostname)+'current.json'?Promise.resolve(null):maps.put(k,v,o)};
 const partialWriter=create({...env,SUBDOMAIN_MAPPINGS:partialMaps},normal);
 assert.deepEqual(await partialWriter.apply(proofRequest(partial)),notApplied);
 assert.equal(await currentText(maps,partial.hostname),null);
 assert.deepEqual(await publisher.apply(proofRequest(partial)),unavailable);
 assert.equal((await allKeys(maps,partial.hostname)).length,2);
 // Simulated damaged restore leaves only orphan immutable version; even
 // missing anchor+current cannot silently re-create a fresh mapping.
 await maps.delete(root(partial.hostname)+'binding.json');
 assert.deepEqual(await publisher.apply(proofRequest(partial)),unavailable);
 assert.deepEqual(await allKeys(maps,partial.hostname),[root(partial.hostname)+'versions/1.json']);

 // Trusted observation changes after an active pointer's conditional PUT.
 // The producer must not certify it. A new exact conditional terminal hold
 // preserves immutable history and cannot resurrect the earlier projection.
 const qMaps={get:k=>maps.get(k),list:o=>maps.list(o),async put(k,v,o){
  const result=await maps.put(k,v,o);
  if(result&&k===root(quarantine.hostname)+'current.json'&&JSON.parse(v).state==='active'){
   const v=authority.get(quarantine.hostname);authority.set(quarantine.hostname,{...v,state:'held',authorityRevision:v.authorityRevision+1});
  }return result;
 }};
 const safe=create({...env,SUBDOMAIN_MAPPINGS:qMaps},normal);
 assert.deepEqual(await safe.apply(proofRequest(quarantine)),{status:'quarantined'});
 const quarantined=tombstone(quarantine.reservation,'suspended',2);
 await exactCurrent(maps,quarantine,quarantined);
 assert.equal(await (await maps.get(root(quarantine.hostname)+'versions/1.json')).text(),JSON.stringify(active(quarantine.reservation,1,1,expiry)));
 authority.set(quarantine.hostname,{...authority.get(quarantine.hostname),state:'active'});
 assert.deepEqual(await publisher.apply(proofRequest(quarantine,'activate',2)),notApplied);

 // Materializer does not change reservation/invitation rows; exactly the
 // independently requested terminal retirement was appended to existing D1.
 assert.deepEqual((await db.prepare('SELECT * FROM invitations ORDER BY id').all()).results,originalInvites);
 const events=(await db.prepare('SELECT * FROM rehearsal_alias_event ORDER BY site_id,revision').all()).results;
 assert.equal(events.length,originalEvents.length+1);
 assert.deepEqual(events.filter(x=>x.verb!=='retire'),originalEvents);
 assert.equal(events.find(x=>x.verb==='retire').site_id,paid.publicId);
 t.diagnostic('Actual disposable D1+R2 materialization and CAS, explicit separate fictional paid/sponsor authority, no route, provider, real access or publication.');
});

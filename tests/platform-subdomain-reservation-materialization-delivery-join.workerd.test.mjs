import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {configureAliasNamespace} from '../workers/application/hosting-alias-ledger.mjs';
import {platformSubdomainRehearsalNamespace,reserveLocalPlatformSubdomain as reserve,readLocalPlatformSubdomain as read,retireLocalPlatformSubdomain as retire} from '../tools/rehearsal/platform-subdomain-reservation.mjs';
import {createLocalPlatformSubdomainMaterializer as create} from '../tools/rehearsal/platform-subdomain-r2-materializer.mjs';

const base='fictional-platform.test',policyVersion='fictional-joined-policy';
const policy={namespace:platformSubdomainRehearsalNamespace(base),version:policyVersion,syntax:'lowercase-ascii-label',retirement:'hold-no-reuse',rename:'disabled',
 minLength:3,maxLength:63,reserved:['live','www','send','rsend','studio-pilot','api','admin','app','future-edge']};
const root=host=>'subdomain-routes/'+host+'/';
const liveKey=site=>'live/'+site.publicId+'/index.html';
const notApplied={status:'not-applied'};
const anchor=r=>({schema:1,hostname:r.hostname,bindingId:r.bindingId,publicId:r.publicId});
const action=(site,action='activate',expectedProjectionVersion=0)=>({hostname:site.hostname,action,expectedProjectionVersion});
const active=(r,generation,accessRevision,expiresAt,projectionVersion=1)=>({...anchor(r),policyVersion,reservationVersion:1,projectionVersion,state:'active',publicationGeneration:generation,accessMode:'public',accessRevision,expiresAt});
const terminal=(r,state,projectionVersion)=>({...anchor(r),policyVersion,reservationVersion:state==='retired'?2:1,projectionVersion,state});
async function schema(db,path){
 const sql=(await fs.readFile(path,'utf8')).replace(/^\s*--.*$/gm,'');
 await db.batch(sql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
}
async function exactObject(bucket,key,expected){
 const o=await bucket.get(key);assert.ok(o);assert.equal(await o.text(),JSON.stringify(expected));
}
const snapshot=async bucket=>(await bucket.list()).objects.map(o=>[o.key,o.etag,o.size]).sort((a,b)=>a[0].localeCompare(b[0]));
const plain=x=>JSON.parse(JSON.stringify(x));

test('native D1 reservation → independent fixture authority → R2 materializer → actual isolated guest Workerd; republish and terminal alias fences',{timeout:120000},async t=>{
 const reader=await fs.readFile('tools/rehearsal/platform-subdomain-r2-guest-reader.mjs','utf8');
 const route='import {serveLocalPlatformSubdomainGuest as serve} from "./reader.mjs"; export default { fetch(request,env){ if("DB" in env)throw Error("guest fixture must not have D1"); return serve(env,request) } };';
 const buckets={SUBDOMAIN_MAPPINGS:'joined-maps',PUBLISHED_HTML:'joined-live'};
 const common={APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_PLATFORM_SUBDOMAIN_BASE_HOST:base,TEST_PLATFORM_SUBDOMAIN_POLICY_VERSION:policyVersion,TEST_PLATFORM_SUBDOMAIN_POLICY:policy};
 const guestBindings={...common,TEST_PLATFORM_SUBDOMAIN_R2_GUEST_READER:'enabled'};
 const guestWorker=(name,bindings)=>({name,compatibilityDate:'2026-12-10',modules:[
  {type:'ESModule',path:'guest.mjs',contents:route},{type:'ESModule',path:'reader.mjs',contents:reader}
 ],r2Buckets:buckets,bindings,outboundService:'denied'});
 const wrongPolicyVersion='fictional-other-policy';
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'control',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:'joined-private-d1'},r2Buckets:buckets,outboundService:'denied'},
  guestWorker('guest',guestBindings),
  guestWorker('guest-wrong-policy',{...guestBindings,TEST_PLATFORM_SUBDOMAIN_POLICY_VERSION:wrongPolicyVersion,TEST_PLATFORM_SUBDOMAIN_POLICY:{...policy,version:wrongPolicyVersion}}),
  // The Node proxy overrides Host even when supplied. Use an isolated local
  // driver as the synthetic client; the separate guest service receives a
  // real native Request. The driver has no D1/R2 or external egress.
  {name:'fixture-client',modules:true,compatibilityDate:'2026-12-10',
   script:`export default {async fetch(request, env) {
    const {target, url, method, host}=await request.json();
    if(!['guest','guest-wrong-policy'].includes(target)||!['GET','HEAD'].includes(method)||
      new URL(url).protocol!=='https:'||!new URL(url).hostname.endsWith('.fictional-platform.test'))throw Error('synthetic fixture only');
    const headers=new Headers({'If-None-Match':'*','Accept':'text/html',Host:host});
    return (target==='guest'?env.GUEST:env.WRONG_GUEST).fetch(new Request(url,{method,headers}));
   }}`,serviceBindings:{GUEST:'guest',WRONG_GUEST:'guest-wrong-policy'},outboundService:'denied'},
  {name:'denied',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){throw Error("fixture egress denied")}}'}
 ]}));t.after(()=>runtime.dispose());
 const db=await runtime.getD1Database('DB','control'),maps=await runtime.getR2Bucket('SUBDOMAIN_MAPPINGS','control'),live=await runtime.getR2Bucket('PUBLISHED_HTML','control');
 // Separate actual Workerd service, not an intercepted DTO or Node imitation.
 // No D1 binding configured on either guest Worker. The fixture entry refuses
 // a guest DB binding if accidentally introduced.
 const guest=await runtime.getWorker('guest'),wrongGuest=await runtime.getWorker('guest-wrong-policy'),fixtureClient=await runtime.getWorker('fixture-client');
 const env={...common,DB:db,SUBDOMAIN_MAPPINGS:maps,PUBLISHED_HTML:live,TEST_PLATFORM_SUBDOMAIN_RESERVATION_D1:'enabled',TEST_PLATFORM_SUBDOMAIN_R2_MATERIALIZER:'enabled'};
 await schema(db,'workers/application/migrations/0002_invitations.sql');await schema(db,'tools/rehearsal/hosting-alias.sql');
 assert.deepEqual(await configureAliasNamespace(db,policy),{status:'configured'});
 const sites=new Map(),authority=new Map(),publication=new Map();
 const expiry=Date.now()+300000;
 const bytes=(site,n)=>'<!doctype html><html lang="en"><title>Fictional '+site.id+'</title><p>revision '+n+'</p></html>';
 async function seed(name){
  const s={id:'fixture-invitation-'+name,owner:'fixture-owner-'+name,publicId:'fixture-public-'+name,hostname:name+'.'+base};
  await db.prepare("INSERT INTO invitations(id,owner_id,public_id,template_id,draft,draft_version,created_at,updated_at) VALUES(?,?,?,'naadu','{}',1,1,1)").bind(s.id,s.owner,s.publicId).run();
  sites.set(s.hostname,s);return s;
 }
 function command(site,hostname=site.hostname){return {invitationId:site.id,hostname,operationId:crypto.randomUUID()}}
 async function claimed(site){
  const q=command(site),r=await reserve(env,site.owner,q);
  assert.equal(r.status,'recorded');assert.equal(r.replayed,false);
  site.reservation=r.receipt;assert.deepEqual(r.receipt,{schema:1,hostname:site.hostname,bindingId:q.operationId,publicId:site.publicId,mappingVersion:1,state:'reserved'});
  assert.deepEqual(await read(env,site.owner,{invitationId:site.id}),{status:'current',reservation:r.receipt});
  return site;
 }
 async function putPublication(site,source,generation=1,accessRevision=1,expiresAt=expiry){
  authority.set(site.hostname,{...anchor(site.reservation),reservationVersion:1,source,state:'active',authorityRevision:generation,receiptId:'fixture-authority-'+site.id,publicationGeneration:generation,accessRevision,expiresAt});
  publication.set(site.publicId,{schema:1,publicId:site.publicId,publicationGeneration:generation,kind:'live',accessMode:'public',accessRevision,expiresAt});
  await live.put(liveKey(site),bytes(site,generation),{httpMetadata:{contentType:'text/html; charset=utf-8'},
   customMetadata:{kind:'live',publicId:site.publicId,generation:String(generation),accessMode:'public',accessRevision:String(accessRevision),expiresAt:String(expiresAt)}});
 }
 const observers={
  async readReservation({hostname}){const s=sites.get(hostname);if(!s)return null;
   const r=await read(env,s.owner,{invitationId:s.id});return {...r,policyVersion,observedAt:Date.now()};},
  async readAuthority({hostname}){const a=authority.get(hostname);return a?{...a,observedAt:Date.now()}:null},
  async readPublication({publicId}){const p=publication.get(publicId);return p?{...p,observedAt:Date.now()}:null}
 };
 const writer=create(env,observers);assert.ok(writer);
 const inviterRows=async()=>plain((await db.prepare('SELECT * FROM invitations ORDER BY id').all()).results);
 const eventRows=async()=>plain((await db.prepare('SELECT * FROM rehearsal_alias_event ORDER BY site_id,revision').all()).results);
 const hostRequest=(site,path='/')=>'https://'+site.hostname+path;
 async function guestRead(site,expected,method='GET',worker=guest,path='/',requestHost=site.hostname){
  const before={mapping:await snapshot(maps),live:await snapshot(live),events:await eventRows(),invitations:await inviterRows()};
  // Preserve the direct bridge's observed loopback Host denial as a real
  // negative. For intended synthetic hosts, use the separate fixture client;
  // it creates the native Request before the guest receives it.
  const response=requestHost===null
   ?await worker.fetch(hostRequest(site,path),{method,headers:{'If-None-Match':'*','Accept':'text/html'}})
   :await fixtureClient.fetch('https://fixture-client.test/',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({target:worker===wrongGuest?'guest-wrong-policy':'guest',url:hostRequest(site,path),method,host:requestHost})});
  assert.equal(response.status,expected===null?404:200);assert.equal(response.headers.get('Cache-Control'),'no-store, max-age=0');
  assert.equal(response.headers.get('Set-Cookie'),null);assert.equal(response.headers.get('Location'),null);assert.equal(response.headers.get('ETag'),null);
  if(expected!==null)assert.ok(response.headers.get('Content-Security-Policy').startsWith("default-src 'none'"));
  assert.equal(await response.text(),method==='HEAD'?'':expected===null?'Invitation not found.':expected);
  assert.deepEqual({mapping:await snapshot(maps),live:await snapshot(live),events:await eventRows(),invitations:await inviterRows()},before);
 }
 const school=await seed('sponsor-fixture'),paid=await seed('paid-fixture'),missing=await seed('missing-fixture'),expired=await seed('expired-fixture'),wrong=await seed('wrong-fixture'),unclaimed=await seed('unclaimed-fixture');
 const initialInvites=await inviterRows();
 assert.deepEqual(await reserve(env,paid.owner,command(school)),notApplied);
 assert.deepEqual(await reserve(env,school.owner,command(school,'live.'+base)),notApplied);
 for(const s of [school,paid,missing,expired,wrong])await claimed(s);
 const originalClaims=await eventRows();assert.equal(originalClaims.length,5);
 // Reservation only, even while fixture live HTML exists, is not publication.
 await putPublication(school,'synthetic-approved-sponsor');
 await putPublication(paid,'synthetic-verified-paid');
 await putPublication(missing,'synthetic-approved-sponsor');authority.delete(missing.hostname);
 await putPublication(expired,'synthetic-verified-paid',1,1,Date.now()-1000);
 await putPublication(wrong,'synthetic-verified-paid');authority.set(wrong.hostname,{...authority.get(wrong.hostname),publicId:paid.publicId});
 for(const s of [school,paid,missing,expired,wrong,unclaimed])await guestRead(s,null);
 for(const s of [missing,expired,wrong,unclaimed]){
  assert.deepEqual(await writer.apply(action(s)),notApplied);
  assert.equal((await maps.list({prefix:root(s.hostname)})).objects.length,0);
  await guestRead(s,null,'HEAD');
 }
 const stale=create(env,{...observers,async readAuthority(q){const a=await observers.readAuthority(q);return {...a,observedAt:1}}});
 assert.deepEqual(await stale.apply(action(school)),notApplied);
 assert.equal((await maps.list()).objects.length,0);
 const syntheticPublicationBefore=await snapshot(live);
 for(const s of [school,paid]){
  const expected=active(s.reservation,1,1,expiry);
  assert.deepEqual(await writer.apply(action(s)),{status:'recorded',replayed:false,projection:expected});
  await exactObject(maps,root(s.hostname)+'binding.json',anchor(s.reservation));
  await exactObject(maps,root(s.hostname)+'current.json',expected);
  await exactObject(maps,root(s.hostname)+'versions/1.json',expected);
  assert.deepEqual(await writer.apply(action(s)),{status:'recorded',replayed:true,projection:expected});
  await guestRead(s,bytes(s,1));await guestRead(s,bytes(s,1),'HEAD');await guestRead(s,bytes(s,1),'GET',guest,'/?source=fictional');
  await guestRead(s,null,'GET',wrongGuest);await guestRead(s,null,'GET',guest,'/app/');
  // Preserve the original default bridge mismatch as an explicit denial;
  // a deliberately wrong synthetic Host may not cross-map a valid URL.
  await guestRead(s,null,'GET',guest,'/',null);
  await guestRead(s,null,'GET',guest,'/',s===school?paid.hostname:school.hostname);
 }
 assert.deepEqual(await eventRows(),originalClaims);assert.deepEqual(await snapshot(live),syntheticPublicationBefore);
 assert.deepEqual(await inviterRows(),initialInvites);
 // New actual live generation with old projection must fail until exact new
 // separately authorized projection; same hostname resolves only fresh bytes.
 await putPublication(paid,'synthetic-verified-paid',2,2,expiry);
 await guestRead(paid,null);
 assert.deepEqual(await writer.apply(action(paid)),notApplied);
 const pV2=active(paid.reservation,2,2,expiry,2);
 assert.deepEqual(await writer.apply(action(paid,'activate',1)),{status:'recorded',replayed:false,projection:pV2});
 await exactObject(maps,root(paid.hostname)+'current.json',pV2);
 await exactObject(maps,root(paid.hostname)+'versions/1.json',active(paid.reservation,1,1,expiry));
 await guestRead(paid,bytes(paid,2));
 assert.deepEqual(await read(env,paid.owner,{invitationId:paid.id}),{status:'current',reservation:paid.reservation});
 assert.equal(pV2.reservationVersion,1);assert.equal(pV2.projectionVersion,2);
 // Local alias suspension must hide still-present public R2 bytes. No replay
 // or stale authority may reactivate the terminal held label.
 const a2=authority.get(paid.hostname);authority.set(paid.hostname,{...a2,state:'suspended',authorityRevision:3});
 const hold=terminal(paid.reservation,'suspended',3);
 assert.deepEqual(await writer.apply(action(paid,'suspend',2)),{status:'recorded',replayed:false,projection:hold});
 await exactObject(maps,root(paid.hostname)+'current.json',hold);
 const stillLive=await live.get(liveKey(paid));assert.equal(await stillLive.text(),bytes(paid,2));
 await guestRead(paid,null);await guestRead(paid,null,'HEAD');
 authority.set(paid.hostname,a2);
 assert.deepEqual(await writer.apply(action(paid,'activate',3)),notApplied);
 await guestRead(paid,null);
 // Actual private ledger retirement increments reservation revision, a
 // separate public terminal projection. Label cannot move to another owner.
 const ended=await retire(env,paid.owner,{invitationId:paid.id,bindingId:paid.reservation.bindingId,expectedMappingVersion:1,operationId:crypto.randomUUID()});
 assert.equal(ended.status,'recorded');assert.equal(ended.receipt.mappingVersion,2);assert.equal(ended.receipt.state,'retired');
 const tomb=terminal(paid.reservation,'retired',4);
 assert.deepEqual(await writer.apply(action(paid,'retire',3)),{status:'recorded',replayed:false,projection:tomb});
 await exactObject(maps,root(paid.hostname)+'current.json',tomb);
 await exactObject(maps,root(paid.hostname)+'versions/2.json',pV2);
 await exactObject(maps,root(paid.hostname)+'versions/3.json',hold);
 await guestRead(paid,null);await guestRead(paid,null,'HEAD');
 assert.deepEqual(await writer.apply(action(paid,'activate',4)),notApplied);
 assert.deepEqual(await reserve(env,unclaimed.owner,command(unclaimed,paid.hostname)),notApplied);
 assert.deepEqual(await read(env,unclaimed.owner,{invitationId:unclaimed.id}),{status:'unavailable'});
 await guestRead(school,bytes(school,1));await guestRead(paid,null);await guestRead(wrong,null);
 assert.equal((await eventRows()).length,originalClaims.length+1);
 assert.equal((await eventRows()).filter(r=>r.verb==='retire'&&r.site_id===paid.publicId).length,1);
 assert.deepEqual(await inviterRows(),initialInvites);
 t.diagnostic('Actual disposable owner-scoped D1 claim/retire + independently fictional sponsor/paid receipts + R2 writer + separate guest Workerd with no D1 binding. No production route, actual payment/authority, provider or hosted acceptance.');
});

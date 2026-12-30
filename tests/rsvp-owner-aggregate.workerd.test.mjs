import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {randomUUID,randomBytes} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {hashPassword} from 'better-auth/crypto';
import {handleAuth} from '../workers/application/auth.mjs';
import {readOwnerRsvpAggregate} from '../workers/application/rsvp-owner-aggregate.mjs';

// Disposable exact ordinary native schema and real verified fictional sessions.
// Already-recorded inert publication/financial/RSVP metadata only. No job,
// guest response API, publication, capture, consent collection or provider.
const origin='https://localhost:8788',owner='fictional-aggregate-owner',other='fictional-aggregate-other';
const missing={state:'unavailable',visits:'off'};
const zero={submittedHouseholds:0,attendingHouseholds:0,declinedHouseholds:0,cancelledHouseholds:0,attendingHeadcount:0,reservedHeadcount:0};
const totals={submittedHouseholds:4,attendingHouseholds:2,declinedHouseholds:1,cancelledHouseholds:1,attendingHeadcount:3,reservedHeadcount:11};
const run=(db,q,...a)=>db.prepare(q).bind(...a).run();
const first=(db,q,...a)=>db.prepare(q).bind(...a).first();
async function ddl(db,path){
 let b='',trigger=false;
 for(const line of(await fs.readFile(path,'utf8')).split(/\r?\n/)){
  const s=line.trim();if(!s||s.startsWith('--'))continue;b+=line+'\n';
  if(/^CREATE TRIGGER\b/i.test(s))trigger=true;
  if(s.endsWith(';')&&(!trigger||/\bEND;$/i.test(s))){await db.prepare(b).run();b='';trigger=false;}
 }
 assert.equal(b,'');
}

test('actual native owner RSVP counts: current scoped valid heads, consent unavailable and no individual tracking',{timeout:120000},async t=>{
 const egress=[];
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[
 {name:'rsvp',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:['DB'],r2Buckets:['PUBLISHED_HTML'],outboundService:'deny'},
 {name:'deny',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(req,env){return env.RECORD.fetch(req)}}',serviceBindings:{RECORD(req){egress.push(new URL(req.url).hostname);return new Response(null,{status:502})}}}
 ]}));t.after(async()=>{await mf.dispose();assert.deepEqual(egress,[])});
 const DB=await mf.getD1Database('DB','rsvp');
 for(const name of ['0001_auth','0002_invitations','0003_payments','0004_publication'])await ddl(DB,'workers/application/migrations/'+name+'.sql');
 await ddl(DB,'workers/application/optional-migrations/rsvp/0001.sql');
 const env={DB,APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),RSVP_PILOT:'enabled',RSVP_OWNER_AGGREGATE_LOCAL:'enabled'};
 const password='Fictional local aggregate only '+randomBytes(12).toString('hex'),cookies={};
 for(const who of [owner,other]){
  await run(DB,'INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)',who,'Fictional native user',who+'@example.invalid',Date.now(),Date.now());
  await run(DB,'INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)',randomUUID(),who,'credential',who,await hashPassword(password),Date.now(),Date.now());
  const login=await handleAuth(new Request(origin+'/api/auth/sign-in/email',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({email:who+'@example.invalid',password})}),env);
  assert.equal(login.status,200,await login.clone().text());cookies[who]=login.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');await login.body?.cancel();
  const session=await handleAuth(new Request(origin+'/api/auth/get-session?disableCookieCache=true',{headers:{cookie:cookies[who]}}),env);
  const value=await session.json();assert.equal(value.user.id,who);assert.equal(value.user.emailVerified,true);
 }
 async function createScope(who,generation=1){
  const siteId=randomUUID(),publicId=randomUUID(),revisionId=randomUUID(),order=randomUUID(),now=Date.now(),expires=now+3600000;
  const snap=JSON.stringify({templateId:'naadu',title:'Fictional inert metadata'});
  await run(DB,'INSERT INTO invitations VALUES(?,?,?,?,?,1,?,?)',siteId,who,publicId,'naadu',snap,now,now);
  await run(DB,'INSERT INTO revisions VALUES(?,?,1,?,?)',revisionId,siteId,snap,now);
  // Historical inert rows, not payment or publication operations.
  await run(DB,"INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at) VALUES(?,?,?,100,'INR','cashfree_sandbox',?,'paid',?,?)",order,siteId,revisionId,randomUUID(),now,expires);
  await run(DB,'INSERT INTO entitlements VALUES(?,?,?)',siteId,order,now);
  await run(DB,"INSERT INTO publication_jobs(invitation_id,generation,request_key,revision_id,kind,expires_at,work_state,next_attempt_at,created_at) VALUES(?,?,?,?,'live',?,'done',?,?)",siteId,generation,randomUUID(),revisionId,expires,now,now);
  await run(DB,"INSERT INTO publication_live VALUES(?,?,?,?,'live',?,?)",siteId,publicId,generation,revisionId,expires,now);
  await run(DB,'INSERT INTO rsvp_site_scopes VALUES(?,?,?,?)',siteId,generation,revisionId,who);
  return {siteId,publicId,ownerId:who,generation,revisionId};
 }
 const a=await createScope(owner),b=await createScope(other,2),now=Date.now();
 const event=async(s,key,version,enabled=1)=>run(DB,'INSERT INTO rsvp_event_versions(site_id,generation,revision_id,event_key,version,enabled,deadline_ms,details_json,questions_json) VALUES(?,?,?,?,?,?,?,?,?)',s.siteId,s.generation,s.revisionId,key,version,enabled,now+100000,'{"fictional":"event metadata omitted"}','[]');
 const h=async(s,key,active=1,expiry=now+100000)=>run(DB,'INSERT INTO rsvp_households VALUES(?,?,?,?,?,?,?,?,?)',s.siteId,s.generation,s.revisionId,key,1,'Fictional private label '+key,active?randomBytes(32).toString('hex'):null,active,expiry);
 const g=async(s,key,eventId,version,active=1)=>run(DB,'INSERT INTO rsvp_grant_versions(site_id,generation,household_id,event_key,version,active,guests_json,companion_limit) VALUES(?,?,?,?,?,?,?,?)',s.siteId,s.generation,key,eventId,version,active,'[]',1);
 const r=async(s,key,eventId,version,cv,gv,status,count)=>run(DB,'INSERT INTO rsvp_responses(site_id,generation,household_id,event_key,version,config_version,grant_version,request_id,request_digest,status,attendees_json,companions_json,answers_json,headcount) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',s.siteId,s.generation,key,eventId,version,cv,gv,randomUUID(),randomBytes(32).toString('hex'),status,JSON.stringify(Array.from({length:count},(_,i)=>'fictional-private-member-'+i)),'[]','{"private":"not a metric"}',count);
 await event(a,'main',1);await event(a,'main',2);await event(a,'empty',1);await event(a,'simple',1);await event(a,'disabled',1);await event(b,'main',1);
 for(const key of ['attend','decline','cancel','expired-bearer','stale-config','stale-grant','revoked-grant','revoked-household','none']){
  await h(a,key,key==='revoked-household'?0:1,key==='expired-bearer'?now-50:now+100000);
  await g(a,key,'main',1);
 }
 await r(a,'attend','main',1,1,1,'attending',3);
 await r(a,'attend','main',2,2,1,'attending',2);
 await r(a,'decline','main',1,2,1,'declined',0);
 await r(a,'cancel','main',1,2,1,'attending',1);
 await r(a,'cancel','main',2,2,1,'cancelled',0);
 await r(a,'expired-bearer','main',1,2,1,'attending',1);
 await r(a,'stale-config','main',1,1,1,'attending',4);
 await r(a,'stale-grant','main',1,2,1,'attending',4);await g(a,'stale-grant','main',2);
 await r(a,'revoked-grant','main',1,2,1,'attending',4);await g(a,'revoked-grant','main',2,0);
 await r(a,'revoked-household','main',1,2,1,'attending',4);
 // One household attends three, another declines, one never replies.
 for(const key of ['attend','decline','none'])await g(a,key,'simple',1);
 await r(a,'attend','simple',1,1,1,'attending',3);await r(a,'decline','simple',1,1,1,'declined',0);
 // Previously enabled invitation event retains one fictional reply when disabled.
 await g(a,'attend','disabled',1);await r(a,'attend','disabled',1,1,1,'attending',2);
 await h(b,'other');await g(b,'other','main',1);await r(b,'other','main',1,1,1,'attending',5);
 // Explicit fictional resolver is allowlisted to the two pre-recorded exact
 // scope tuples, verifies actual current native D1 publication view, owner.
 // It does NOT implement actual authoritative R2 publication/delivery or privacy.
 const bindings=[a,b];
 const resolveCurrentPublication=async({siteId,actor})=>{
  const expected=bindings.find(p=>p.siteId===siteId&&p.ownerId===actor.id);
  if(!expected)return null;
  const x=await first(DB,'SELECT site_id,public_id,owner_id,generation,revision_id FROM rsvp_available_publications WHERE site_id=?',siteId);
  if(!x)return null;
  const scope={siteId:x.site_id,publicId:x.public_id,ownerId:x.owner_id,generation:x.generation,revisionId:x.revision_id};
  return Object.keys(expected).every(k=>expected[k]===scope[k])?scope:null;
 };
 let mode='allowed',policyCalls=0;
 const readDisclosurePolicy=async({scope,eventId,eventVersion,candidate})=>{
  policyCalls++;
  const current=bindings.find(p=>Object.keys(p).every(k=>p[k]===scope[k]));
  if(!current||!['main','empty','disabled','simple'].includes(eventId))return null;
  assert.ok(candidate===null||Object.keys(candidate).sort().join(',')===Object.keys(zero).sort().join(','));
  if(mode==='missing')return null;
  // Fictional policy decision explicitly bound to exact tuple/event version.
  // No guessed real threshold, collection, retention period or guest consent.
  return {state:mode==='suppressed-after-count'&&candidate?'suppressed':mode==='denied'?'denied':'allowed',scope:{...current},eventId,eventVersion,
   consentRevision:mode==='changed-after-count'&&candidate?'fictional-consent-new':'fictional-consent-current',
   retentionRevision:'fictional-retention-current',suppressionRevision:'fictional-suppression-current'};
 };
 const read=(s=a,eventId='main',who=owner,extra={},e=env)=>readOwnerRsvpAggregate(new Request(origin+'/app/',{headers:{cookie:cookies[who]||''}}),e,{siteId:s.siteId,eventId,resolveCurrentPublication,readDisclosurePolicy,...extra});
 const before=await Promise.all(['rsvp_responses','rsvp_grant_versions','rsvp_households','payment_orders','entitlements','publication_jobs','publication_live'].map(async table=>(await first(DB,'SELECT count(*) n FROM '+table)).n));
 assert.deepEqual(await read(a,'main',owner,{}, {...env,RSVP_OWNER_AGGREGATE_LOCAL:undefined}),missing);
 assert.deepEqual(await read(a,'main',owner,{}, {...env,RSVP_PILOT:undefined}),missing);
 assert.deepEqual(await read(a,'main',owner,{readDisclosurePolicy:undefined}),missing);
 assert.deepEqual(await read(a,'main',owner,{resolveCurrentPublication:undefined}),missing);
 assert.deepEqual(await read(a,'main','signed-out'),missing);
 assert.deepEqual(await read(a,'main',other),missing);
 assert.deepEqual(await read(a,'main',other,{resolveCurrentPublication:async()=>a}),missing);
 assert.deepEqual(await read(a,'main',owner,{resolveCurrentPublication:async()=>({...a,generation:8})}),missing);
 assert.equal(policyCalls,0);
 // Show an enabled event with one previous reply, then stage its disabled
 // configuration as inert fixture data. The read itself must not alter it.
 assert.deepEqual(await read(a,'disabled'),{state:'available',eventId:'disabled',eventVersion:1,counts:{...zero,submittedHouseholds:1,attendingHouseholds:1,attendingHeadcount:2,reservedHeadcount:2},visits:'off'});
 await event(a,'disabled',2,0);
 const retained=()=>first(DB,`SELECT
   (SELECT COUNT(*) FROM rsvp_event_versions WHERE site_id=? AND generation=? AND event_key='disabled') AS configs,
   (SELECT COUNT(*) FROM rsvp_response_heads WHERE site_id=? AND generation=? AND event_key='disabled') AS replies,
   (SELECT SUM(headcount) FROM rsvp_capacity_usage WHERE site_id=? AND generation=? AND event_key='disabled') AS reserved`,a.siteId,a.generation,a.siteId,a.generation,a.siteId,a.generation);
 const retainedBefore=await retained();
 assert.deepEqual(retainedBefore,{configs:2,replies:1,reserved:2});
 const beforeDisabledRead=policyCalls;
 assert.deepEqual(await read(a,'disabled'),missing);
 assert.equal(policyCalls,beforeDisabledRead);
 assert.deepEqual(await retained(),retainedBefore);
 // Exercise the actual resolver on disposable R2, including publication loss
 // between the initial policy decision and the second scope check.
 const bucket=await mf.getR2Bucket('PUBLISHED_HTML','rsvp');
 const storage={...env,PUBLISHED_HTML:bucket};
 const key='live/'+a.publicId+'/index.html';
 const pub=await first(DB,'SELECT expires_at FROM publication_live WHERE invitation_id=?',a.siteId);
 const marker='<!doctype html>\n<!-- sv:1:'+a.publicId.replaceAll('-','%2D')+':1:live:'+a.revisionId.replaceAll('-','%2D')+':'+pub.expires_at+' -->\n';
 const bytes=marker+'fictional';
 const metadata={publicId:a.publicId,generation:'1',revisionId:a.revisionId,kind:'live',expiresAt:String(pub.expires_at),
   sha256:Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(bytes))).toString('hex')};
 const readNativeAggregate=(policy=readDisclosurePolicy)=>read(a,'empty',owner,{resolveCurrentPublication:undefined,readDisclosurePolicy:policy},storage);
 assert.deepEqual(await readNativeAggregate(),missing);
 await bucket.put(key,bytes+'changed',{customMetadata:metadata});
 assert.deepEqual(await readNativeAggregate(),missing);
 await bucket.put(key,bytes,{customMetadata:metadata});
 assert.deepEqual(await readNativeAggregate(),{state:'available',eventId:'empty',eventVersion:1,counts:zero,visits:'off'});
 assert.deepEqual(await readNativeAggregate(async input=>{
   const decision=await readDisclosurePolicy(input);
   await bucket.delete(key);
   return decision;
 }),missing);

 // A second disclosure callback may complete while the same publication is withdrawn.
 // The last D1 count read alone cannot prove guest delivery remains current.
 await bucket.put(key,bytes,{customMetadata:metadata});
 let finalPolicyCalls=0;
 assert.deepEqual(await readNativeAggregate(async input=>{
   const decision=await readDisclosurePolicy(input);
   finalPolicyCalls++;
   if(input.candidate!==null)await bucket.delete(key);
   return decision;
 }),missing);
 assert.equal(finalPolicyCalls,2);
 assert.equal(await bucket.head(key),null);

 assert.deepEqual(await read(),{state:'available',eventId:'main',eventVersion:2,counts:totals,visits:'off'});
 assert.deepEqual(await read(a,'empty'),{state:'available',eventId:'empty',eventVersion:1,counts:zero,visits:'off'});
 assert.deepEqual(await read(a,'simple'),{state:'available',eventId:'simple',eventVersion:1,counts:{...zero,submittedHouseholds:2,attendingHouseholds:1,declinedHouseholds:1,attendingHeadcount:3,reservedHeadcount:3},visits:'off'});
 assert.deepEqual(await read(a,'disabled'),missing);assert.deepEqual(await read(a,'unknown'),missing);
 assert.deepEqual(await read(b,'main',other),{state:'available',eventId:'main',eventVersion:1,counts:{...zero,submittedHouseholds:1,attendingHouseholds:1,attendingHeadcount:5,reservedHeadcount:5},visits:'off'});
 for(const state of ['missing','denied','suppressed-after-count','changed-after-count']){
  mode=state;assert.deepEqual(await read(),missing);
 }
 mode='allowed';
 // Scope recheck fails if trusted current authority no longer confirms same tuple.
 let observed=0;assert.deepEqual(await read(a,'main',owner,{resolveCurrentPublication:async input=>++observed===1?resolveCurrentPublication(input):null}),missing);
 // Actual native session expiry after initial policy but before final D1 read.
 const native=await handleAuth(new Request(origin+'/api/auth/get-session?disableCookieCache=true',{headers:{cookie:cookies[owner]}}),env);
 const session=(await native.json()).session;
 const old=await first(DB,'SELECT expiresAt FROM session WHERE id=?',session.id);
 const revoked=async input=>{if(input.candidate)await run(DB,'UPDATE session SET expiresAt=? WHERE id=?',new Date(0).toISOString(),session.id);return readDisclosurePolicy(input)};
 assert.deepEqual(await read(a,'main',owner,{readDisclosurePolicy:revoked}),missing);
 await run(DB,'UPDATE session SET expiresAt=? WHERE id=?',old.expiresAt,session.id);
 assert.deepEqual(await read(),{state:'available',eventId:'main',eventVersion:2,counts:totals,visits:'off'});
 const after=await Promise.all(['rsvp_responses','rsvp_grant_versions','rsvp_households','payment_orders','entitlements','publication_jobs','publication_live'].map(async table=>(await first(DB,'SELECT count(*) n FROM '+table)).n));assert.deepEqual(after,before);
 assert.deepEqual((await DB.prepare('PRAGMA foreign_key_check').all()).results,[]);
 assert.deepEqual(await retained(),retainedBefore);
 assert.deepEqual(egress,[]);
 t.diagnostic('Actual optional RSVP native D1: current latest valid response counts scoped to owner/publication/event, stale grant/config excluded from current replies but active prior reservation retained; explicit revocation excluded; zero distinct from missing/suppressed/withdrawn policy, native session expiry and scope recheck fail closed; no raw guest details or tracking.');
});

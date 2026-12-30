import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readEventRegistrationDraftCapabilities,readEventRegistrationDraft,saveEventRegistrationDraft} from '../workers/application/event-registration-drafts.mjs';

// Exact disabled private organizer draft persistence, disposable native DB.
// Pre-recorded fictional verified sessions and registry, no actual owner,
// event association, payment, admission, provider or external network.
const origin='https://localhost:8787',owner='fictional-owner',session='fictional-session';
const site='00000000-0000-4000-8000-000000000001',registration='00000000-0000-4000-8000-000000000002';
const policy=async({requestReceivedAt})=>({enabled:true,revision:1,recordedAt:1,observedAt:Math.max(Date.now(),requestReceivedAt),currency:'INR',precision:2,minTicketMinor:100,maxTicketMinor:10000,maxCapacity:10,quantityLimit:2,feeMinor:0,feePayer:'organizer',feeBasis:'per_registration',reservationTtlMs:30000,maxDeadlineHorizonMs:3650*86400000,nameLimit:80,maxEvents:3,allowDuplicateNames:false});
const opts={request:new Request(origin+'/fictional-zone-draft'),ownerId:owner,sessionId:session,invitationId:site,eventKey:registration,readPolicy:policy,namedRegistration:true};
const env=db=>({DB:db,APP_ENV:'development',APP_ORIGIN:origin,AUTH_LOCAL_DEV:'true',EVENT_REGISTRATION_DRAFT_LOCAL:'true'});
const run=(db,sql,...a)=>db.prepare(sql).bind(...a).run();
const all=async(db,sql,...a)=>(await db.prepare(sql).bind(...a).all()).results;
const count=async(db,table)=>(await all(db,'SELECT count(*) n FROM '+table))[0].n;
const failure=(status,code)=>e=>e?.status===status&&e?.code===code;
// Read-only fixture transport: actual native .all() executes first, then the
// envelope is altered to simulate unavailable/malformed storage readback.
function faultyRead(db,match,alter){
 let seen=0;
 return {get seen(){return seen},batch:db.batch.bind(db),prepare(sql){
  const s=db.prepare(sql);
  if(!match(sql))return s;
  return {bind(...args){const bound=s.bind(...args);return {async all(){const r=await bound.all();assert.equal(r.success,true);seen++;return alter(r)}}}};
 }};
}
const readOutcome=async action=>{try{await action();return 'unexpected-success'}catch(e){return e?.status+':'+e?.code}};
const simple=s=>s.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean);
const annotated=s=>s.split(/^-- @statement\s*$/m).slice(1).map(x=>x.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean);
const draft=(configRef,expectedVersion,registrationDeadlineMs,deadlineZone)=>({...opts,configRef,expectedVersion,ticketMinor:1234,capacity:5,registrationDeadlineMs,...(deadlineZone===undefined?{}:{deadlineZone})});
const local='2030-11-03T01:30:00.000';
const fold=(offsetMinutes,registrationDeadlineMs)=>({contract:'registration-deadline-zone/v1',localDateTime:local,timeZone:'America/New_York',offsetMinutes,registrationDeadlineMs});
const earlier=fold(-240,Date.parse('2030-11-03T05:30:00Z')),later=fold(-300,Date.parse('2030-11-03T06:30:00Z'));
test('native additive disabled deadline zone receipt, exact legacy UTC, current scope and atomic version CAS',{timeout:120000},async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'zone-draft',modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',compatibilityDate:'2026-12-10',d1Databases:{DB:'zone-draft'},outboundService:'denied'},{name:'denied',modules:true,script:'export default {fetch(){throw Error("fixture egress denied")}}',compatibilityDate:'2026-12-10'}]}));t.after(()=>mf.dispose());
 const db=await mf.getD1Database('DB','zone-draft'),old=env(db),on={...old,EVENT_REGISTRATION_DEADLINE_ZONE_LOCAL:'true'};
 for(const p of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'])await db.batch(simple(await fs.readFile('workers/application/migrations/'+p,'utf8')).map(x=>db.prepare(x)));
 for(const p of ['0001.sql','0002_offer_drafts.sql','0003_named_drafts.sql'])await db.batch(annotated(await fs.readFile('workers/application/optional-migrations/event-registration/'+p,'utf8')).map(x=>db.prepare(x)));
 const now=Date.now();
 await run(db,'INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)',owner,'Fictional','fictional@example.invalid',1,now,now);
 await run(db,'INSERT INTO session(id,expiresAt,token,createdAt,updatedAt,userId) VALUES(?,?,?,?,?,?)',session,now+3600000,'fixture-token',now,now,owner);
 await run(db,'INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',site,owner,'fictional-public-id','naadu','{}',now,now);
 await run(db,'INSERT INTO event_registration_named_ids VALUES(?,?,?,?,?,?,?)',registration,site,owner,'00000000-0000-4000-8000-000000000003','Fictional programme','a'.repeat(64),now);
 await run(db,'INSERT INTO event_registration_name_versions VALUES(?,?,?,?,?)',registration,1,'Fictional programme','a'.repeat(64),now);
 const {eventKey:_eventKey,namedRegistration:_namedRegistration,...capScope}=opts;
 await assert.rejects(readEventRegistrationDraftCapabilities(on,capScope),failure(503,'registration_draft_storage_unavailable'));
 await assert.rejects(readEventRegistrationDraft(on,opts),failure(503,'registration_draft_storage_unavailable'));
 const empty=await readEventRegistrationDraft(old,opts),ref=empty.configRef;
 assert.equal(Object.hasOwn(empty,'deadlineZoneAvailable'),false);
 const utcMs=Date.parse('2030-10-01T10:20:30.456Z');
 const v1=await saveEventRegistrationDraft(old,draft(ref,0,utcMs));
 assert.equal(v1.version,1);assert.equal(v1.draft.registrationDeadlineMs,utcMs);assert.equal(Object.hasOwn(v1.draft,'deadlineZone'),false);
 const oldRows=await all(db,'SELECT * FROM event_registration_offer_draft_versions ORDER BY version');
 await db.batch(annotated(await fs.readFile('workers/application/optional-migrations/event-registration/0004_deadline_zone.sql','utf8')).map(x=>db.prepare(x)));
 const legacy=await readEventRegistrationDraft(on,opts),cap=await readEventRegistrationDraftCapabilities(on,capScope);
 assert.equal(cap.deadlineZoneAvailable,true);assert.equal(legacy.deadlineZoneAvailable,true);assert.equal(legacy.draft.registrationDeadlineMs,utcMs);assert.equal(Object.hasOwn(legacy.draft,'deadlineZone'),false);
 const afterMigration=await all(db,'SELECT * FROM event_registration_offer_draft_versions ORDER BY version');
 assert.deepEqual(Object.fromEntries(Object.keys(oldRows[0]).map(k=>[k,afterMigration[0][k]])),oldRows[0]);
 assert.ok(['deadline_zone_contract','deadline_local_datetime','deadline_time_zone','deadline_offset_minutes'].every(k=>afterMigration[0][k]===null));
 const outcomes=[];
 const match=sql=>sql.startsWith('SELECT deadline_zone_contract,deadline_local_datetime,deadline_time_zone,deadline_offset_minutes')&&sql.endsWith('LIMIT 0');
 const cases=[r=>({...r,success:false,results:[]}),r=>({results:r.results}),r=>({...r,results:null}),r=>({...r,results:[{}]})];
 for(const alter of cases){
  const fault=faultyRead(db,match,alter),e={...on,DB:fault};
  outcomes.push(await readOutcome(()=>readEventRegistrationDraftCapabilities(e,capScope)),await readOutcome(()=>readEventRegistrationDraft(e,opts)));
  assert.equal(fault.seen,2);
 }
 const saveFault=faultyRead(db,match,cases[0]);
 outcomes.push(await readOutcome(()=>saveEventRegistrationDraft({...on,DB:saveFault},draft(ref,1,earlier.registrationDeadlineMs,earlier))));
 assert.equal(saveFault.seen,1);
 assert.deepEqual(outcomes,outcomes.map(()=> '503:registration_draft_storage_unavailable'));
 assert.deepEqual(await all(db,'SELECT * FROM event_registration_offer_draft_versions ORDER BY version'),afterMigration);

 await assert.rejects(saveEventRegistrationDraft(on,draft(ref,1,utcMs)),failure(400,'invalid_registration_deadline_zone'));
 for(const candidate of [{...earlier,offsetMinutes:null},{...earlier,offsetMinutes:-300},{...earlier,registrationDeadlineMs:later.registrationDeadlineMs},{...earlier,timeZone:'Invalid/Fictional'}])
  await assert.rejects(saveEventRegistrationDraft(on,draft(ref,1,earlier.registrationDeadlineMs,candidate)),failure(400,'invalid_registration_deadline_zone'));
 assert.equal(await count(db,'event_registration_offer_draft_versions'),1);
 const v2=await saveEventRegistrationDraft(on,draft(ref,1,earlier.registrationDeadlineMs,earlier));
 assert.equal(v2.version,2);assert.equal(v2.registrationEnabled,false);assert.equal(v2.draft.deadlineZoneStatus,'stored');assert.deepEqual(v2.draft.deadlineZone,earlier);
 assert.equal(v2.draft.registrationDeadlineMs,earlier.registrationDeadlineMs);
 const offRead=await readEventRegistrationDraft(old,opts);
 assert.equal(Object.hasOwn(offRead,'deadlineZoneAvailable'),false);assert.deepEqual(offRead.draft.deadlineZone,earlier);
 await assert.rejects(saveEventRegistrationDraft(old,draft(ref,2,earlier.registrationDeadlineMs)),failure(409,'registration_deadline_zone_unavailable'));
 await assert.rejects(saveEventRegistrationDraft(old,draft(ref,2,later.registrationDeadlineMs,later)),failure(409,'registration_deadline_zone_unavailable'));
 await assert.rejects(saveEventRegistrationDraft(on,draft(ref,1,later.registrationDeadlineMs,later)),failure(409,'registration_draft_version_changed'));
 const race=await Promise.allSettled([saveEventRegistrationDraft(on,draft(ref,2,earlier.registrationDeadlineMs,earlier)),saveEventRegistrationDraft(on,draft(ref,2,later.registrationDeadlineMs,later))]);
 assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
 assert.ok(failure(409,'registration_draft_version_changed')(race.find(x=>x.status==='rejected').reason));
 const winner=race.find(x=>x.status==='fulfilled').value;assert.equal(winner.version,3);assert.deepEqual(await readEventRegistrationDraft(on,opts),winner);
 const rows=await all(db,'SELECT * FROM event_registration_offer_draft_versions ORDER BY version');
 assert.equal(rows.length,3);
 assert.deepEqual(Object.fromEntries(Object.keys(oldRows[0]).map(k=>[k,rows[0][k]])),oldRows[0]);
 assert.ok(['deadline_zone_contract','deadline_local_datetime','deadline_time_zone','deadline_offset_minutes'].every(k=>rows[0][k]===null));
 assert.equal(rows[1].registration_deadline_ms,earlier.registrationDeadlineMs);assert.equal(rows[1].deadline_offset_minutes,-240);
 assert.equal(rows[2].registration_deadline_ms,winner.draft.deadlineZone.registrationDeadlineMs);assert.equal(rows[2].deadline_offset_minutes,winner.draft.deadlineZone.offsetMinutes);
 assert.ok(rows.every(r=>r.state==='draft-disabled'));
 // Emulate an old binary's INSERT using precisely the pre-0004 columns.
 const legacyColumns=Object.keys(oldRows[0]);
 const appendLegacy=async(source,changes)=>{const row={...source,...changes};return run(db,'INSERT INTO event_registration_offer_draft_versions ('+legacyColumns.join(',')+') VALUES ('+legacyColumns.map(()=>'?').join(',')+')',...legacyColumns.map(k=>row[k]));};
 const unrelated='00000000-0000-4000-8000-000000000004';
 await run(db,'INSERT INTO event_registration_named_ids VALUES(?,?,?,?,?,?,?)',unrelated,site,owner,'00000000-0000-4000-8000-000000000005','Other fictional programme','b'.repeat(64),now);
 await run(db,'INSERT INTO event_registration_name_versions VALUES(?,?,?,?,?)',unrelated,1,'Other fictional programme','b'.repeat(64),now);
 await appendLegacy(oldRows[0],{event_key:unrelated,version:1});
 await appendLegacy(oldRows[0],{event_key:unrelated,version:2});
 const legacyAppends=await all(db,'SELECT * FROM event_registration_offer_draft_versions WHERE event_key=? ORDER BY version',unrelated);
 assert.equal(legacyAppends.length,2);
 assert.ok(legacyAppends.every(r=>r.deadline_zone_contract===null&&r.registration_deadline_ms===utcMs));
 await assert.rejects(appendLegacy(rows[2],{version:4}),/registration draft deadline zone required/);
 assert.deepEqual(await all(db,'SELECT * FROM event_registration_offer_draft_versions WHERE event_key=? ORDER BY version',registration),rows);
 await assert.rejects(run(db,'UPDATE event_registration_offer_draft_versions SET deadline_time_zone=NULL WHERE version=2'),/immutable registration draft/);
 for(const table of ['event_registration_offer_versions','event_registration_reservations','payment_orders','payment_captures','entitlements','publication_jobs','publication_live','preview_grants','media','revisions'])assert.equal(await count(db,table),0,table);
 assert.deepEqual(await all(db,'PRAGMA foreign_key_check'),[]);
});

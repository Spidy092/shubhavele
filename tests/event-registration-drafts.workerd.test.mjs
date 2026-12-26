import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readEventRegistrationDraftCapabilities,readEventRegistrationDraft,saveEventRegistrationDraft} from '../workers/application/event-registration-drafts.mjs';

// Local disposable native data proof; no real account/session/seller, no
// checkout, active offer authoring, payment/admission, or external request.
const migrations=['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'];
const simple=s=>s.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean);
const annotated=s=>s.split(/^-- @statement\s*$/m).slice(1).map(x=>x.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean);
const origin='https://localhost:8787',owner='fictional-organizer',session='fictional-organizer-session',site='00000000-0000-4000-8000-000000000001',eventKey='fictional-event';
const run=(db,sql,...a)=>db.prepare(sql).bind(...a).run();
const all=async(db,sql,...a)=>(await db.prepare(sql).bind(...a).all()).results;
const count=async(db,table)=>(await all(db,'SELECT count(*) n FROM '+table))[0].n;
const failure=(status,code)=>e=>e?.status===status&&e?.code===code;
const policy=(overrides={})=>async ({requestReceivedAt})=>({enabled:true,revision:1,recordedAt:1,observedAt:Math.max(Date.now(),requestReceivedAt),currency:'INR',precision:2,minTicketMinor:100,maxTicketMinor:10000,maxCapacity:10,quantityLimit:2,feeMinor:11,feePayer:'organizer',feeBasis:'per_registration',reservationTtlMs:30000,maxDeadlineHorizonMs:120000,nameLimit:80,maxEvents:3,allowDuplicateNames:false,...overrides});
const env=db=>({DB:db,APP_ENV:'development',APP_ORIGIN:origin,AUTH_LOCAL_DEV:'true',EVENT_REGISTRATION_DRAFT_LOCAL:'true'});
const opts=(readPolicy=policy())=>({request:new Request(origin+'/fictional-organizer-draft'),ownerId:owner,sessionId:session,invitationId:site,eventKey,readPolicy});
const save=(o,configRef,expectedVersion,ticketMinor=1234,capacity=5,registrationDeadlineMs=Date.now()+60000)=>({...o,configRef,expectedVersion,ticketMinor,capacity,registrationDeadlineMs});
test('native immutable disabled organizer draft CAS, explicit config/deadline/session, active offer and finance untouched',{timeout:120000},async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'organizer-draft',modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',compatibilityDate:'2026-12-10',d1Databases:{DB:'organizer-draft'},outboundService:'denied'},{name:'denied',modules:true,script:'export default {fetch(){throw Error("fixture egress denied")}}',compatibilityDate:'2026-12-10'}]}));t.after(()=>mf.dispose());
 const db=await mf.getD1Database('DB','organizer-draft'),e=env(db),o=opts();
 for(const path of migrations)await db.batch(simple(await fs.readFile('workers/application/migrations/'+path,'utf8')).map(x=>db.prepare(x)));
 await db.batch(annotated(await fs.readFile('workers/application/optional-migrations/event-registration/0001.sql','utf8')).map(x=>db.prepare(x)));
 const now=Date.now();
 await run(db,'INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)',owner,'Fictional','fictional@example.invalid',1,now,now);
 await run(db,'INSERT INTO session(id,expiresAt,token,createdAt,updatedAt,userId) VALUES(?,?,?,?,?,?)',session,now+3600000,'fictional-token-only',now,now,owner);
 await run(db,'INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',site,owner,'fictional-public-id','naadu','{}',now,now);
 // Pre-record a fictional active-offer row solely to prove authoring never
 // changes its current availability, revision, price or capacity.
 await run(db,'INSERT INTO event_registration_offer_versions VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',site,owner,eventKey,1,1,'INR',2,999,0,'attendee','per_ticket',3,2,60000);
 const {eventKey:_eventKey,...capScope}=o;
 await assert.rejects(readEventRegistrationDraftCapabilities(e,capScope),failure(503,'registration_draft_storage_unavailable'));
 await db.batch(annotated(await fs.readFile('workers/application/optional-migrations/event-registration/0002_offer_drafts.sql','utf8')).map(x=>db.prepare(x)));
 const capability=await readEventRegistrationDraftCapabilities(e,capScope);
 assert.deepEqual(Object.keys(capability).sort(),['available','configRef','limits','registrationEnabled','state']);
 assert.equal(capability.available,true);assert.equal(capability.registrationEnabled,false);assert.equal(capability.state,'draft-disabled');
 for(const bad of [{...e,EVENT_REGISTRATION_DRAFT_LOCAL:'false'},{...e,APP_ENV:'production'}])
  await assert.rejects(readEventRegistrationDraftCapabilities(bad,capScope),failure(404,'not_found'));
 await assert.rejects(readEventRegistrationDraftCapabilities(e,{...capScope,sessionId:'fictional-invalid'}),failure(401,'verified_sign_in_required'));
 await assert.rejects(readEventRegistrationDraftCapabilities(e,{...capScope,invitationId:'00000000-0000-4000-8000-000000000099'}),failure(404,'not_found'));
 await assert.rejects(readEventRegistrationDraftCapabilities(e,{...capScope,readPolicy:policy({enabled:false})}),failure(503,'registration_draft_configuration_unavailable'));
 assert.equal(await count(db,'event_registration_offer_draft_versions'),0);
 const active=await all(db,'SELECT * FROM event_registration_offer_versions');
 const original=await all(db,'SELECT * FROM invitations');
 for(const bad of [{...e,EVENT_REGISTRATION_DRAFT_LOCAL:'false'},{...e,APP_ENV:'production'}])await assert.rejects(readEventRegistrationDraft(bad,o),failure(404,'not_found'));
 await assert.rejects(readEventRegistrationDraft(e,{...o,readPolicy:undefined}),failure(404,'not_found'));
 await assert.rejects(readEventRegistrationDraft(e,{...o,request:new Request('https://localhost:8788/fictional')}),failure(404,'not_found'));
 await assert.rejects(readEventRegistrationDraft(e,{...o,sessionId:'fictional-invalid'}),failure(401,'verified_sign_in_required'));
 await assert.rejects(readEventRegistrationDraft(e,{...o,invitationId:'00000000-0000-4000-8000-000000000099'}),failure(404,'not_found'));
 for(const p of [policy({enabled:false}),policy({currency:null}),policy({feePayer:null}),policy({feeBasis:null}),policy({reservationTtlMs:null}),policy({maxDeadlineHorizonMs:null}),policy({observedAt:0})])
  await assert.rejects(readEventRegistrationDraft(e,opts(p)),failure(503,'registration_draft_configuration_unavailable'));
 const empty=await readEventRegistrationDraft(e,o);
 assert.equal(empty.version,0);assert.equal(empty.draft,null);assert.equal(empty.registrationEnabled,false);assert.equal(empty.state,'draft-disabled');
 const ref=empty.configRef;assert.equal(capability.configRef,ref);
 assert.equal((await readEventRegistrationDraft(e,o)).configRef,ref);
 for(const i of [save(o,ref,0,99),save(o,ref,0,10001),save(o,ref,0,1234,11),save(o,ref,0,1234,1),save(o,ref,0,1234,5,Date.now()-1),save(o,ref,0,1234,5,Date.now()+1200010)])
  await assert.rejects(saveEventRegistrationDraft(e,i),failure(400,'invalid_registration_draft_terms'));
 await assert.rejects(saveEventRegistrationDraft(e,{...save(o,ref,0),enabled:true}),failure(400,'invalid_registration_draft_request'));
 await assert.rejects(saveEventRegistrationDraft(e,save(o,'0'.repeat(64),0)),failure(409,'registration_draft_configuration_changed'));
 assert.equal(await count(db,'event_registration_offer_draft_versions'),0);
 const first=await saveEventRegistrationDraft(e,save(o,ref,0));
 assert.equal(first.version,1);assert.equal(first.registrationEnabled,false);assert.equal(first.draft.state,'draft-disabled');
 assert.equal(first.draft.ticketMinor,1234);assert.equal(first.draft.capacity,5);assert.equal(first.draft.feeMinor,11);assert.equal(first.draft.feePayer,'organizer');
 assert.deepEqual(await readEventRegistrationDraft(e,o),first);
 assert.deepEqual(await readEventRegistrationDraftCapabilities(e,capScope),capability);
 const race=await Promise.allSettled([saveEventRegistrationDraft(e,save(o,ref,1,2222)),saveEventRegistrationDraft(e,save(o,ref,1,3333))]);
 assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
 assert.ok(failure(409,'registration_draft_version_changed')(race.find(x=>x.status==='rejected').reason));
 const latest=await readEventRegistrationDraft(e,o);assert.equal(latest.version,2);assert.ok([2222,3333].includes(latest.draft.ticketMinor));
 let read=0;
 const changed=opts(async params=>policy(read++?{revision:2,feeMinor:12}:{})(params));
 await assert.rejects(saveEventRegistrationDraft(e,save(changed,ref,2)),failure(409,'registration_draft_configuration_changed'));
 assert.equal(await count(db,'event_registration_offer_draft_versions'),2);
 // Current session fence expires right before physical INSERT; no draft mutates.
 const held={prepare(sql){const p=db.prepare(sql);if(!sql.startsWith('INSERT INTO event_registration_offer_draft_versions'))return p;
  return {bind(...a){const q=p.bind(...a);return {async first(){await run(db,'UPDATE session SET expiresAt=? WHERE id=?',now-1,session);return q.first();}};}};}};
 await assert.rejects(saveEventRegistrationDraft(env(held),save(o,ref,2)),failure(401,'verified_sign_in_required'));
 const rows=await all(db,'SELECT * FROM event_registration_offer_draft_versions ORDER BY version');
 assert.equal(rows.length,2);assert.ok(rows.every(x=>x.state==='draft-disabled'));
 assert.equal(rows[0].ticket_minor,1234);assert.equal(rows[1].ticket_minor,latest.draft.ticketMinor);
 await assert.rejects(run(db,'UPDATE event_registration_offer_draft_versions SET ticket_minor=1 WHERE version=1'),/immutable registration draft/);
 assert.deepEqual(await all(db,'SELECT * FROM event_registration_offer_versions'),active);
 assert.deepEqual(await all(db,'SELECT * FROM invitations'),original);
 for(const table of ['event_registration_reservations','payment_orders','payment_captures','entitlements','revisions','publicatioN_jobs','publication_live','preview_grants','media'])assert.equal(await count(db,table),0,table);
 assert.deepEqual(await all(db,'PRAGMA foreign_key_check'),[]);
});

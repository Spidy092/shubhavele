import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readNamedRegistrationCapabilities,listNamedRegistrations,createNamedRegistration,renameNamedRegistration,readNamedRegistrationReceipt} from '../workers/application/event-registration-names.mjs';
import {readEventRegistrationDraft,saveEventRegistrationDraft} from '../workers/application/event-registration-drafts.mjs';

// Fictional disposable native registry. No actual role, guest, merchant,
// payment, active registration, ceremony/title association, or network.
const origin='https://localhost:8787',owner='fictional-owner',session='fictional-session';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),site=id(1),foreign=id(2);
const policy=(overrides={})=>async ({requestReceivedAt})=>({enabled:true,revision:1,recordedAt:1,observedAt:Math.max(Date.now(),requestReceivedAt),currency:'INR',precision:2,minTicketMinor:100,maxTicketMinor:10000,maxCapacity:10,quantityLimit:2,feeMinor:0,feePayer:'organizer',feeBasis:'per_registration',reservationTtlMs:30000,maxDeadlineHorizonMs:120000,nameLimit:40,maxEvents:3,allowDuplicateNames:false,...overrides});
const opts=(readPolicy=policy())=>({request:new Request(origin+'/fictional-named-registration'),ownerId:owner,sessionId:session,invitationId:site,readPolicy});
const env=db=>({DB:db,APP_ENV:'development',APP_ORIGIN:origin,AUTH_LOCAL_DEV:'true',EVENT_REGISTRATION_DRAFT_LOCAL:'true'});
const run=(db,sql,...v)=>db.prepare(sql).bind(...v).run();
const all=async(db,sql,...v)=>(await db.prepare(sql).bind(...v).all()).results;
const count=async(db,table)=>(await all(db,'SELECT count(*) n FROM '+table))[0].n;
const failure=(status,code)=>e=>e?.status===status&&e?.code===code;
const noWrite=(status,code,intent)=>e=>failure(status,code)(e)&&e.noWrite===true&&e.createIntentId===intent;
const withoutAck=(status,code)=>e=>failure(status,code)(e)&&!Object.hasOwn(e,'noWrite')&&!Object.hasOwn(e,'createIntentId');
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
const create=(o,configRef,name,n)=>({...o,configRef,name,createIntentId:id(n)});
const rename=(o,configRef,registrationId,name,expectedNameVersion)=>({...o,configRef,registrationId,name,expectedNameVersion});
test('native private named registrations, exact create/receipt replay, rename CAS, scoped draft and capacity',{timeout:120000},async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'named',modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',compatibilityDate:'2026-12-10',d1Databases:{DB:'named'},outboundService:'denied'},{name:'denied',modules:true,script:'export default {fetch(){throw Error("fixture egress denied")}}',compatibilityDate:'2026-12-10'}]}));t.after(()=>mf.dispose());
 const db=await mf.getD1Database('DB','named'),e=env(db),o=opts();
 for(const p of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'])await db.batch(simple(await fs.readFile('workers/application/migrations/'+p,'utf8')).map(x=>db.prepare(x)));
 for(const p of ['0001.sql','0002_offer_drafts.sql'])await db.batch(annotated(await fs.readFile('workers/application/optional-migrations/event-registration/'+p,'utf8')).map(x=>db.prepare(x)));
 const now=Date.now(),otherOwner='fictional-other-owner',otherSession='fictional-other-session';
 for(const [u,s,n] of [[owner,session,1],[otherOwner,otherSession,2]]){
  await run(db,'INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)',u,'Fictional','fictional'+n+'@example.invalid',1,now,now);
  await run(db,'INSERT INTO session(id,expiresAt,token,createdAt,updatedAt,userId) VALUES(?,?,?,?,?,?)',s,now+3600000,'fixture-token-'+n,now,now,u);
 }
 for(const [i,u] of [[site,owner],[foreign,otherOwner]])await run(db,'INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',i,u,'fictional-public-'+i,'naadu','{}',now,now);
 await assert.rejects(readNamedRegistrationCapabilities(e,o),failure(503,'registration_draft_storage_unavailable'));
 await db.batch(annotated(await fs.readFile('workers/application/optional-migrations/event-registration/0003_named_drafts.sql','utf8')).map(x=>db.prepare(x)));
 for(const patch of [{allowDuplicateNames:undefined},{nameLimit:null},{maxEvents:null}])await assert.rejects(readNamedRegistrationCapabilities(e,opts(policy(patch))),failure(503,'registration_draft_configuration_unavailable'));
 const cap=await readNamedRegistrationCapabilities(e,o),ref=cap.configRef;
 assert.equal(cap.registrationEnabled,false);assert.equal(cap.limits.allowDuplicateNames,false);
 assert.deepEqual((await listNamedRegistrations(e,o)).registrations,[]);
 for(const name of ['', ' bad ', 'x'.repeat(41),'invalid\u0000'])await assert.rejects(createNamedRegistration(e,create(o,ref,name,10)),noWrite(400,'invalid_registration_name',id(10)));
 const first=create(o,ref,'ಸಂಗೀತ ಸಂಜೆ',11),a=await createNamedRegistration(e,first);
 assert.equal(a.name,first.name);assert.equal(a.nameVersion,1);assert.equal(a.draftVersion,0);assert.equal(a.replayed,false);assert.notEqual(a.registrationId,first.createIntentId);
 assert.deepEqual(await createNamedRegistration(e,first),{...a,replayed:true});
 await assert.rejects(createNamedRegistration(e,{...first,name:'Different name'}),withoutAck(409,'registration_name_intent_conflict'));
 await assert.rejects(createNamedRegistration(e,create(o,ref,first.name,12)),noWrite(409,'registration_name_duplicate',id(12)));
 const b=await createNamedRegistration(e,create(o,ref,'Workshop',13));
 assert.notEqual(a.registrationId,b.registrationId);
 assert.equal((await listNamedRegistrations(e,o)).registrations.length,2);
 const beforeFaultNames=await all(db,'SELECT * FROM event_registration_named_ids ORDER BY registration_id');
 const beforeFaultVersions=await all(db,'SELECT * FROM event_registration_name_versions ORDER BY registration_id,version');
 const scopes=[
  ['base-schema',sql=>sql.startsWith('SELECT invitation_id,owner_id,event_key,version,config_ref')&&sql.endsWith('LIMIT 0'),x=>readNamedRegistrationCapabilities(env(x),o),true],
  ['named-id-schema',sql=>sql.startsWith('SELECT registration_id,invitation_id,owner_id,create_intent_id')&&sql.endsWith('LIMIT 0'),x=>readNamedRegistrationCapabilities(env(x),o),true],
  ['name-version-schema',sql=>sql.startsWith('SELECT registration_id,version,name')&&sql.endsWith('LIMIT 0'),x=>readNamedRegistrationCapabilities(env(x),o),true],
  ['nonempty-owned-list',sql=>sql.startsWith('SELECT n.registration_id,v.name,v.version,'),x=>listNamedRegistrations(env(x),o),false]
 ];
 const outcomes=[];
 for(const [label,match,action,probe] of scopes){
  const cases=[r=>({...r,success:false,results:[]}),r=>({results:r.results}),r=>({...r,results:null}),...(probe?[r=>({...r,results:[{}]})]:[])];
  for(const alter of cases){const fault=faultyRead(db,match,alter);outcomes.push([label,await readOutcome(()=>action(fault))]);assert.equal(fault.seen,1);}
 }
 assert.deepEqual(outcomes,outcomes.map(([label])=>[label,'503:registration_draft_storage_unavailable']));
 assert.deepEqual(await all(db,'SELECT * FROM event_registration_named_ids ORDER BY registration_id'),beforeFaultNames);
 assert.deepEqual(await all(db,'SELECT * FROM event_registration_name_versions ORDER BY registration_id,version'),beforeFaultVersions);
 assert.equal((await listNamedRegistrations(e,o)).registrations.length,2);
 let policyReads=0;
 const policyLost=opts(async input=>policy(policyReads++===0?{}:{enabled:false})(input));
 await assert.rejects(createNamedRegistration(e,create(policyLost,ref,' invalid ',14)),withoutAck(503,'registration_draft_configuration_unavailable'));
 assert.equal((await listNamedRegistrations(e,o)).registrations.length,2);

 const readReceipt={...o,createIntentId:first.createIntentId};
 assert.deepEqual(await readNamedRegistrationReceipt(e,readReceipt),{registrationId:a.registrationId,nameVersion:1,draftVersion:0});
 await assert.rejects(readNamedRegistrationReceipt(e,{...readReceipt,createIntentId:id(99)}),failure(404,'not_found'));
 await assert.rejects(readNamedRegistrationReceipt(e,{...readReceipt,ownerId:otherOwner,sessionId:otherSession}),failure(404,'not_found'));
 await assert.rejects(readNamedRegistrationReceipt(e,{...readReceipt,ownerId:otherOwner,sessionId:otherSession,invitationId:foreign}),failure(404,'not_found'));
 // The actual named-only draft path must bind the registry ID; a random
 // technical event key or other scope cannot become a draft.
 const named={...o,eventKey:a.registrationId,namedRegistration:true};
 assert.equal((await readEventRegistrationDraft(e,named)).version,0);
 await assert.rejects(readEventRegistrationDraft(e,{...named,eventKey:id(99)}),failure(404,'not_found'));
 const saved=await saveEventRegistrationDraft(e,{...named,configRef:ref,expectedVersion:0,ticketMinor:1234,capacity:5,registrationDeadlineMs:Date.now()+60000});
 assert.equal(saved.registrationEnabled,false);assert.equal(saved.version,1);
 assert.equal((await listNamedRegistrations(e,o)).registrations.find(x=>x.registrationId===a.registrationId).draftVersion,1);
 await assert.rejects(renameNamedRegistration(e,rename(o,ref,a.registrationId,b.name,1)),failure(409,'registration_name_duplicate'));
 const renamed=await renameNamedRegistration(e,rename(o,ref,a.registrationId,'ಸಂಗೀತ ಕಾರ್ಯಾಗಾರ',1));
 assert.deepEqual(renamed,{registrationId:a.registrationId,name:'ಸಂಗೀತ ಕಾರ್ಯಾಗಾರ',nameVersion:2,draftVersion:1});
 assert.deepEqual(await createNamedRegistration(e,first),{...a,replayed:true});
 assert.deepEqual(await readNamedRegistrationReceipt(e,readReceipt),{registrationId:a.registrationId,nameVersion:1,draftVersion:0});
 assert.deepEqual(await readEventRegistrationDraft(e,named),saved);
 const race=await Promise.allSettled([renameNamedRegistration(e,rename(o,ref,a.registrationId,'Concert',2)),renameNamedRegistration(e,rename(o,ref,a.registrationId,'Evening',2))]);
 assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
 assert.ok(failure(409,'registration_name_version_changed')(race.find(x=>x.status==='rejected').reason));
 // Only one remaining place in the configured registry, even for two
 // concurrent valid different names and intents.
 const places=await Promise.allSettled([createNamedRegistration(e,create(o,ref,'Third one',21)),createNamedRegistration(e,create(o,ref,'Third two',22))]);
 assert.equal(places.filter(x=>x.status==='fulfilled').length,1);
 const rejectedPlace=places.findIndex(x=>x.status==='rejected');
 assert.ok(noWrite(409,'registration_name_capacity_unavailable',id(21+rejectedPlace))(places[rejectedPlace].reason));
 assert.equal((await listNamedRegistrations(e,o)).registrations.length,3);
 const oldPolicy=opts(policy({revision:2,allowDuplicateNames:true,maxEvents:4}));
 const newCap=await readNamedRegistrationCapabilities(e,oldPolicy);
 await assert.rejects(createNamedRegistration(e,create(oldPolicy,ref,'New event',30)),noWrite(409,'registration_draft_configuration_changed',id(30)));
 // Explicit true policy permits exact duplicate names, not a default.
 const duplicateAllowed=await createNamedRegistration(e,create(oldPolicy,newCap.configRef,'Workshop',31));
 assert.notEqual(duplicateAllowed.registrationId,b.registrationId);
 assert.equal((await listNamedRegistrations(e,oldPolicy)).registrations.length,4);
 // Unknown outcome: a fictional batch throws before the test can inspect a
 // result. This error is intentionally NOT acknowledged as non-writing.
 const ambiguous={prepare:db.prepare.bind(db),async batch(){throw Object.assign(Error('fixture uncertain batch'),{status:503,code:'registration_draft_storage_unavailable'});}};
 const higher=opts(policy({revision:3,allowDuplicateNames:true,maxEvents:5}));
 const higherCap=await readNamedRegistrationCapabilities(e,higher);
 await assert.rejects(createNamedRegistration(env(ambiguous),create(higher,higherCap.configRef,'Pending local fixture',32)),withoutAck(503,'registration_draft_storage_unavailable'));
 await assert.rejects(createNamedRegistration(e,{...create(higher,higherCap.configRef,'Pending local fixture',32),ownerId:otherOwner,sessionId:otherSession}),withoutAck(404,'not_found'));
 await assert.rejects(readNamedRegistrationReceipt(e,{...higher,createIntentId:id(32)}),withoutAck(404,'not_found'));
 // Neither historical receipt nor generic uncertainty gets a no-write flag.

 await run(db,'UPDATE session SET expiresAt=? WHERE id=?',now-1,session);
 await assert.rejects(readNamedRegistrationReceipt(e,readReceipt),failure(401,'verified_sign_in_required'));
 await assert.rejects(listNamedRegistrations(e,o),failure(401,'verified_sign_in_required'));
 assert.equal(await count(db,'event_registration_named_ids'),4);assert.equal(await count(db,'event_registration_name_versions'),6);
 assert.equal(await count(db,'event_registration_offer_draft_versions'),1);
 for(const table of ['event_registration_offer_versions','event_registration_reservations','payment_orders','payment_captures','entitlements','publication_jobs','publication_live','preview_grants','media','revisions'])assert.equal(await count(db,table),0,table);
 assert.deepEqual(await all(db,'PRAGMA foreign_key_check'),[]);
});

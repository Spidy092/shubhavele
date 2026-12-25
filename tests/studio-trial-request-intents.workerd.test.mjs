import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { submitStudioTrialRequest,getOwnStudioTrialRequest } from '../workers/application/studio-trials.mjs';
const NOW=1766600000000;
const input=(extra={})=>({applicantId:'fictional-applicant',studioName:'Fictional Studio',emailVerified:true,trialEnabled:true,
 configuredLimits:{durationDays:2,storageLimitMb:20,seatLimit:1},intentKey:'fixture-intent-one',...extra});
async function fixture(t,{withPolicy=true}={}){
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'trial-request-intents',modules:true,compatibilityDate:'2026-12-10',
  script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));
 t.after(()=>mf.dispose());const db=await mf.getD1Database('DB','trial-request-intents');
 for(const file of ['0001.sql',...(withPolicy?['0002_trial_policy_snapshot.sql']:[]),'0003_request_intents.sql']){
  const sql=await fs.readFile(new URL('../workers/application/optional-migrations/studio-trials/'+file,import.meta.url),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/).map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
 }
 return db;
}
const requests=async db=>(await db.prepare('SELECT * FROM studio_trial_requests ORDER BY id').all()).results;
const intents=async db=>(await db.prepare('SELECT * FROM studio_trial_request_intents ORDER BY applicant_id,intent_key').all()).results;
test('one ordinary pending intent survives simultaneous retry and lost response without overwriting original receipt/limits',async t=>{
 const db=await fixture(t);
 const pair=await Promise.all([submitStudioTrialRequest(db,input(),NOW),submitStudioTrialRequest(db,input(),NOW)]);
 assert.deepEqual(pair.map(x=>x.status).sort(),[200,201]);
 const first=pair.find(x=>x.status===201),replay=pair.find(x=>x.status===200);
 assert.deepEqual(replay,{...first,status:200,replayed:true});
 assert.equal(first.state,'pending_review');assert.equal(first.receiptOnly,true);assert.equal(first.autoPromoted,false);
 const original=await requests(db),receipt=await intents(db);
 assert.equal(original.length,1);assert.equal(receipt.length,1);assert.equal(original[0].id,first.id);
 assert.equal(original[0].reviewed_by,null);assert.equal(original[0].trial_started_at,null);
 assert.deepEqual(await submitStudioTrialRequest(db,input({studioName:' Fictional Studio ',configuredLimits:null}),NOW+5),replay);
 assert.deepEqual(await requests(db),original);assert.deepEqual(await intents(db),receipt);
 assert.deepEqual(await submitStudioTrialRequest(db,input({studioName:'Another Studio'}),NOW+6),{ok:false,status:409,error:'trial_intent_conflict'});
 assert.deepEqual(await requests(db),original);assert.deepEqual(await intents(db),receipt);
});
test('independent intent keys and fictional applicant scopes do not impose unique eligibility; legacy calls unchanged',async t=>{
 const db=await fixture(t);
 const a=await submitStudioTrialRequest(db,input(),NOW),b=await submitStudioTrialRequest(db,input({intentKey:'fixture-intent-two'}),NOW),
 c=await submitStudioTrialRequest(db,input({applicantId:'another-fictional-applicant'}),NOW);
 const legacy=input();delete legacy.intentKey;
 const d=await submitStudioTrialRequest(db,legacy,NOW);
 assert.equal(new Set([a.id,b.id,c.id,d.id]).size,4);
 for(const x of [a,b,c,d])assert.equal(x.status,201);
 assert.equal(Object.hasOwn(d,'receiptOnly'),false);
 assert.equal((await requests(db)).length,4);assert.equal((await intents(db)).length,3);
});
test('existing disabled and verified-input checks remain prior to replay; immutable receipt and rollback on write failure',async t=>{
 const db=await fixture(t);
 const a=await submitStudioTrialRequest(db,input(),NOW);
 for(const x of [{trialEnabled:false},{emailVerified:false}])assert.equal((await submitStudioTrialRequest(db,input(x),NOW)).status,403);
 for(const intentKey of ['',null,23,'bad key'])assert.equal((await submitStudioTrialRequest(db,input({intentKey}),NOW)).status,400);
 const before=await requests(db),receipts=await intents(db);
 await assert.rejects(db.prepare('UPDATE studio_trial_request_intents SET studio_name=? WHERE request_id=?').bind('wrong',a.id).run(),/immutable/);
 await assert.rejects(db.prepare('INSERT OR REPLACE INTO studio_trial_request_intents SELECT * FROM studio_trial_request_intents WHERE request_id=?').bind(a.id).run(),/duplicate/);
 await db.prepare("CREATE TRIGGER fixture_intent_failure BEFORE INSERT ON studio_trial_request_intents WHEN NEW.intent_key='fixture-fail' BEGIN SELECT RAISE(ABORT,'synthetic receipt failure'); END").run();
 await assert.rejects(submitStudioTrialRequest(db,input({intentKey:'fixture-fail'}),NOW),/synthetic receipt failure/);
 assert.deepEqual(await requests(db),before);assert.deepEqual(await intents(db),receipts);
});

const policyObservation=(at=NOW, storage=1000000000,revision=2)=>({observedAt:at,rows:[
 ['studio.trial_enabled',true],['studio.trial_duration_days',7],['studio.trial_storage_bytes',storage],
 ['studio.trial_photo_limit',100],['studio.trial_seat_limit',1],['studio.trial_project_limit',1]
].map(([key,value])=>({key,value,revision,recordedAt:at-1}))});
const pinnedInput=(extra={})=>input({configuredLimits:null,requestReceivedAt:NOW-2,policyObservation:policyObservation(NOW-1),...extra});
const snapshots=async db=>(await db.prepare('SELECT * FROM studio_trial_policy_snapshots ORDER BY request_id').all()).results;

test('pending request, exact five-limit policy and intent land together; replay returns original observation',async t=>{
 const db=await fixture(t);
 const pair=await Promise.all([submitStudioTrialRequest(db,pinnedInput(),NOW),submitStudioTrialRequest(db,pinnedInput(),NOW)]);
 assert.deepEqual(pair.map(x=>x.status).sort(),[200,201]);
 const first=pair.find(x=>x.status===201),replay=pair.find(x=>x.status===200);
 assert.deepEqual(replay,{...first,status:200,replayed:true});
 assert.deepEqual([first.receiptOnly,first.state,first.limitsConfigured,first.policySnapshotRecorded,first.policyObservedAt],
 [true,'pending_review',false,true,NOW-1]);
 const original=await requests(db),receipt=await intents(db),snapshot=await snapshots(db);
 assert.equal(original.length,1);assert.equal(receipt.length,1);assert.equal(snapshot.length,1);
 assert.equal(original[0].created_at,NOW-2);assert.equal(original[0].updated_at,NOW);assert.equal(original[0].trial_storage_limit_mb,null);assert.equal(original[0].reviewed_by,null);
 assert.deepEqual(snapshot[0],{request_id:first.id,observed_at:NOW-1,enabled:1,duration_days:7,storage_bytes:1000000000,photo_limit:100,seat_limit:1,project_limit:1,
 enabled_revision:2,enabled_recorded_at:NOW-2,duration_revision:2,duration_recorded_at:NOW-2,storage_revision:2,storage_recorded_at:NOW-2,
 photo_revision:2,photo_recorded_at:NOW-2,seat_revision:2,seat_recorded_at:NOW-2,project_revision:2,project_recorded_at:NOW-2});
 assert.deepEqual(await submitStudioTrialRequest(db,pinnedInput({policyObservation:policyObservation(NOW+5,1000000001,3)}),NOW+5),replay);
 assert.deepEqual(await requests(db),original);assert.deepEqual(await intents(db),receipt);assert.deepEqual(await snapshots(db),snapshot);
});

test('incomplete, disabled, mixed legacy, missing-intent and inconsistent observation cannot claim pinned receipt',async t=>{
 const db=await fixture(t);
 const bad=p=>({ok:false,status:400,error:'invalid_trial_policy_observation'});
 const disabled=policyObservation();disabled.rows[0].value=false;
 const incomplete=policyObservation();incomplete.rows[2].value=null;
 const noKey=pinnedInput();delete noKey.intentKey;
 for(const x of [pinnedInput({policyObservation:disabled}),pinnedInput({policyObservation:incomplete}),pinnedInput({policyObservation:policyObservation(NOW-3)}),pinnedInput({policyObservation:policyObservation(NOW+1)}),pinnedInput({requestReceivedAt:NOW+1}),pinnedInput({requestReceivedAt:undefined}),pinnedInput({configuredLimits:{storageLimitMb:1000}}),noKey])
   assert.deepEqual(await submitStudioTrialRequest(db,x,NOW),bad());
 assert.deepEqual(await requests(db),[]);assert.deepEqual(await intents(db),[]);assert.deepEqual(await snapshots(db),[]);
 const legacy=await submitStudioTrialRequest(db,input(),NOW);
 assert.deepEqual(await submitStudioTrialRequest(db,pinnedInput(),NOW),{ok:false,status:409,error:'trial_policy_receipt_unavailable'});
 assert.equal((await requests(db))[0].id,legacy.id);assert.deepEqual(await snapshots(db),[]);
});

test('synthetic snapshot write failure rolls back entire pending request and intent',async t=>{
 const db=await fixture(t);
 await db.prepare("CREATE TRIGGER fixture_snapshot_failure BEFORE INSERT ON studio_trial_policy_snapshots BEGIN SELECT RAISE(ABORT,'synthetic snapshot failure'); END").run();
 await assert.rejects(submitStudioTrialRequest(db,pinnedInput(),NOW),/synthetic snapshot failure/);
 assert.deepEqual(await requests(db),[]);assert.deepEqual(await intents(db),[]);assert.deepEqual(await snapshots(db),[]);
});

const statusUnavailable={ok:false,status:503,error:'trial_status_unavailable'};
const readStatus=(db,id,extra={},at=NOW)=>getOwnStudioTrialRequest(db,{applicantId:'fictional-applicant',requestId:id,includePolicySnapshot:true,...extra},at);
test('opt-in actual own pending read joins exact pinned proposed terms without exposing revisions or other records',async t=>{
 const db=await fixture(t);
 const a=await submitStudioTrialRequest(db,pinnedInput(),NOW);
 const before=await requests(db),snap=await snapshots(db),receipts=await intents(db);
 const legacy=await getOwnStudioTrialRequest(db,{applicantId:'fictional-applicant',requestId:a.id},NOW);
 const own=await readStatus(db,a.id);
 assert.equal(own.status,200);
 assert.deepEqual(own.request,{...legacy.request,policyReceiptState:'recorded_proposed',proposedPolicy:{
  observedAt:NOW-1,durationDays:7,storageBytes:1000000000,photoLimit:100,seatLimit:1,projectLimit:1
 }});
 assert.equal(own.request.state,'pending_review');assert.equal(own.request.productionAccessGranted,false);
 assert.equal(Object.hasOwn(legacy.request,'proposedPolicy'),false);
 assert.doesNotMatch(JSON.stringify(own),/fictional-applicant|reviewed_by|review_note|revision|intent_key/);
 assert.deepEqual(await readStatus(db,a.id,{applicantId:'unrelated-fictional'}),{ok:false,status:404,error:'trial_request_not_found'});
 assert.deepEqual(await readStatus(db,a.id,{},NOW-2),statusUnavailable);
 assert.deepEqual(await requests(db),before);assert.deepEqual(await snapshots(db),snap);assert.deepEqual(await intents(db),receipts);
});
test('already-recorded fictional rejection shows historical proposed terms, never an active trial',async t=>{
 const db=await fixture(t);
 // Historical data fixture only: no reviewer action or activation is called.
 await db.prepare(`INSERT INTO studio_trial_requests
   (id,applicant_id,studio_name,email_verified_at_request,state,reviewed_at,created_at,updated_at)
   VALUES(?,?,?,?,?,?,?,?)`).bind('fixture-rejected','fictional-applicant','Fictional rejected',1,'rejected',NOW-1,NOW-3,NOW-1).run();
 await db.prepare(`INSERT INTO studio_trial_policy_snapshots VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
  .bind('fixture-rejected',NOW-2,1,7,1000000000,100,1,1,2,NOW-3,2,NOW-3,2,NOW-3,2,NOW-3,2,NOW-3,2,NOW-3).run();
 const before=await requests(db),snapshot=await snapshots(db);
 const result=await readStatus(db,'fixture-rejected');
 assert.equal(result.status,200);assert.equal(result.request.state,'rejected');assert.equal(result.request.policyReceiptState,'recorded_proposed');
 assert.deepEqual(result.request.proposedPolicy,{observedAt:NOW-2,durationDays:7,storageBytes:1000000000,photoLimit:100,seatLimit:1,projectLimit:1});
 assert.equal(result.request.productionAccessGranted,false);
 assert.deepEqual(await readStatus(db,'fixture-rejected',{},NOW-2),statusUnavailable);
 assert.deepEqual(await requests(db),before);assert.deepEqual(await snapshots(db),snapshot);
});
test('missing policy child is explicitly unknown; missing optional schema fails only opt-in',async t=>{
 const db=await fixture(t);
 const a=await submitStudioTrialRequest(db,input(),NOW);
 const r=await readStatus(db,a.id);
 assert.equal(r.status,200);assert.equal(r.request.policyReceiptState,'unavailable');assert.equal(r.request.proposedPolicy,null);
 const legacyDb=await fixture(t,{withPolicy:false});
 const b=await submitStudioTrialRequest(legacyDb,input(),NOW);
 assert.equal((await getOwnStudioTrialRequest(legacyDb,{applicantId:'fictional-applicant',requestId:b.id},NOW)).status,200);
 assert.deepEqual(await readStatus(legacyDb,b.id),statusUnavailable);
});

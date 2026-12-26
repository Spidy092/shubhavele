import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {recordCustomBuildCaseIdentity} from '../workers/application/custom-build-handoff.mjs';

const AT=1800000000000;
async function fixture(t){
 const mf=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',workers:[
  {name:'custom-case-data-only',compatibilityDate:'2026-12-10',modules:true,d1Databases:['DB'],outboundService:'offline',
   script:'export default {fetch(){return new Response("unavailable",{status:405})}}'},
  {name:'offline',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(){return new Response("offline",{status:503})}}'}]}));
 t.after(()=>mf.dispose());
 const db=await mf.getD1Database('DB','custom-case-data-only');
 for(const filename of ['support-intake/0001.sql','custom-build-handoff/0001.sql']){
  const sql=await readFile(new URL('../workers/application/optional-migrations/'+filename,import.meta.url),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/).map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
 }
 const seed=async(id,category='custom_build_inquiry',queue='custom_builds',state='submitted',created=AT,updated=AT)=>{
  // Only pre-existing fictional data, never public submission, operator,
  // assignment, identity, grant, closure or real case operation.
  await db.prepare(`INSERT INTO support_intake_requests
   (id,requester_id,client_request_id,category,routing_queue,subject,message,state,
    acknowledgement_code,created_at,updated_at,closed_at)
   VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
   .bind(id,'fictional-'+id,'intent-'+id,category,queue,'Fictional subject','Fictional private brief',state,
    'fixture-ack-'+id,created,updated,state==='closed'?updated:null).run();
  await db.prepare(`INSERT INTO support_intake_events
   (id,request_id,actor_id,action,previous_state,next_state,note,recorded_at)
   VALUES (?,?,?,'submitted',NULL,'submitted',NULL,?)`).bind('event-'+id,id,'fictional-'+id,created).run();
 };
 return {db,seed};
}
const input=(id,override={})=>({caseId:'case-'+id,intakeRequestId:id,handoffId:'handoff-'+id,
 recordedBy:'fictional-recorded-actor',authorityRef:'fictional-authority-ref',recordedAt:AT+10,...override});
const all=async(db,table)=>(await db.prepare('SELECT * FROM '+table+' ORDER BY 1').all()).results;
const source=async db=>({requests:await all(db,'support_intake_requests'),events:await all(db,'support_intake_events')});
const unavailable={ok:false,status:409,error:'custom_build_case_unavailable'};
const receipt=x=>({caseId:x.caseId,intakeRequestId:x.intakeRequestId,handoffId:x.handoffId,recordedAt:x.recordedAt});

test('one exact persisted inquiry maps to one immutable identity; atomic competing retries return same receipt',async t=>{
 const {db,seed}=await fixture(t);await seed('a');await seed('b');await seed('c','custom_build_inquiry','custom_builds','acknowledged',AT,AT+1);
 const before=await source(db),a=input('a');
 const pair=await Promise.all([recordCustomBuildCaseIdentity(db,a),recordCustomBuildCaseIdentity(db,a)]);
 assert.deepEqual(pair.map(x=>x.status).sort(),[200,201]);
 for(const result of pair)assert.deepEqual(result,{ok:true,status:result.status,replayed:result.status===200,receipt:receipt(a)});
 for(const conflict of [input('a',{caseId:'different'}),input('b',{caseId:a.caseId}),
  input('b',{handoffId:a.handoffId}),input('a',{recordedAt:AT+11}),input('a',{recordedBy:'other'}),
  input('a',{authorityRef:'other'})]) assert.deepEqual(await recordCustomBuildCaseIdentity(db,conflict),unavailable);
 const b=input('b'),b2=input('b',{caseId:'other-case-b',handoffId:'other-handoff-b'});
 const race=await Promise.all([recordCustomBuildCaseIdentity(db,b),recordCustomBuildCaseIdentity(db,b2)]);
 assert.deepEqual(race.map(x=>x.status).sort(),[201,409]);
 const c=input('c');assert.deepEqual(await recordCustomBuildCaseIdentity(db,c),{ok:true,status:201,replayed:false,receipt:receipt(c)});
 assert.equal((await all(db,'custom_build_cases')).length,3);
 assert.deepEqual(await source(db),before);
});

test('missing, wrong queue/category/state, malformed or backdated receipt is unavailable without writes',async t=>{
 const {db,seed}=await fixture(t);
 await seed('wrong-category','platform_technical','custom_builds');
 await seed('wrong-queue','custom_build_inquiry','platform_engineering');
 await seed('closed','custom_build_inquiry','custom_builds','closed');
 await seed('routed','custom_build_inquiry','custom_builds','routed');
 await seed('late','custom_build_inquiry','custom_builds','acknowledged',AT,AT+11);
 await seed('malformed-time','custom_build_inquiry','custom_builds','submitted',AT+1,AT);
 const before=await source(db);
 for(const id of ['missing','wrong-category','wrong-queue','closed','routed','late','malformed-time'])
   assert.deepEqual(await recordCustomBuildCaseIdentity(db,input(id)),unavailable);
 for(const value of [null,[],input('late',{recordedAt:-1}),input('late',{recordedAt:8640000000000001}),
  input('late',{recordedAt:1.5}),input('late',{recordedBy:''}),input('late',{authorityRef:'not a stable id'}),
  {...input('late'),message:'not accepted'}]){
  assert.equal((await recordCustomBuildCaseIdentity(db,value)).status,400);
 }
 assert.deepEqual(await all(db,'custom_build_cases'),[]);
 assert.deepEqual(await source(db),before);
});

test('schema fences replacement and mutation and keeps ordered retention separate',async t=>{
 const {db,seed}=await fixture(t);await seed('a');await seed('wrong','platform_technical','platform_engineering');
 const before=await source(db),a=input('a');
 assert.equal((await recordCustomBuildCaseIdentity(db,a)).status,201);
 const raw=(mode,x)=>db.prepare('INSERT '+mode+' INTO custom_build_cases VALUES(?,?,?,?,?,?)')
  .bind(x.caseId,x.intakeRequestId,x.handoffId,x.recordedBy,x.authorityRef,x.recordedAt).run();
 await assert.rejects(raw('',input('wrong')),/intake unavailable/);
 await assert.rejects(raw('OR REPLACE',input('a',{caseId:'other'})),/already recorded/);
 await assert.rejects(db.prepare("UPDATE custom_build_cases SET authority_ref='other' WHERE case_id='case-a'").run(),/immutable/);
 await assert.rejects(db.prepare("DELETE FROM support_intake_requests WHERE id='a'").run());
 const rows=await all(db,'custom_build_cases');
 assert.equal(rows.length,1);assert.equal(rows[0].case_id,a.caseId);
 assert.deepEqual(await source(db),before);
 // A disposable ordered data removal is not an actual retention decision.
 // Existing intake events are retained and no new delete veto is added.
 await db.prepare("DELETE FROM custom_build_cases WHERE case_id='case-a'").run();
 assert.deepEqual(await all(db,'custom_build_cases'),[]);
 assert.deepEqual(await source(db),before);
});

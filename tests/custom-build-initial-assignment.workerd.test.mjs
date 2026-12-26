import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {recordInitialCustomBuildAssignment} from '../workers/application/custom-build-assignment.mjs';

const T=1800000000000;
const command=(n,extra={})=>({caseId:'case-'+n,caseHandoffId:'handoff-'+n,assignmentId:'assignment-'+n,
 assignedSubject:'fictional-assignee-'+n,recordedBy:'fictional-recorder',authorityRef:'fictional-decision',recordedAt:T+2,...extra});
const reject={ok:false,status:409,error:'custom_build_assignment_unavailable'};
const failure={ok:false,status:503,error:'custom_build_assignment_receipt_unavailable'};
const reply=(x,status)=>({ok:true,status,replayed:status===200,
 receipt:{caseId:x.caseId,caseHandoffId:x.caseHandoffId,assignmentId:x.assignmentId,recordedAt:x.recordedAt}});
const readAll=async(db,table)=>(await db.prepare('SELECT * FROM '+table+' ORDER BY 1').all()).results;
const assignmentRows=db=>readAll(db,'custom_build_case_initial_assignments');
const sourceRows=async db=>Object.fromEntries(await Promise.all(
 ['support_intake_requests','support_intake_events','custom_build_cases'].map(async name=>[name,await readAll(db,name)])));
async function fixture(t) {
 const mf=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',workers:[
  {name:'initial-assignment-fixture',compatibilityDate:'2026-12-10',modules:true,d1Databases:['DB'],outboundService:'offline',
   script:'export default {fetch(){return new Response(null,{status:405})}}'},
  {name:'offline',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(){return new Response(null,{status:503})}}'}]}));
 t.after(()=>mf.dispose());
 const db=await mf.getD1Database('DB','initial-assignment-fixture');
 for(const file of ['support-intake/0001.sql','custom-build-handoff/0001.sql','custom-build-handoff/0002_initial_assignment.sql']){
  const sql=await readFile(new URL('../workers/application/optional-migrations/'+file,import.meta.url),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/).filter(s=>s.trim()).map(s=>db.prepare(s.trim())));
 }
 const seed=async(n,caseTime=T+1)=>{
  // Inert fictional records only, not actual submission/case/assignment/role operations.
  await db.prepare(`INSERT INTO support_intake_requests
    (id,requester_id,client_request_id,category,routing_queue,subject,message,state,acknowledgement_code,created_at,updated_at)
    VALUES(?,?,?,'custom_build_inquiry','custom_builds','Fictional inquiry','Fictional private brief','submitted',?,?,?)`)
   .bind(n,'fixture-requester-'+n,'fixture-key-'+n,'fixture-ack-'+n,T,T).run();
  await db.prepare(`INSERT INTO support_intake_events(id,request_id,actor_id,action,previous_state,next_state,recorded_at)
    VALUES(?,?,?,'submitted',NULL,'submitted',?)`).bind('event-'+n,n,'fixture-requester-'+n,T).run();
  await db.prepare('INSERT INTO custom_build_cases VALUES(?,?,?,?,?,?)')
   .bind('case-'+n,n,'handoff-'+n,'fixture-case-recorder','fixture-case-decision',caseTime).run();
 };
 return {db,seed};
}

test('same exact initial receipt is idempotent; competing case and assignment collisions do not overwrite',async t=>{
 const {db,seed}=await fixture(t);for(const n of ['a','b','c'])await seed(n);
 const before=await sourceRows(db),a=command('a'),b=command('b');
 const first=await Promise.all([recordInitialCustomBuildAssignment(db,a),recordInitialCustomBuildAssignment(db,a)]);
 assert.deepEqual(first.map(r=>r.status).sort(),[200,201]);
 first.forEach(r=>assert.deepEqual(r,reply(a,r.status)));
 const changed=command('b',{assignmentId:'alternative-b',assignedSubject:'other-assignee'});
 const race=await Promise.all([recordInitialCustomBuildAssignment(db,b),recordInitialCustomBuildAssignment(db,changed)]);
 assert.deepEqual(race.map(r=>r.status).sort(),[201,409]);
 const stored=await assignmentRows(db),winner=stored.find(r=>r.case_id===b.caseId);
 for(const value of [command('a',{assignmentId:'different-a'}),command('a',{assignedSubject:'different'}),
  command('a',{authorityRef:'different'}),command('a',{recordedBy:'different'}),command('a',{recordedAt:T+3}),
  command('a',{assignmentId:winner.assignment_id}),command('c',{assignmentId:a.assignmentId})])
   assert.deepEqual(await recordInitialCustomBuildAssignment(db,value),reject);
 assert.deepEqual(stored[0],{case_id:a.caseId,case_handoff_id:a.caseHandoffId,assignment_id:a.assignmentId,
  assigned_subject:a.assignedSubject,recorded_by:a.recordedBy,authority_ref:a.authorityRef,recorded_at:a.recordedAt});
 assert.deepEqual(await assignmentRows(db),stored);assert.deepEqual(await sourceRows(db),before);
});

test('exact case plus handoff, chronology and opaque canonical input are required',async t=>{
 const {db,seed}=await fixture(t);await seed('a');await seed('b',T+3);
 const before=await sourceRows(db);
 for(const value of [command('absent'),command('a',{caseHandoffId:'handoff-b'}),command('b')])
  assert.deepEqual(await recordInitialCustomBuildAssignment(db,value),reject);
 for(const value of [null,[],command('a',{recordedAt:-1}),command('a',{recordedAt:1.5}),command('a',{recordedAt:8640000000000001}),
  command('a',{authorityRef:'invalid ref'}),command('a',{assignedSubject:''}),{...command('a'),privateBrief:'not accepted'}])
  assert.equal((await recordInitialCustomBuildAssignment(db,value)).status,400);
 const equal=command('a',{recordedAt:T+1});
 assert.deepEqual(await recordInitialCustomBuildAssignment(db,equal),reply(equal,201));
 assert.deepEqual(await sourceRows(db),before);
});

test('database immutability, reference retention and stale recreated handoff denial',async t=>{
 const {db,seed}=await fixture(t);await seed('a');await seed('b');
 const a=command('a');
 const raw=(mode,x)=>db.prepare('INSERT '+mode+' INTO custom_build_case_initial_assignments VALUES(?,?,?,?,?,?,?)')
  .bind(x.caseId,x.caseHandoffId,x.assignmentId,x.assignedSubject,x.recordedBy,x.authorityRef,x.recordedAt).run();
 await assert.rejects(raw('',command('a',{caseHandoffId:'handoff-b'})),/identity unavailable/);
 await assert.rejects(raw('',command('a',{recordedAt:T})),/identity unavailable/);
 assert.deepEqual(await recordInitialCustomBuildAssignment(db,a),reply(a,201));
 await assert.rejects(raw('OR REPLACE',command('a',{assignmentId:'different'})),/already recorded/);
 await assert.rejects(raw('OR REPLACE',command('b',{assignmentId:a.assignmentId})),/already recorded/);
 await assert.rejects(db.prepare("UPDATE custom_build_case_initial_assignments SET assigned_subject='other' WHERE case_id='case-a'").run(),/immutable/);
 await assert.rejects(db.prepare("DELETE FROM custom_build_cases WHERE case_id='case-a'").run());
 // Only a disposable ordered data-removal fixture, not actual retention approval.
 await db.prepare("DELETE FROM custom_build_case_initial_assignments WHERE case_id='case-a'").run();
 await db.prepare("DELETE FROM custom_build_cases WHERE case_id='case-a'").run();
 await db.prepare('INSERT INTO custom_build_cases VALUES(?,?,?,?,?,?)')
  .bind(a.caseId,'a','replacement-handoff','fixture-recorder','fixture-decision',T+1).run();
 assert.deepEqual(await recordInitialCustomBuildAssignment(db,a),reject);
 assert.deepEqual(await assignmentRows(db),[]);
});

test('failed insert and failed canonical read roll native batch back',async t=>{
 const {db,seed}=await fixture(t);await seed('a');const a=command('a'),before=await sourceRows(db);
 await db.prepare("CREATE TRIGGER forced_insert_failure BEFORE INSERT ON custom_build_case_initial_assignments BEGIN SELECT RAISE(ABORT,'fictional failure'); END").run();
 assert.deepEqual(await recordInitialCustomBuildAssignment(db,a),failure);
 assert.deepEqual(await assignmentRows(db),[]);
 await db.prepare('DROP TRIGGER forced_insert_failure').run();
 const injectReadFailure={prepare:sql=>db.prepare(sql),batch:list=>db.batch([list[0],db.prepare('SELECT absent_column FROM custom_build_case_initial_assignments')])};
 assert.deepEqual(await recordInitialCustomBuildAssignment(injectReadFailure,a),failure);
 assert.deepEqual(await assignmentRows(db),[]);assert.deepEqual(await sourceRows(db),before);
 assert.deepEqual(await recordInitialCustomBuildAssignment(db,a),reply(a,201));
});

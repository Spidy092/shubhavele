import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';

// Native disposable schema-only D1, never application or operator handlers.
test('trial review decision history links exact pending policy without state transition', {timeout:60000},async()=>{
 const mf=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',workers:[
  {name:'trial-decision-data-only',compatibilityDate:'2026-12-01',modules:true,d1Databases:['DB'],outboundService:'offline',script:'export default {fetch(){return new Response("unavailable",{status:405})}}'},
  {name:'offline',compatibilityDate:'2026-12-01',modules:true,script:'export default {fetch(){return new Response("offline",{status:503})}}'}]}));
 try{
  const db=await mf.getD1Database('DB','trial-decision-data-only');
  for(const filename of ['0001.sql','0002_trial_policy_snapshot.sql','0003_request_intents.sql','0004_trial_review_decision.sql']){
   const migration=await readFile(new URL('../workers/application/optional-migrations/studio-trials/'+filename,import.meta.url),'utf8');
   await db.batch(migration.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/).map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  }
  const run=(sql,...a)=>db.prepare(sql).bind(...a).run();
  const stamp=1800000000000,observed=stamp+10,reviewed=stamp+20;
  // Fictional pre-existing rows only. No operator action, session or activation.
  for(const [id,state] of [['a','pending_review'],['b','pending_review'],['c','pending_review'],['legacy','pending_review'],['history','rejected']]){
   await run('INSERT INTO studio_trial_requests(id,applicant_id,studio_name,email_verified_at_request,state,created_at,updated_at) VALUES(?,?,?,1,?,?,?)',id,'fictional-'+id,'Fixture Studio '+id,state,stamp,stamp);
   if(id==='legacy')continue;
   await run('INSERT INTO studio_trial_policy_snapshots VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',id,observed,1,7,1000000000,100,1,1,11,stamp,12,stamp,13,stamp,14,stamp,15,stamp,16,stamp);
  }
  const record=(id,request,choice,workspace,obs=observed,at=reviewed,reviewer='fictional-historical-reviewer')=>
   run('INSERT INTO studio_trial_review_decisions VALUES(?,?,?,?,?,?,?)',id,request,obs,reviewer,at,choice,workspace);
  await assert.rejects(record('legacy-review','legacy','approved','legacy-space'));
  await assert.rejects(record('history-review','history','approved','history-space'));
  await assert.rejects(record('unknown','unknown','approved','unknown-space'));
  await assert.rejects(record('wrong-observation','a','approved','space-a',observed+1));
  await assert.rejects(record('early','a','approved','space-a',observed,observed-1));
  await assert.rejects(record('bad-shape','a','approved',null));
  await assert.rejects(record('bad-shape','a','rejected','space-a'));
  await assert.rejects(record('bad-shape','a','approved','',observed,reviewed,''));
  await assert.rejects(record('bad-reviewer','a','approved','space-a',observed,reviewed,'fictional reviewer'));
  await record('decision-a','a','approved','space-a');
  await record('decision-b','b','rejected',null);
  await assert.rejects(record('decision-a2','a','rejected',null));
  await assert.rejects(record('decision-c','c','approved','space-a'));
  await assert.rejects(run('INSERT OR REPLACE INTO studio_trial_review_decisions VALUES(?,?,?,?,?,?,?)','decision-a','c',observed,'fictional-other',reviewed,'approved','space-c'));
  await assert.rejects(run('INSERT OR REPLACE INTO studio_trial_review_decisions VALUES(?,?,?,?,?,?,?)','decision-new','a',observed,'fictional-other',reviewed,'rejected',null));
  await assert.rejects(run('INSERT OR REPLACE INTO studio_trial_review_decisions VALUES(?,?,?,?,?,?,?)','decision-c','c',observed,'fictional-other',reviewed,'approved','space-a'));
  await assert.rejects(run("UPDATE studio_trial_review_decisions SET reviewer_subject='other' WHERE decision_id='decision-a'"));
  await assert.rejects(run("DELETE FROM studio_trial_policy_snapshots WHERE request_id='a'"));
  await assert.rejects(run("UPDATE studio_trial_policy_snapshots SET photo_limit=99 WHERE request_id='a'"));
  const joined=await db.prepare(`SELECT d.decision_id,d.decision,d.intended_workspace_id,d.snapshot_observed_at,
   p.duration_days,p.storage_bytes,p.photo_limit,p.seat_limit,p.project_limit,p.enabled_revision,
   p.duration_revision,p.storage_revision,p.photo_revision,p.seat_revision,p.project_revision,
   r.state,r.reviewed_at,r.trial_started_at,r.trial_expires_at,r.auto_promoted
   FROM studio_trial_review_decisions d JOIN studio_trial_policy_snapshots p ON p.request_id=d.request_id
   JOIN studio_trial_requests r ON r.id=d.request_id ORDER BY d.decision_id`).all();
  const fields={snapshot_observed_at:observed,duration_days:7,storage_bytes:1000000000,photo_limit:100,seat_limit:1,project_limit:1,
   enabled_revision:11,duration_revision:12,storage_revision:13,photo_revision:14,seat_revision:15,project_revision:16,
   state:'pending_review',reviewed_at:null,trial_started_at:null,trial_expires_at:null,auto_promoted:0};
  assert.deepEqual(joined.results,[
   {decision_id:'decision-a',decision:'approved',intended_workspace_id:'space-a',...fields},
   {decision_id:'decision-b',decision:'rejected',intended_workspace_id:null,...fields}
  ]);
  // Demonstrate ordered data retention remains possible, not an actual deletion policy.
  await run("DELETE FROM studio_trial_review_decisions WHERE request_id='b'");
  await run("DELETE FROM studio_trial_policy_snapshots WHERE request_id='b'");
  assert.equal(await db.prepare("SELECT count(*) AS n FROM studio_trial_review_decisions").first('n'),1);
  assert.equal(await db.prepare("SELECT state FROM studio_trial_requests WHERE id='b'").first('state'),'pending_review');
 }finally{await mf.dispose();}
});

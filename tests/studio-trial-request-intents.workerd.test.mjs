import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { submitStudioTrialRequest } from '../workers/application/studio-trials.mjs';
const NOW=1766600000000;
const input=(extra={})=>({applicantId:'fictional-applicant',studioName:'Fictional Studio',emailVerified:true,trialEnabled:true,
 configuredLimits:{durationDays:2,storageLimitMb:20,seatLimit:1},intentKey:'fixture-intent-one',...extra});
async function fixture(t){
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'trial-request-intents',modules:true,compatibilityDate:'2026-12-10',
  script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));
 t.after(()=>mf.dispose());const db=await mf.getD1Database('DB','trial-request-intents');
 for(const file of ['0001.sql','0003_request_intents.sql']){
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

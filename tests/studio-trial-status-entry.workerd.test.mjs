import test from 'node:test';
import assert from 'node:assert/strict';
import {trialStatusFixture} from './fixtures/studio-trial-status-local.mjs';
const root='/api/studio-trial/requests';
async function seed(db,applicant,id,withPolicy=true){
 const stamp=Date.now()-2000;
 await db.prepare(`INSERT INTO studio_trial_requests
   (id,applicant_id,studio_name,email_verified_at_request,state,auto_promoted,created_at,updated_at)
   VALUES(?,?,?,1,'pending_review',0,?,?)`).bind(id,applicant,'Fictional Studio',stamp,stamp+2).run();
 if(withPolicy)await db.prepare(`INSERT INTO studio_trial_policy_snapshots VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
   .bind(id,stamp+1,1,7,1000000000,100,1,1,2,stamp,2,stamp,2,stamp,2,stamp,2,stamp,2,stamp).run();
 return stamp;
}
test('actual local ordinary verified applicant reads an existing pending proposed-policy receipt only', {timeout:120000},async t=>{
 const f=await trialStatusFixture(t),a=await f.account('trial-status-a'),b=await f.account('trial-status-b');
 const id='fictional-trial-receipt',other='fictional-other-receipt',missing='fictional-no-policy';
 const stamp=await seed(f.db,a.id,id);await seed(f.db,b.id,other);await seed(f.db,a.id,missing,false);
 const snapshot=async()=>({requests:(await f.db.prepare('SELECT * FROM studio_trial_requests ORDER BY id').all()).results,policy:(await f.db.prepare('SELECT * FROM studio_trial_policy_snapshots ORDER BY request_id').all()).results});
 const before=await snapshot();
 const response=await f.call(root+'/'+id,{cookie:a.cookie});
 assert.match(response.headers.get('cache-control')||'',/no-store/);
 const own=await f.json(response,200);
 assert.deepEqual(own.request,{id,studioName:'Fictional Studio',state:'pending_review',durationDays:null,storageLimitMb:null,seatLimit:null,
  trialStartedAt:null,trialExpiresAt:null,createdAt:stamp,autoPromoted:false,productionAccessGranted:false,
  policyReceiptState:'recorded_proposed',proposedPolicy:{observedAt:stamp+1,durationDays:7,storageBytes:1000000000,photoLimit:100,seatLimit:1,projectLimit:1}});
 assert.equal((await f.call(root+'/'+id)).status,401);
 assert.equal((await f.call(root+'/'+other,{cookie:a.cookie})).status,404);
 const unknown=await f.json(await f.call(root+'/'+missing,{cookie:a.cookie}),200);
 assert.equal(unknown.request.policyReceiptState,'unavailable');assert.equal(unknown.request.proposedPolicy,null);
 for(const path of [root,root+'/'+id+'?list=all',root+'/'+id+'/extra'])
   assert.equal((await f.call(path,{cookie:a.cookie})).status,404);
 assert.equal((await f.call(root+'/'+id,{cookie:a.cookie,method:'POST',data:{state:'trial_active'}})).status,404);
 assert.deepEqual(await snapshot(),before);
});
test('ordinary trial-status local gate defaults off', {timeout:120000},async t=>{
 const f=await trialStatusFixture(t,{enabled:false}),a=await f.account('trial-status-off');
 const id='fictional-disabled-receipt';await seed(f.db,a.id,id);
 assert.equal((await f.call(root+'/'+id,{cookie:a.cookie})).status,404);
});

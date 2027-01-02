import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {stageApplicationRelease} from './application-stage.mjs';
const artifact=Buffer.from('fictional worker');
const prior='11111111-1111-1111-1111-111111111111';
const candidate='22222222-2222-2222-2222-222222222222';
const context={repository:'Spidy092/shubhavele',ref:'refs/heads/main',event:'workflow_dispatch',sha:'a'.repeat(40)};
const plan={surface:'application',target:'shubhavele-live-application',commit:context.sha,
  artifactDigest:createHash('sha256').update(artifact).digest('hex'),previousVersion:prior,
  inventoryDigest:'b'.repeat(64),verificationDigest:'c'.repeat(64)};
function fixture({review=true,rollback=true,driftAt=0,split=false,wrongStage=false,failUpload=false}={}){
  let reads=0,uploads=0;const calls=[];
  const snapshot={target:plan.target,version:prior,inventoryDigest:plan.inventoryDigest,percentage:100};
  const provider={
    readActive:async()=>{calls.push('read');reads++;return {...snapshot,
      percentage:split?50:100,version:reads===driftAt?candidate:prior};},
    verifyRollback:async()=>{calls.push('rollback-read');return rollback;},
    stageInactive:async(t,bytes,commit)=>{calls.push('stage');uploads++;
      assert.equal(t,plan.target);assert.equal(commit,plan.commit);assert.deepEqual(bytes,artifact);
      if(failUpload)throw Error('uncertain upload');return candidate;},
    readInactive:async()=>{calls.push('read-inactive');return {...snapshot,version:candidate,active:false,
      commit:plan.commit,artifactDigest:wrongStage?'d'.repeat(64):plan.artifactDigest};},
    activateIfCurrentSnapshot:async()=>assert.fail('No activation'),
    deploy:async()=>assert.fail('No deployment'),
  };
  return {adapters:{provider,evidence:{verifyReviewedRelease:async()=>review}},
    uploads:()=>uploads,calls};
}
test('exact known application is staged inactive and active state reread',async()=>{
  const f=fixture();
  assert.deepEqual(await stageApplicationRelease(plan,context,artifact,f.adapters),
    {status:'inactive-awaiting-authorization',candidate,previousVersion:prior});
  assert.deepEqual(f.calls,['read','rollback-read','read','stage','read-inactive','read']);
  assert.equal(f.uploads(),1);
});
for(const [name,changes] of Object.entries({unreviewed:{review:false},rollback:{rollback:false},
  initialDrift:{driftAt:1},preUploadDrift:{driftAt:2},split:{split:true}})){
  test(name+' stops before upload',async()=>{const f=fixture(changes);
    await assert.rejects(stageApplicationRelease(plan,context,artifact,f.adapters));assert.equal(f.uploads(),0);
  });
}
for(const [name,changes] of Object.entries({postUploadDrift:{driftAt:3},readback:{wrongStage:true},
  uncertainty:{failUpload:true}})){
  test(name+' stops after one inactive attempt; never retries or promotes',async()=>{const f=fixture(changes);
    await assert.rejects(stageApplicationRelease(plan,context,artifact,f.adapters));assert.equal(f.uploads(),1);
  });
}
test('wrong target, event, artifact, commit and absent adapters cannot upload',async()=>{
  const f=fixture();
  await assert.rejects(stageApplicationRelease({...plan,surface:'pages',target:'shubhavele.life'},context,artifact,f.adapters));
  await assert.rejects(stageApplicationRelease(plan,{...context,event:'push'},artifact,f.adapters));
  await assert.rejects(stageApplicationRelease({...plan,commit:'e'.repeat(40)},context,artifact,f.adapters));
  await assert.rejects(stageApplicationRelease(plan,context,Buffer.from('different'),f.adapters));
  await assert.rejects(stageApplicationRelease(plan,context,artifact,null));
  assert.equal(f.uploads(),0);
});

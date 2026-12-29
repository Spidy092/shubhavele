import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {runMainRelease} from './main-release-runner.mjs';
const bytes=Buffer.from('synthetic artifact'),previous='11111111-1111-1111-1111-111111111111',candidate='22222222-2222-2222-2222-222222222222',newer='33333333-3333-3333-3333-333333333333';
const context={repository:'Spidy092/shubhavele',ref:'refs/heads/main',event:'workflow_dispatch',sha:'a'.repeat(40)};
const plan={surface:'application',target:'shubhavele-live-application',commit:context.sha,artifactDigest:createHash('sha256').update(bytes).digest('hex'),inventoryDigest:'b'.repeat(64),verificationDigest:'c'.repeat(64),previousVersion:previous};
function fixture(options={}){
 const calls=[]; let active=previous, inventory=plan.inventoryDigest;
 const snapshot=version=>({target:plan.target,inventoryDigest:inventory,version});
 const evidence={verifyReviewedRelease:async()=>{calls.push('evidence');return options.review!==false},authorizeActivation:async()=>{calls.push('authorize');if(options.driftInventoryDuringAuthorization)inventory='e'.repeat(64);return options.authorize!==false}};
 const provider={
 readActive:async()=>{calls.push('active');return snapshot(active)},
 verifyRollback:async()=>{calls.push('verify-rollback');return options.rollback!==false},
 stageInactive:async()=>{calls.push('stage');if(options.driftBeforeActivation)active=newer;return candidate},
 readInactive:async()=>{calls.push('inactive');return {...snapshot(candidate),commit:plan.commit,artifactDigest:options.badArtifact?'d'.repeat(64):plan.artifactDigest,active:false}},
 activateIfCurrentSnapshot:async(_target,expected,next)=>{calls.push(next===candidate?'activate':'rollback');if(options.driftInventoryDuringRollback&&next===previous)inventory='e'.repeat(64);if(active!==expected.version||inventory!==expected.inventoryDigest)return false;active=next;if(options.unknownWrite&&next===candidate)throw Error('timeout');return true},
 verifyPostflight:async(_target,version)=>{calls.push(version===candidate?'postflight':'rollback-postflight');if(options.newerAfter&&version===candidate){active=newer;return false}if(options.newerAfterSuccessfulPostflight&&version===candidate)active=newer;if(options.inventoryAfterSuccessfulPostflight&&version===candidate)inventory='e'.repeat(64);if(options.newerAfterRollbackPostflight&&version===previous)active=newer;return version===previous||!options.failPostflight},
 };
 return {calls,adapters:{evidence,provider},active:()=>active};
}
test('success follows exact stage, readback, authority, activation, postflight order',async()=>{const f=fixture();assert.equal((await runMainRelease(plan,context,bytes,f.adapters)).status,'verified-active');assert.deepEqual(f.calls,['evidence','active','verify-rollback','stage','inactive','active','authorize','activate','active','postflight','active']);assert.equal(f.active(),candidate)});
test('tampered bytes denied before adapters',async()=>{const f=fixture();await assert.rejects(runMainRelease(plan,context,Buffer.from('tampered'),f.adapters));assert.deepEqual(f.calls,[])});
test('missing review or rollback evidence blocks before staging',async()=>{for(const opts of [{review:false},{rollback:false}]){const f=fixture(opts);await assert.rejects(runMainRelease(plan,context,bytes,f.adapters));assert.ok(!f.calls.includes('stage'))}});
test('mismatched staged hash or concurrent active drift cannot activate',async()=>{for(const opts of [{badArtifact:true},{driftBeforeActivation:true}]){const f=fixture(opts);await assert.rejects(runMainRelease(plan,context,bytes,f.adapters));assert.ok(!f.calls.includes('activate'))}});
test('without separate final authority the verified candidate stays inactive',async()=>{const f=fixture({authorize:false});assert.equal((await runMainRelease(plan,context,bytes,f.adapters)).status,'inactive-awaiting-authorization');assert.equal(f.active(),previous);assert.ok(!f.calls.includes('activate'))});
test('postflight failure conditionally rolls back and verifies previous',async()=>{const f=fixture({failPostflight:true});assert.equal((await runMainRelease(plan,context,bytes,f.adapters)).status,'verified-rollback');assert.equal(f.active(),previous);assert.deepEqual(f.calls.slice(-6),['postflight','active','rollback','active','rollback-postflight','active'])});
test('uncertain activation rereads then rolls back only exact candidate',async()=>{const f=fixture({unknownWrite:true});assert.equal((await runMainRelease(plan,context,bytes,f.adapters)).status,'verified-rollback');assert.equal(f.active(),previous)});
test('concurrent newer release never overwritten by rollback',async()=>{const f=fixture({newerAfter:true});assert.equal((await runMainRelease(plan,context,bytes,f.adapters)).status,'manual-reconciliation');assert.equal(f.active(),newer);assert.ok(!f.calls.includes('rollback'))});
test('same active version with inventory drift during authorization cannot activate',async()=>{const f=fixture({driftInventoryDuringAuthorization:true});assert.equal((await runMainRelease(plan,context,bytes,f.adapters)).status,'activation-not-applied');assert.equal(f.active(),previous)});
test('version-only legacy adapter rejected before staging',async()=>{const f=fixture();f.adapters.provider.activateIfCurrent=f.adapters.provider.activateIfCurrentSnapshot;delete f.adapters.provider.activateIfCurrentSnapshot;await assert.rejects(runMainRelease(plan,context,bytes,f.adapters));assert.deepEqual(f.calls,[])});
test('successful postflight followed by later version or inventory drift is not success',async()=>{for(const opts of [{newerAfterSuccessfulPostflight:true},{inventoryAfterSuccessfulPostflight:true}]){const f=fixture(opts);assert.equal((await runMainRelease(plan,context,bytes,f.adapters)).status,'manual-reconciliation');assert.ok(!f.calls.includes('rollback'))}});
test('rollback conditionally compares inventory and never overwrites drift',async()=>{const f=fixture({failPostflight:true,driftInventoryDuringRollback:true});assert.equal((await runMainRelease(plan,context,bytes,f.adapters)).status,'manual-reconciliation');assert.equal(f.active(),candidate)});
test('rollback postflight success followed by newer version does not claim verified rollback',async()=>{const f=fixture({failPostflight:true,newerAfterRollbackPostflight:true});assert.equal((await runMainRelease(plan,context,bytes,f.adapters)).status,'manual-reconciliation');assert.equal(f.active(),newer)});

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {estimateLocalTransferDrain as estimate} from '../local-transfer-drain.mjs';

test('LP-21: ideal fixed upload time and observed net drain are distinct',()=>{
 const result=estimate({pendingBytes:300,uploadBitsPerSecond:800,incomingBitsPerSecond:500});
 assert.deepEqual(result,{
  kind:'local-transfer-drain-estimate',state:'estimated-at-observed-rates',
  pendingBytes:'300',uploadBitsPerSecond:'800',incomingBitsPerSecond:'500',spareBitsPerSecond:'300',
  idealTransferSeconds:'3',estimatedDrainSeconds:'8',
 });
});

test('LP-21: equal intake, overload and observed zero upload do not have a drain estimate',()=>{
 for(const [upload,incoming,spare] of [[100,100,'0'],[100,120,'-20'],[0,0,'0']]){
  const result=estimate({pendingBytes:10,uploadBitsPerSecond:upload,incomingBitsPerSecond:incoming});
  assert.equal(result.state,'not-draining-at-observed-rates');
  assert.equal(result.estimatedDrainSeconds,null);
  assert.equal(result.spareBitsPerSecond,spare);
  assert.equal(result.idealTransferSeconds,upload===0?null:'1');
 }
});

test('LP-21: unknown total or rates are not defaults, and a known empty snapshot is not readiness',()=>{
 const unknownVolume=estimate({pendingBytes:null,uploadBitsPerSecond:20,incomingBitsPerSecond:10});
 assert.equal(unknownVolume.state,'unknown');
 assert.equal(unknownVolume.pendingBytes,null);
 assert.equal(unknownVolume.estimatedDrainSeconds,null);
 const unknownIntake=estimate({pendingBytes:10,uploadBitsPerSecond:20,incomingBitsPerSecond:null});
 assert.equal(unknownIntake.state,'unknown');
 assert.equal(unknownIntake.idealTransferSeconds,'4');
 assert.equal(unknownIntake.estimatedDrainSeconds,null);
 const unmeasured=estimate({pendingBytes:10,uploadBitsPerSecond:null,incomingBitsPerSecond:0});
 assert.equal(unmeasured.state,'unknown');
 assert.equal(unmeasured.spareBitsPerSecond,null);
 assert.equal(unmeasured.idealTransferSeconds,null);
 const empty=estimate({pendingBytes:0,uploadBitsPerSecond:0,incomingBitsPerSecond:12});
 assert.equal(empty.state,'empty-snapshot');
 assert.equal(empty.spareBitsPerSecond,'-12');
 assert.equal(empty.estimatedDrainSeconds,null);
});

test('uses exact byte and bit arithmetic beyond Number safe precision',()=>{
 const result=estimate({pendingBytes:'9007199254740993',uploadBitsPerSecond:'64',incomingBitsPerSecond:'32'});
 assert.equal(result.pendingBytes,'9007199254740993');
 assert.equal(result.idealTransferSeconds,'1125899906842625');
 assert.equal(result.estimatedDrainSeconds,'2251799813685249');
});

test('requires explicit integral observations and never guesses units or omitted rates',()=>{
 const valid={pendingBytes:1,uploadBitsPerSecond:16,incomingBitsPerSecond:0};
 assert.equal(estimate(valid).estimatedDrainSeconds,'1');
 for(const field of Object.keys(valid)){
  const missing={...valid};delete missing[field];
  assert.throws(()=>estimate(missing),{code:'INVALID_LOCAL_TRANSFER_OBSERVATION',field});
  for(const value of [-1,1.1,Infinity,Number.MAX_SAFE_INTEGER+1,undefined,'1 MiB','1e3',false]){
   assert.throws(()=>estimate({...valid,[field]:value}),{code:'INVALID_LOCAL_TRANSFER_OBSERVATION',field});
  }
 }
});

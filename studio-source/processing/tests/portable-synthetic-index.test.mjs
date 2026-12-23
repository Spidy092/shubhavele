import {test} from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {execFile} from 'node:child_process';import {promisify} from 'node:util';import {fileURLToPath} from 'node:url';
import {openPortableSyntheticIndex} from '../portable-synthetic-index.mjs';
const exec=promisify(execFile),worker=fileURLToPath(new URL('./fixtures/cold-index-process.mjs',import.meta.url));
for(const mode of ['hybrid','cloud'])test(mode+': cold receiver cannot search after an early producer exit, can independently serve a different subject after complete handover',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'shv-independent-query-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=join(dir,'receiver.db');
  const run=async command=>JSON.parse((await exec(process.execPath,[worker,path,command,mode],{timeout:20000})).stdout);
  assert.deepEqual(await run('partial'),['staging','staged','incomplete']); // producer process really exited
  assert.equal(await run('probe'),'probe-unavailable');
  assert.equal((await run('fresh-visitor')).state,'manual-only');
  assert.deepEqual(await run('complete'),['staging','staged','visible']); // producer exited again
  assert.equal((await run('fresh-visitor')).state,'manual-only'); // a write receipt is not a live independent probe
  assert.equal(await run('probe'),'current-independent-probe-verified');
  assert.equal(await run('probe'),'challenge-used');
  assert.deepEqual(await run('fresh-visitor'),{state:'candidate-review-only',count:121,matchedFreshSet:true});
  assert.equal((await run('changed-profile')).state,'manual-only');assert.equal((await run('disabled')).state,'manual-only');
});
const scope={workspace:'fixture-w',project:'fixture-p',event:'fixture-e'};
const target={scope,mode:'cloud',generation:1,profile:'fixture-p',indexRevision:'fixture-r'};
const assets=['fixture-photo-a','fixture-photo-b'],subject='fixture-subject';
const gate={...target,subject,notice:'fixture-n',consentRevision:'fixture-c',permittedAdult:true,syntheticOnly:true,purpose:'event-private-discovery'};
const row={asset:assets[0],tags:[subject]},other={asset:assets[1],tags:[]};
const challenge={id:'fixture-probe',expectedAssetIds:[assets[0]]};
function rig(t){let current={...target,probeId:challenge.id},grant={target,subject,challenge};
  const db=openPortableSyntheticIndex(':memory:',{readImportGrant:()=>target,readCurrentRoute:()=>current,readProbeGrant:()=>grant});
  t.after(()=>db.close());return {db,setCurrent:v=>current=v,setProbe:v=>grant=v};}
test('immutable declared source, duplicates, conflict poisoning and profile isolation',t=>{
  const {db}=rig(t);assert.equal(db.begin(target,assets),'staging');
  assert.equal(db.begin(target,[assets[0]]),'manifest-conflict');
  assert.equal(db.stage({...target,profile:'fixture-wrong'},[row]),'import-held');
  assert.equal(db.stage(target,[row,{asset:'fixture-outside',tags:[]}]),'outside-manifest');
  assert.equal(db.stage(target,[other]),'staged');assert.equal(db.seal(target),'incomplete');
  assert.equal(db.stage(target,[row,row]),'staged');assert.equal(db.stage(target,[{...row,tags:[]}]),'conflicting-evidence');
  assert.equal(db.seal(target),'not-staging');assert.equal(db.probe(target),'probe-unavailable');
});
test('absent and group tags, corrupt or reused challenge, revision/subject rechecks and exact permitted subset',async t=>{
  const {db,setProbe,setCurrent}=rig(t);db.begin(target,assets);db.stage(target,[{...row,tags:[subject,'fixture-family']},other]);db.seal(target);
  setProbe({target,subject,challenge:{...challenge,expectedAssetIds:[assets[1]]}});
  assert.equal(db.probe(target),'pending-independent-probe');assert.equal(db.probe(target),'challenge-used');
  const next={...challenge,id:'fixture-proof2'};setProbe({target,subject,challenge:next});
  assert.equal(db.probe(target),'current-independent-probe-verified');
  const scan=(s,subset,read=()=>s)=>db.query({stamp:s,assetIds:subset},read,1);
  assert.equal((await scan(gate,assets)).state,'manual-only'); // current route still points at failed challenge
  setCurrent({...target,probeId:next.id});
  assert.deepEqual((await scan(gate,[assets[1]])).candidateIds,[]);
  assert.deepEqual((await scan({...gate,subject:'fixture-family'},assets)).candidateIds,[assets[0]]);
  let n=0;const r=await scan(gate,assets,()=>++n===3?{...gate,permittedAdult:false}:gate);
  assert.deepEqual(r,{state:'manual-only',reason:'consent-or-route-changed'});
  assert.equal((await scan({...gate,scope:{...scope,event:'fixture-other'}},assets)).state,'manual-only');
});

test('privacy retirement erases rows and probe receipts and tombstones an old importer or out-of-order late intake',async t=>{
  let purge;const r={...target,probeId:challenge.id},db=openPortableSyntheticIndex(':memory:',{
    readImportGrant:()=>target,readProbeGrant:()=>({target,subject,challenge}),readCurrentRoute:()=>r,readPurgeGrant:()=>purge});
  t.after(()=>db.close());db.begin(target,assets);db.stage(target,[row,other]);db.seal(target);db.probe(target);
  assert.deepEqual((await db.query({stamp:gate,assetIds:assets},()=>gate,4)).candidateIds,[assets[0]]);
  assert.equal(db.retire(target),'retirement-held');purge=target;assert.equal(db.retire(target),'retired');
  assert.equal((await db.query({stamp:gate,assetIds:assets},()=>gate,4)).state,'manual-only');
  assert.equal(db.begin(target,assets),'retired');assert.equal(db.stage(target,[row]),'not-staging');
  assert.equal(db.probe(target),'probe-unavailable');
  const next={...target,indexRevision:'fixture-never-arrived'};purge=next;assert.equal(db.retire(next),'retired');
  assert.equal(db.retire(target),'retirement-held');
});

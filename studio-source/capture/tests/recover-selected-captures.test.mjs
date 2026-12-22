import assert from 'node:assert/strict';
import {test} from 'node:test';
import {spawnSync} from 'node:child_process';
import {mkdir,mkdtemp,open,readFile,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openLocalCaptureJournal} from '../local-capture-journal.mjs';
import {recoverSelectedCaptures} from '../recover-selected-captures.mjs';

const opts={skip:process.platform!=='linux' && 'selected local capture recovery qualified on Linux',timeout:12000};
const scope={workspace:'synthetic-studio',project:'synthetic-project',event:'synthetic-wedding'};
const ref=(device,source='frame-1',event=scope.event)=>({...scope,device,function:'reception',source,event});
const budget={plannedBytes:65536,reserveBytes:65536}; // Explicit test values only, not a product default.
async function fixture(t){
  const dir=await mkdtemp(join(tmpdir(),'synthetic-capture-recovery-'));
  const storage=join(dir,'journal');await mkdir(storage,{mode:0o700});
  const files=[],journals=[];
  t.after(async()=>{
    try {for(const file of files)await file.close();for(const journal of journals)journal.close();}
    finally {await rm(dir,{recursive:true,force:true});}
  });
  return {
    storage,
    async stage(bucket,bytes) {
      const folder=join(dir,bucket);await mkdir(folder);
      const path=join(folder,'IMG_0001.JPG');
      await writeFile(path,bytes,{mode:0o600});
      return path;
    },
    async file(path){const handle=await open(path,'r');files.push(handle);return handle;},
    journal(){const j=openLocalCaptureJournal(storage);journals.push(j);return j;},
  };
}

test('LP-16 local selected batch: stop before the later row commits, reopen, and resume both same-name sources without duplication',opts,async t=>{
  const fx=await fixture(t),a=ref('camera-one'),b=ref('camera-two');
  const pathOne=await fx.stage('disposable-card-one','synthetic camera one');
  const pathTwo=await fx.stage('disposable-card-two','synthetic camera two');
  const childScript=`
    import {open} from 'node:fs/promises';
    import {writeSync} from 'node:fs';
    import {openLocalCaptureJournal} from ${JSON.stringify(new URL('../local-capture-journal.mjs',import.meta.url).href)};
    import {recoverSelectedCaptures} from ${JSON.stringify(new URL('../recover-selected-captures.mjs',import.meta.url).href)};
    const [storage,pathOne,pathTwo,input]=process.argv.slice(1);
    const {scope,a,b,budget}=JSON.parse(input);
    const journal=openLocalCaptureJournal(storage);
    const one=await open(pathOne,'r'),two=await open(pathTwo,'r');
    const interrupt={stat:two.stat.bind(two),read(){
      writeSync(1,'second source entered read, before journal insert');
      process.kill(process.pid,'SIGKILL');
    }};
    await recoverSelectedCaptures({journal,scope,budget,selection:[{ref:a,handle:one},{ref:b,handle:interrupt}]});`;
  const child=spawnSync(process.execPath,['--input-type=module','-e',childScript,
    fx.storage,pathOne,pathTwo,JSON.stringify({scope,a,b,budget})],{encoding:'utf8',timeout:7000});
  assert.equal(child.signal,'SIGKILL',child.stderr);
  assert.match(child.stdout,/second source entered read, before journal insert/);

  const journal=fx.journal();
  const [first]=journal.pendingReferences(scope);
  assert.equal(first.device,a.device);
  assert.equal(journal.pendingReferences(scope).length,1);
  const one=await fx.file(pathOne),two=await fx.file(pathTwo);
  const chosen=[{ref:a,handle:one},{ref:b,handle:two}];
  const recovery=await recoverSelectedCaptures({journal,scope,budget,selection:chosen});
  assert.equal(recovery.state,'selection-recorded-locally');
  assert.deepEqual(recovery.entries.map(x=>[x.ref.device,x.status]),
    [['camera-one','already-recorded'],['camera-two','recorded-local']]);
  assert.deepEqual(recovery.counts,{recorded:1,alreadyRecorded:1,needsReview:0,unconfirmed:0,notAttempted:0});
  const refs=journal.pendingReferences(scope);
  assert.equal(refs.length,2);
  assert.deepEqual(refs[0],first);
  assert.notEqual(refs[0].sha,refs[1].sha);
  const replay=await recoverSelectedCaptures({journal,scope,budget,selection:chosen});
  assert.deepEqual(replay.entries.map(x=>x.sequence),recovery.entries.map(x=>x.sequence));
  assert.equal(replay.counts.alreadyRecorded,2);
  assert.equal(await readFile(pathOne,'utf8'),'synthetic camera one');
  assert.equal(await readFile(pathTwo,'utf8'),'synthetic camera two');
});

test('mixed scope or duplicate refs fail before reads; low storage pauses before recording any selected source',opts,async t=>{
  const fx=await fixture(t),journal=fx.journal(),a=ref('camera-one'),b=ref('camera-two');
  const hit=await fx.stage('selected-recovery-source','synthetic media');
  const raw=await fx.file(hit);let reads=0;
  const tracked={stat:(...args)=>{reads++;return raw.stat(...args);},read:raw.read.bind(raw)};
  const selection=[{ref:a,handle:tracked},{ref:b,handle:tracked}];
  await assert.rejects(recoverSelectedCaptures({journal,scope,budget,selection:[selection[0],{ref:a,handle:tracked}]}),
    {code:'DUPLICATE_RECOVERY_REFERENCE'});
  await assert.rejects(recoverSelectedCaptures({journal,scope,budget,selection:[selection[0],{ref:ref('camera-two','frame-1','another-event'),handle:tracked}]}),
    {code:'RECOVERY_SCOPE_MISMATCH'});
  const {volume}=journal.localDiskPreflight(scope);
  const beyond={plannedBytes:1,reserveBytes:Number(volume.volumeBytes)};
  for(const [requested,reason] of [[beyond,'insufficient-local-space'],[undefined,'budget-not-set']]){
    const report=await recoverSelectedCaptures({journal,scope,budget:requested,selection});
    assert.equal(report.state,'paused-local-recovery');
    assert.equal(report.stopReason,reason);
    assert.deepEqual(report.entries.map(x=>x.status),['not-attempted','not-attempted']);
  }
  assert.equal(reads,0);
  assert.deepEqual(journal.pendingReferences(scope),[]);
});

test('a changed or unreadable selection does not drop healthy siblings; uncertain writes stop subsequent attempts',opts,async t=>{
  const fx=await fixture(t),journal=fx.journal();
  const saved=await fx.file(await fx.stage('initial','original bytes'));
  const edit=await fx.file(await fx.stage('changed','replaced bytes'));
  const fresh=await fx.file(await fx.stage('new','next completed file'));
  const blocked=await fx.file(await fx.stage('unreadable','synthetic closed descriptor'));await blocked.close();
  const a=ref('camera-one'),b=ref('camera-two'),c=ref('camera-three');
  await journal.recordCompleted(a,saved);
  const [old]=journal.pendingReferences(scope);
  const selection=[{ref:a,handle:edit},{ref:b,handle:blocked},{ref:c,handle:fresh}];
  const out=await recoverSelectedCaptures({journal,scope,budget,selection});
  assert.equal(out.state,'local-source-review-needed');
  assert.deepEqual(out.entries.map(x=>x.status),['source-conflict','unreadable-source','recorded-local']);
  assert.deepEqual(journal.pendingReferences(scope)[0],old);
  assert.doesNotMatch(JSON.stringify(out),/IMG_0001|\/tmp\/|EBADF/);
  const b2=ref('camera-two','later-frame'),a2=ref('camera-one','later-frame');
  let writes=0;
  const unreliable={
    localDiskPreflight:journal.localDiskPreflight,
    async recordCompleted(r,h){
      const result=await journal.recordCompleted(r,h);writes++;
      if(writes===1)throw Error('simulated lost response after local commit');
      return result;
    },
  };
  const original=[{ref:b2,handle:fresh},{ref:a2,handle:fresh}];
  const uncertain=await recoverSelectedCaptures({journal:unreliable,scope,budget,selection:original});
  assert.equal(uncertain.stopReason,'journal-write-unconfirmed');
  assert.deepEqual(uncertain.entries.map(x=>x.status),['journal-write-unconfirmed','not-attempted']);
  assert.equal(writes,1);
  const again=await recoverSelectedCaptures({journal,scope,budget,selection:original});
  assert.deepEqual(again.entries.map(x=>x.status),['already-recorded','recorded-local']);
});

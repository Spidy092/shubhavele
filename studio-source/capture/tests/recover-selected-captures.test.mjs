import assert from 'node:assert/strict';
import {test} from 'node:test';
import {spawnSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {appendFile,mkdir,mkdtemp,open,readFile,rm,writeFile} from 'node:fs/promises';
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
    closeJournal(j){j.close();journals.splice(journals.indexOf(j),1);},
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

test('LP-16 local selection pauses on a real SQLite preflight lock, then resumes unchanged after reopen',opts,async t=>{
  const fx=await fixture(t),journal=fx.journal(),a=ref('camera-one'),b=ref('camera-two');
  const pathOne=await fx.stage('locked-journal-source-one','first retained synthetic source');
  const pathTwo=await fx.stage('locked-journal-source-two','second retained synthetic source');
  const one=await fx.file(pathOne),two=await fx.file(pathTwo);
  await journal.recordCompleted(a,one);
  const [first]=journal.pendingReferences(scope);
  let stats=0,reads=0;
  const track=handle=>({
    stat:(...args)=>{stats++;return handle.stat(...args);},
    read:(...args)=>{reads++;return handle.read(...args);},
  });
  const selection=[{ref:a,handle:track(one)},{ref:b,handle:track(two)}];
  const otherConnection=new DatabaseSync(join(fx.storage,'capture-journal-v1.sqlite3'));
  let held=false,paused;
  try {
    otherConnection.exec('BEGIN EXCLUSIVE');
    held=true;
    paused=await recoverSelectedCaptures({journal,scope,budget,selection});
  } finally {
    if(held)otherConnection.exec('ROLLBACK');
    otherConnection.close();
  }
  assert.equal(paused.state,'paused-local-recovery');
  assert.equal(paused.stopReason,'journal-preflight-locked');
  assert.deepEqual(paused.counts,{recorded:0,alreadyRecorded:0,needsReview:0,unconfirmed:0,notAttempted:2});
  assert.deepEqual(paused.entries.map(({status,sequence})=>[status,sequence]),
    [['not-attempted',null],['not-attempted',null]]);
  assert.ok(paused.entries.every(x=>/reopen.*retry the same selection/i.test(x.nextAction)));
  assert.doesNotMatch(JSON.stringify(paused),/IMG_0001|\/tmp\/|SQLITE|database is locked/i);
  assert.equal(stats,0);
  assert.equal(reads,0);
  assert.deepEqual(journal.pendingReferences(scope),[first]);

  await assert.rejects(recoverSelectedCaptures({journal,scope,budget:{plannedBytes:0,reserveBytes:0},selection}),
    {code:'INVALID_LOCAL_CAPTURE_BUDGET'});
  assert.equal(stats,0);
  fx.closeJournal(journal);
  const reopened=fx.journal();
  const resumed=await recoverSelectedCaptures({journal:reopened,scope,budget,selection});
  assert.deepEqual(resumed.entries.map(x=>x.status),['already-recorded','recorded-local']);
  assert.equal(resumed.entries[0].sequence,first.sequence);
  assert.deepEqual(reopened.pendingReferences(scope).map(x=>[x.device,x.status]),
    [['camera-one','pending'],['camera-two','pending']]);
  assert.notEqual(reopened.pendingReferences(scope)[1].sha,first.sha);
  assert.equal(await readFile(pathOne,'utf8'),'first retained synthetic source');
  assert.equal(await readFile(pathTwo,'utf8'),'second retained synthetic source');
});

test('LP-14 growing selected source leaves same-name sibling intact and retries only completed bytes after reopen',opts,async t=>{
 const fx=await fixture(t);let j=fx.journal();
 const one=await fx.stage('card-one','initial'), two=await fx.stage('card-two','other');
 const h1=await fx.file(one), h2=await fx.file(two);
 const a=ref('camera-growing'), b=ref('camera-ready');let appended=false;
 const growing={stat:h1.stat.bind(h1),async read(...args){
   const result=await h1.read(...args);
   if(!appended){appended=true;await appendFile(one,'-final');}return result;
 }};
 const out=await recoverSelectedCaptures({journal:j,scope,budget,selection:[{ref:a,handle:growing},{ref:b,handle:h2}]});
 assert.deepEqual(out.entries.map(x=>x.status),['source-changing','recorded-local']);
 const prior=j.pendingReferences(scope);assert.equal(prior.length,1);assert.equal(prior[0].device,b.device);
 fx.closeJournal(j);j=fx.journal();assert.deepEqual(j.pendingReferences(scope),prior);
 const input={journal:j,scope,budget,selection:[{ref:a,handle:h1},{ref:b,handle:h2}]};
 const resumed=await recoverSelectedCaptures(input);
 assert.deepEqual(resumed.entries.map(x=>x.status),['recorded-local','already-recorded']);
 assert.equal(resumed.entries[1].sequence,prior[0].sequence);
 const receipt=await j.checkForRetry(a,h1);assert.equal(receipt.byteSize,Buffer.byteLength('initial-final'));
 const repeated=await recoverSelectedCaptures(input);assert.equal(repeated.counts.alreadyRecorded,2);
 assert.equal(j.pendingReferences(scope).length,2);assert.equal(await readFile(two,'utf8'),'other');
});

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdir,mkdtemp,open,rename,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openLocalCaptureJournal} from '../local-capture-journal.mjs';

const checks={skip:process.platform!=='linux' && 'journal volume measurements require Linux',timeout:10000};
const scope={workspace:'fixture-workspace',project:'fixture-project',event:'fixture-event'};
const ref=(source,event=scope.event)=>({...scope,event,source,device:'fixture-device',function:'reception'});

async function fixture(t) {
 const dir=await mkdtemp(join(tmpdir(),'synthetic-capture-disk-'));
 const storage=join(dir,'journal');await mkdir(storage,{mode:0o700});
 const journal=openLocalCaptureJournal(storage);
 let current=journal;
 t.after(async()=>{try {current?.close();} finally {await rm(dir,{recursive:true,force:true});}});
 async function oneSource(j,reference){
   const file=join(dir,'synthetic-input');
   await writeFile(file,'disposable synthetic bytes',{mode:0o600});
   const fh=await open(file,'r');
   try {await j.recordCompleted(reference,fh);} finally {await fh.close();}
 }
 return {dir,storage,journal,oneSource,reopen(){current.close();current=undefined;current=openLocalCaptureJournal(storage);return current;}};
}

test('restart preflight reports the authorized event reference count and an exact explicit local space decision',checks,async t=>{
 const {journal,reopen,oneSource}=await fixture(t);
 for(const reference of [ref('first'),ref('second'),ref('foreign','fixture-other-event')])await oneSource(journal,reference);
 const reopened=reopen(),before=reopened.pendingReferences(scope);
 const unknownBudget=reopened.localDiskPreflight(scope);
 assert.equal(unknownBudget.kind,'local-capture-disk-preflight');
 assert.equal(unknownBudget.status,'budget-not-set');
 assert.equal(unknownBudget.recordedLocalReferences,2);
 assert.deepEqual(unknownBudget.scope,scope);
 assert.equal(unknownBudget.budget,null);
 assert.equal(reopened.localDiskPreflight({...scope,event:'fixture-other-event'}).recordedLocalReferences,1);
 const {volumeBytes,availableBytes}=unknownBudget.volume;
 assert.match(volumeBytes,/^[1-9]\d*$/);
 assert.ok(BigInt(availableBytes)>0n&&BigInt(availableBytes)<=BigInt(volumeBytes));

 // The installed test volume has free blocks. Ask for more than its total
 // capacity to prove the hold without consuming any data space.
 const held=reopened.localDiskPreflight(scope,{plannedBytes:1,reserveBytes:Number(volumeBytes)});
 assert.equal(held.status,'insufficient-local-space');
 assert.equal(held.budget.totalRequestedBytes,String(BigInt(volumeBytes)+1n));
 assert.match(held.nextAction,/Pause this batch/);
 const passes=reopened.localDiskPreflight(scope,{plannedBytes:1,reserveBytes:0});
 assert.equal(passes.status,'meets-requested-budget');
 assert.match(passes.nextAction,/space is not reserved/);
 assert.equal(passes.recordedLocalReferences,2);
 assert.deepEqual(reopened.pendingReferences(scope),before);
 assert.doesNotMatch(JSON.stringify(passes),/synthetic-input|capture-journal|\/tmp\/|sha256/);
 for(const input of [null,{}, {plannedBytes:1},{plannedBytes:'1',reserveBytes:0},
   {plannedBytes:1,reserveBytes:-1},{plannedBytes:0,reserveBytes:0}]){
   assert.throws(()=>reopened.localDiskPreflight(scope,input),{code:'INVALID_LOCAL_CAPTURE_BUDGET'});
 }
});

test('a replaced journal directory is not measured as if it were the earlier authorized volume',checks,async t=>{
 const {dir,storage,journal,oneSource}=await fixture(t);
 await oneSource(journal,ref('existing-reference'));
 await rename(storage,join(dir,'journal-moved'));
 await mkdir(storage,{mode:0o700});
 const r=journal.localDiskPreflight(scope,{plannedBytes:1,reserveBytes:0});
 assert.equal(r.status,'capacity-unknown');
 assert.equal(r.volume,null);
 assert.equal(r.recordedLocalReferences,1);
 assert.match(r.nextAction,/approved local journal directory/);
});

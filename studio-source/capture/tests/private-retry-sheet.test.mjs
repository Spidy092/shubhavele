import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdir,mkdtemp,open,rename,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {openLocalCaptureJournal} from '../local-capture-journal.mjs';
import {buildPrivateRetrySheet} from '../private-retry-sheet.mjs';
import {recoverSelectedCaptures} from '../recover-selected-captures.mjs';

const scope={workspace:'fixture-studio',project:'fixture-project',event:'Fixture <event>'};
const ref=(source,extras={})=>({...scope,device:'test-card',function:'reception',source,...extras});

test('private diagnostics reads real local retry results and presents exceptions first without disclosing paths or granting delivery', {
 skip:process.platform!=='linux' && 'local capture sheet verification on Linux only',timeout:10000,
},async t=>{
 const dir=await mkdtemp(join(tmpdir(),'fixture-private-retry-sheet-'));
 const journal=openLocalCaptureJournal(dir); const handles=[];
 t.after(async()=>{
   try {for(const handle of handles)await handle.close();journal.close();}
   finally {await rm(dir,{recursive:true,force:true});}
 });
 async function makeHandle(name,bytes){
   const path=join(dir,name);
   await writeFile(path,bytes,{mode:0o600});
   const file=await open(path,'r');handles.push(file);return file;
 }
 const original=await makeHandle('fixture-original-private-path','abcdefgh');
 const short=await makeHandle('fixture-other-private-path','abcd');
 const good=ref('fixture-matching');
 const unfinished=ref('fixture <script>not-code</script>');
 const unchecked=ref('fixture-not-checked');
 for(const source of [good,unfinished,unchecked])await journal.recordCompleted(source,original);
 await journal.recordCompleted(ref('unrelated-tenant',{workspace:'other'}),original);
 const before=journal.pendingReferences(scope);
 const result=await buildPrivateRetrySheet({journal,scope,probes:[
   {ref:good,observation:'present',handle:original},
   {ref:unfinished,observation:'present',handle:short},
 ]});
 assert.equal(result.kind,'local-private-retry-sheet');
 assert.equal(result.countOnPage,3);
 assert.equal(result.cursor,before.at(-1).sequence);
 assert.deepEqual(result.scope,scope);
 assert.ok(result.html.indexOf('Needs attention (1)')<result.html.indexOf('Matches local reference (1)'));
 assert.match(result.html,/Shorter than expected: fixture &lt;script&gt;not-code&lt;\/script&gt;/);
 assert.match(result.html,/Expected <strong>8 B<\/strong> · Observed <strong>4 B<\/strong>/);
 assert.match(result.html,/Recover or reselect the complete source/);
 assert.match(result.html,/Fixture &lt;event&gt;/);
 assert.match(result.html,/Local checks only/);
 assert.match(result.html,/This page only/);
 assert.doesNotMatch(result.html,/<script|<link|<img|https?:|unrelated-tenant|fixture-original-private-path|fixture-other-private-path|[a-f0-9]{64}/);
 assert.deepEqual(journal.pendingReferences(scope),before);
 const empty=await buildPrivateRetrySheet({journal,scope,page:{after:result.cursor}});
 assert.equal(empty.cursor,null);
 assert.equal(empty.countOnPage,0);
 assert.match(empty.html,/No entries on this page/);
 assert.match(empty.html,/does not establish that capture or delivery is complete/);
 await assert.rejects(buildPrivateRetrySheet({journal,scope,probes:[
  {ref:ref('unrelated-tenant',{workspace:'other'}),observation:'missing'},
 ]}),{code:'CAPTURE_RETRY_PROBE_OUTSIDE_PAGE'});
});

test('private retry sheet keeps a paused selection separate from saved references through explicit local resume',{
 skip:process.platform!=='linux' && 'local capture sheet verification on Linux only',timeout:15000,
},async t=>{
 const dir=await mkdtemp(join(tmpdir(),'fixture-private-retry-locked-'));
 let journal=openLocalCaptureJournal(dir);const handles=[];
 t.after(async()=>{
   try {for(const handle of handles)await handle.close();journal?.close();}
   finally {await rm(dir,{recursive:true,force:true});}
 });
 async function fixtureFile(name,bytes){
   const path=join(dir,name);
   await writeFile(path,bytes,{mode:0o600});
   const handle=await open(path,'r');handles.push(handle);return handle;
 }
 const saved=ref('saved-fixture'),untouched=ref('not-yet-in-journal',{device:'second-test-card'});
 const one=await fixtureFile('retained-private-sample','saved synthetic original');
 const two=await fixtureFile('not-attempted-private-sample','second synthetic original');
 const budget={plannedBytes:1024,reserveBytes:1024};
 const selection=[{ref:saved,handle:one},{ref:untouched,handle:two}];
 await journal.recordCompleted(saved,one);
 const [before]=journal.pendingReferences(scope);

 const blocker=new DatabaseSync(join(dir,'capture-journal-v1.sqlite3'));
 let held=false,paused;
 try {
   blocker.exec('BEGIN EXCLUSIVE');held=true;
   paused=await recoverSelectedCaptures({journal,scope,budget,selection});
 } finally {
   if(held)blocker.exec('ROLLBACK');
   blocker.close();
 }
 assert.equal(paused.stopReason,'journal-preflight-locked');
 journal.close();journal=null;journal=openLocalCaptureJournal(dir);
 const reopened=await buildPrivateRetrySheet({journal,scope,recoveryOutcome:paused,
   probes:[{ref:saved,observation:'present',handle:one}]});
 assert.equal(reopened.countOnPage,1);
 assert.equal(reopened.cursor,before.sequence);
 assert.match(reopened.html,/Last selection paused/);
 assert.match(reopened.html,/2 selected files were not checked or recorded in that attempt/);
 assert.match(reopened.html,/retry the same selection/);
 assert.ok(reopened.html.indexOf('Last selection paused')<reopened.html.indexOf('This page only'));
 assert.match(reopened.html,/Matches local reference \(1\)/);
 assert.doesNotMatch(reopened.html,/not-yet-in-journal|retained-private-sample|not-attempted-private-sample|SQLITE|database is locked|[a-f0-9]{64}/i);
 assert.deepEqual(journal.pendingReferences(scope),[before]);
 await assert.rejects(buildPrivateRetrySheet({journal,scope,recoveryOutcome:{...paused,scope:{...scope,event:'different-event'}}}),
   {code:'LOCAL_RETRY_SHEET_RECOVERY_SCOPE'});
 const mixed={...paused,entries:[paused.entries[0],{...paused.entries[1],ref:{...untouched,event:'different-event'}}]};
 await assert.rejects(buildPrivateRetrySheet({journal,scope,recoveryOutcome:mixed}),{code:'LOCAL_RETRY_SHEET_RECOVERY_SCOPE'});

 const resumed=await recoverSelectedCaptures({journal,scope,budget,selection});
 assert.deepEqual(resumed.entries.map(x=>x.status),['already-recorded','recorded-local']);
 const current=await buildPrivateRetrySheet({journal,scope,recoveryOutcome:resumed,
   probes:selection.map(({ref,handle})=>({ref,handle,observation:'present'}))});
 assert.equal(current.countOnPage,2);
 assert.match(current.html,/Matches local reference \(2\)/);
 assert.match(current.html,/A match is not an upload/);
 assert.doesNotMatch(current.html,/Last selection paused|not checked or recorded in that attempt/);
});

test('LP-16 private sheet explains three capacity pauses without touching the selection or duplicating a receipt', {skip:process.platform!=='linux'},async t=>{
 const dir=await mkdtemp(join(tmpdir(),'fixture-sheet-capacity-'));
 const storage=join(dir,'journal'),moved=join(dir,'moved');
 await mkdir(storage,{mode:0o700});
 const journal=openLocalCaptureJournal(storage),src=join(dir,'private-original');
 await writeFile(src,'fixture-original',{mode:0o600}); const original=await open(src,'r');
 t.after(async()=>{try{await original.close();journal.close();}finally{await rm(dir,{recursive:true,force:true});}});
 const a=ref('old'),b=ref('not-yet-recorded');
 await journal.recordCompleted(a,original);
 const before=journal.pendingReferences(scope);let accesses=0;
 const handle={stat:(...args)=>{accesses++;return original.stat(...args);},read:(...args)=>{accesses++;return original.read(...args);}};
 const selection=[{ref:a,handle},{ref:b,handle}],budget={plannedBytes:1024,reserveBytes:1024};
 const beyond={plannedBytes:1,reserveBytes:Number(journal.localDiskPreflight(scope).volume.volumeBytes)};
 async function check(request,reason,expected){
  const outcome=await recoverSelectedCaptures({journal,scope,selection,budget:request});
  assert.equal(outcome.stopReason,reason);
  const sheet=await buildPrivateRetrySheet({journal,scope,recoveryOutcome:outcome});
  assert.match(sheet.html,expected);
  assert.match(sheet.html,/2 selected files were not checked or recorded/);
  assert.doesNotMatch(sheet.html,/not-yet-recorded|private-original/);
  assert.equal(accesses,0);
  assert.deepEqual(journal.pendingReferences(scope),before);
  assert.equal(sheet.cursor,before[0].sequence);
  return outcome;
 }
 await check(undefined,'budget-not-set',/No space budget was supplied/);
 const paused=await check(beyond,'insufficient-local-space',/did not have enough available space/);
 await assert.rejects(buildPrivateRetrySheet({journal,scope,recoveryOutcome:{...paused,counts:{...paused.counts,unconfirmed:1}}}),{code:'LOCAL_RETRY_SHEET_RECOVERY_STATE'});
 await rename(storage,moved);
 try {await check(budget,'capacity-unknown',/could not be measured/);} finally {await rename(moved,storage);}
 const retry=await recoverSelectedCaptures({journal,scope,selection,budget});
 assert.deepEqual(retry.entries.map(x=>x.status),['already-recorded','recorded-local']);
 assert.equal(retry.entries[0].sequence,before[0].sequence);
 const sheet=await buildPrivateRetrySheet({journal,scope,recoveryOutcome:retry});
 assert.equal(sheet.countOnPage,2);assert.doesNotMatch(sheet.html,/Last selection paused/);
});

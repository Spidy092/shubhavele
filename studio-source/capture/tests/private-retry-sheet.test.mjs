import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,open,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openLocalCaptureJournal} from '../local-capture-journal.mjs';
import {buildPrivateRetrySheet} from '../private-retry-sheet.mjs';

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

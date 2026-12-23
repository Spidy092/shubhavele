import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {mkdir,mkdtemp,open,readdir,readFile,rename,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {recordSyntheticFolderDrop} from '../fixtures/completed-folder-drop.mjs';
import {openLocalCaptureJournal} from '../local-capture-journal.mjs';
import {reconcileCaptureReceipts} from '../receipt-reconciliation.mjs';

const scope={workspace:'example-workspace',project:'example-project',event:'example-event'};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const refKey=({device,function:fn,source})=>JSON.stringify([device,fn,source]);

async function syncFile(path,bytes){
 const handle=await open(path,'wx',0o600);
 try{await handle.writeFile(bytes);await handle.sync();}finally{await handle.close();}
}
async function readIfPresent(file){
 try{return await readFile(file);}catch(error){if(error.code==='ENOENT')return null;throw error;}
}
const afterWriteBeforeReceipt=`
 import {createHash} from 'node:crypto';
 import {open,readFile} from 'node:fs/promises';
 const [,input,target,expected,size]=process.argv;
 const bytes=await readFile(input);
 if(bytes.length!==Number(size)||createHash('sha256').update(bytes).digest('hex')!==expected)
  throw Error('Synthetic completed source changed');
 const dest=await open(target,'wx',0o600);
 try{await dest.writeFile(bytes);await dest.sync();}finally{await dest.close();}
 process.send('local copy persisted before receipt');
 setInterval(()=>{},1000); // The parent will stop this fixture process before receipt generation.
`;

test('LP-23 local rehearsal: reconcile an unacknowledged copy and later explicit out-of-order arrivals after restart', {
 skip:process.platform!=='linux'&&'Linux fixture coverage only',timeout:15000
},async t=>{
 const root=await mkdtemp(join(tmpdir(),'capture-out-of-order-'));
 let journal,child;
 t.after(async()=>{if(child?.exitCode===null&&child?.signalCode===null)child.kill('SIGKILL');journal?.close();await rm(root,{recursive:true,force:true});});
 const local=join(root,'journal'),finished=join(root,'accepted');
 const a=join(root,'synthetic-device-a'),b=join(root,'synthetic-device-b');
 await Promise.all([local,finished,a,b].map(path=>mkdir(path,{mode:0o700})));
 journal=openLocalCaptureJournal(local);
 const make=(dropDir,device,source,token,text,objectId)=>{
  const fn='example-function';
  return {dropDir,producer:{device,function:fn},drop:{source,token},ref:{...scope,device,function:fn,source},
   raw:Buffer.from(text),ready:join(dropDir,token+'.ready'),stage:join(dropDir,token+'.part'),
   destination:join(finished,objectId),objectId,objectVersion:'fixture-version-1'};
 };
 const first=make(a,'sender-a','frame-030','capture-030','fixture A, later camera sequence','object-a-030');
 const late=make(a,'sender-a','frame-010','capture-010','fixture A, delayed completed write','object-a-010');
 const second=make(b,'sender-b','frame-030','capture-030','fixture B, independent sender and same name','object-b-030');
 const candidates=new Map([first,late,second].map(x=>[refKey(x.ref),x]));
 const record=x=>recordSyntheticFolderDrop({dropDir:x.dropDir,scope,producer:x.producer,drop:x.drop,journal});
 const complete=async x=>{await syncFile(x.stage,x.raw);await rename(x.stage,x.ready);return record(x);};

 const saved=await complete(first);assert.equal(saved.state,'pending');
 await syncFile(late.stage,late.raw);
 assert.deepEqual(await record(late),{state:'not-ready'});
 const [row]=journal.pendingReferences(scope);
 child=spawn(process.execPath,['--input-type=module','--eval',afterWriteBeforeReceipt,
  first.ready,first.destination,row.sha,String(row.byteSize)],{stdio:['ignore','ignore','ignore','ipc']});
 const exited=once(child,'exit');
 const checkpoint=await Promise.race([once(child,'message').then(([message])=>message),
  exited.then(()=>{throw Error('Fixture child stopped before writing its synthetic copy');})]);
 assert.equal(checkpoint,'local copy persisted before receipt');
 child.kill('SIGKILL');
 assert.deepEqual(await exited,[null,'SIGKILL']);
 assert.deepEqual(await readFile(first.destination),first.raw);
 journal.close();journal=openLocalCaptureJournal(local);
 assert.deepEqual(journal.pendingReferences(scope),[row]);
 const before=reconcileCaptureReceipts({scope,manifest:null,receipts:[row],inventory:[{
  ...scope,kind:'immutable-original',objectId:first.objectId,objectVersion:first.objectVersion,
  sha:sha(await readFile(first.destination)),byteSize:first.raw.length
 }]});
 assert.deepEqual(before.counts,{verified:0,rejected:0,excluded:0,unresolved:1});
 assert.equal(before.expectedSourceCount,null);assert.equal(before.unmatchedObjects.length,1);

 // Other completion observations can arrive after a restart, with source IDs
 // both lower than the first ID and equal on an explicitly independent device.
 await rename(late.stage,late.ready);
 await record(late);await complete(second);
 assert.deepEqual(await record(first),{...saved,inserted:false});
 const rows=[];
 for(let after=0;;){
  const [next]=journal.pendingReferences(scope,{after,limit:1});
  if(!next)break;
  rows.push(next);after=next.sequence;
 }
 assert.deepEqual(rows.map(refKey),[first,late,second].map(x=>refKey(x.ref)));
 assert.equal(new Set(rows.map(r=>r.sequence)).size,3);

 async function syntheticResync(){
  const receipts=[],inventory=[],created=[];
  for(const current of rows){
   const fixture=candidates.get(refKey(current));
   const input=await open(fixture.ready,'r');
   try{assert.deepEqual(await journal.checkForRetry(fixture.ref,input),
    {sequence:current.sequence,sha:current.sha,byteSize:current.byteSize});}finally{await input.close();}
   if(!await readIfPresent(fixture.destination)){
    const bytes=await readFile(fixture.ready);
    assert.equal(sha(bytes),current.sha);assert.equal(bytes.length,current.byteSize);
    await syncFile(fixture.destination,bytes);created.push(fixture.objectId);
   }
   // Read back even after a successful copy; never fabricate destination facts
   // from a source fingerprint or from a write acknowledgment.
   const stored=await readFile(fixture.destination),{objectId,objectVersion}=fixture;
   inventory.push({...scope,kind:'immutable-original',objectId,objectVersion,sha:sha(stored),byteSize:stored.length});
   receipts.push({...fixture.ref,status:'verified',objectId,objectVersion,sha:current.sha,byteSize:current.byteSize});
  }
  const report=reconcileCaptureReceipts({scope,manifest:[first,late,second].map(x=>x.ref),receipts,inventory});
  return {created,report,receipts,inventory};
 }
 const recovered=await syntheticResync();
 assert.deepEqual(recovered.created,[late.objectId,second.objectId]);
 assert.deepEqual(recovered.report.counts,{verified:3,rejected:0,excluded:0,unresolved:0});
 assert.equal(recovered.report.verifiedOriginals.length,3);
 assert.deepEqual(recovered.report.unmatchedObjects,[]);
 // A review thumbnail is never a substitute for one indexed original.
 const partition=[{...recovered.inventory[0],kind:'derivative'},...recovered.inventory.slice(1)];
 const proofOnly=reconcileCaptureReceipts({scope,manifest:[first,late,second].map(x=>x.ref),receipts:recovered.receipts,inventory:partition});
 assert.equal(proofOnly.counts.verified,2);
 assert.equal(proofOnly.counts.unresolved,1);
 const replay=await syntheticResync();
 assert.deepEqual(replay.created,[]);
 assert.deepEqual(replay.report,recovered.report);
 assert.deepEqual((await readdir(finished)).sort(),[first,late,second].map(x=>x.objectId).sort());
 assert.deepEqual(journal.pendingReferences(scope),rows); // Local readiness is not a transfer receipt.
});

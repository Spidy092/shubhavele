import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,rm,readdir,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {openSourceExceptionLedger} from '../source-exception-ledger.mjs';
import {openLocalCaptureGateway} from '../local-capture-gateway.mjs';
test('rebuilds missing status checks without a queue event from actual local gateway commits and independently re-read original bytes; altered file stays unresolved',async T=>{
 const home=await mkdtemp(join(tmpdir(),'sv-reconcile-actual-bytes-')),root=join(home,'objects'),capture=join(home,'capture'),
   scope={workspace:'owner',project:'project',event:'event'},op={},snap={},sha=x=>createHash('sha256').update(x).digest('hex');
 const real=await openLocalCaptureGateway({root,file:capture,authorize:a=>a===op,allowance:s=>({...s,version:'fixture-1',bytes:100,open:true})});
 const ledger=openSourceExceptionLedger({file:join(home,'exceptions'),maxRows:5,authorize:a=>a===op,
   readRecheckPolicy:s=>({...s,allowRecheck:true}),readStage:(_s,n)=>snap[n]});
 const cap=new DatabaseSync(capture,{readOnly:true});
 T.after(async()=>{ledger.close();cap.close();real.close();await rm(home,{force:true,recursive:true});});
 const manifest=[];
 for(const [device,txt] of [['camera-A','first bytes'],['camera-B','other content']]){
   const b=Buffer.from(txt);const source={device,function:'ring',source:'same-number'};manifest.push(source);
   const ret=await real.transfer(op,scope,{...source,bytes:b.length,hash:sha(b)},()=>[b]);assert.equal(ret.status,'committed');
 }
 const set=(n,v,rows)=>{snap[n]={...scope,stage:n,revision:v,complete:true,rows:rows.map(x=>({...scope,...x}))};};
 set('manifest',1,manifest);set('processing',1,[]);set('index',1,[]);set('release',1,[]);
 const records=cap.prepare("SELECT device,function,source,hash,bytes,object,version FROM intake WHERE workspace=? AND project=? AND event=? AND state='committed'").all(scope.workspace,scope.project,scope.event);
 set('gateway',1,records.map(v=>({device:v.device,function:v.function,source:v.source,status:'verified',sha:v.hash,byteSize:v.bytes,objectId:v.object,objectVersion:v.version})));
 async function inventory(v){const rows=[];
  for(const d of await readdir(root)){const receipt=JSON.parse(await readFile(join(root,d,'receipt.json')));const content=await readFile(join(root,d,'original'));
   assert.equal(receipt.workspace,scope.workspace);assert.equal(receipt.project,scope.project);assert.equal(receipt.event,scope.event);
   rows.push({kind:'immutable-original',objectId:d,objectVersion:receipt.version,sha:sha(content),byteSize:content.length});}
  set('originals',v,rows);
 }
 await inventory(1);for(const n of Object.keys(snap))assert.equal(ledger.refresh(op,scope,n),'observed');
 assert.equal(ledger.report(op,scope).counts.verified,2);const before=ledger.rebuildRechecks(op,scope);assert.equal(before.length,2);
 const broken=records[0].object;await writeFile(join(root,broken,'original'),Buffer.from('intentionally corrupted fixture'));
 await inventory(2);assert.equal(ledger.refresh(op,scope,'originals'),'observed');
 const after=ledger.report(op,scope);assert.deepEqual(after.counts,{verified:1,rejected:0,excluded:0,unresolved:1});
 assert.equal(after.sources.filter(x=>x.status==='unresolved')[0].reason,'immutable-object-not-confirmed');
 assert.deepEqual(ledger.rebuildRechecks(op,scope),before.filter(x=>x.objectId!==broken));assert.equal(after.guestReleaseAuthorized,false);
});

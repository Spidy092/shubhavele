import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,readdir} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openLocalCaptureGateway} from '../local-capture-gateway.mjs';
import {openSourceExceptionLedger} from '../source-exception-ledger.mjs';
import {openLocalEventOperations} from '../local-event-operations.mjs';
test('real fixture gateway -> DEV20 durable source facts -> LIVE13 operator age/readiness, without a queue or public release',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'sv-integrated-event-ops-')),root=join(dir,'originals'),capture=join(dir,'capacity.db');
 const scope={workspace:'studio',project:'project',event:'event'},manager={},actor=Object.freeze({}),frames={},stamps={};
 const source={device:'camera1',function:'ceremony',source:'capture01'},b=Buffer.from('local synthetic source fixture'),hash=x=>createHash('sha256').update(x).digest('hex');
 let n=1000,operatorAllowed=true;const assignment={device:source.device,function:source.function,assignmentEpoch:1};
 const gateway=await openLocalCaptureGateway({file:capture,root,authorize:a=>a===actor,allowance:s=>({...s,open:true,version:'fixture',bytes:1000})});
 const ledger=openSourceExceptionLedger({file:join(dir,'ledger.db'),maxRows:5,authorize:a=>a===manager&&operatorAllowed,readRecheckPolicy:s=>({...s,allowRecheck:true}),
  readStage:(_s,k)=>frames[k]});
 const cap=new DatabaseSync(capture,{readOnly:true});const policy=s=>({...s,rosterWithinMs:100,heartbeatWithinMs:50,evidenceWithinMs:100});
 let approvedDeliveries=[];
 const ops=openLocalEventOperations({file:join(dir,'operations.db'),maxDevices:3,maxSources:5,authorize:a=>a===manager&&operatorAllowed,now:()=>n,
   readPolicy:policy,readRoster:s=>({...s,complete:true,revision:1,observedAt:1000,devices:[{...s,...assignment}]}),
   readHeartbeat:s=>({...s,...assignment,sequence:1,observedAt:1000}),readReceipts:s=>({...s,report:ledger.report(manager,s),stamps}),
   readDelivery:s=>({...s,complete:true,observedAt:n,rows:approvedDeliveries})});
 t.after(async()=>{ops.close();cap.close();ledger.close();gateway.close();await rm(dir,{recursive:true,force:true});});
 function set(stage,rev,rows){frames[stage]={...scope,stage,revision:rev,complete:true,rows:rows.map(x=>({...scope,...x}))};
  assert.equal(ledger.refresh(manager,scope,stage),'observed');stamps[stage]={...scope,stage,revision:rev,observedAt:n};}
 assert.equal((await gateway.transfer(actor,scope,{...source,bytes:b.length,hash:hash(b)},()=>[b])).status,'committed');
 const original=cap.prepare("SELECT hash,bytes,object,version FROM intake WHERE workspace=? AND project=? AND event=?").get(scope.workspace,scope.project,scope.event);
 const id={objectId:original.object,objectVersion:original.version};const [folder]=await readdir(root);assert.equal(id.objectId,folder);
 const got=await readFile(join(root,folder,'original'));const receipt={...id,sha:original.hash,byteSize:original.bytes};
 assert.equal(hash(got),receipt.sha);
 set('manifest',1,[source]);set('gateway',1,[{...source,...receipt,status:'verified'}]);
 set('originals',1,[{...id,sha:hash(got),byteSize:got.length,kind:'immutable-original'}]);set('processing',1,[]);set('index',1,[]);set('release',1,[]);
 ops.refreshDevice(manager,scope,source.device);
 let x=ops.report(manager,scope);assert.equal(x.expectedSourceCount,1);assert.equal(x.counts.processingPending,1);assert.equal(x.state,'named-review-required');
 n+=10;set('processing',2,[{...id,state:'complete'}]);set('index',2,[{...id,state:'accepted'}]);set('release',2,[{...id,state:'pending'}]);
 x=ops.report(manager,scope);assert.equal(x.counts.indexed,0);assert.equal(x.counts.released,0);assert.ok(x.exceptions.includes('index-incomplete'));
 n+=10;set('index',3,[{...id,state:'visible'}]);set('release',3,[{...id,state:'released'}]);
 approvedDeliveries=[{...scope,...source,...receipt,capturedAt:800,approvedDeliveryAt:1015}];
 x=ops.report(manager,scope);assert.equal(x.counts.indexed,1);assert.equal(x.counts.released,1);assert.equal(x.latency.maxMs,215);
 assert.equal(x.state,'evidence-ready-for-named-review');assert.equal(x.guestReleaseAuthorized,false);assert.equal(x.handoverAccepted,false);
 delete frames.originals;assert.equal(ledger.refresh(manager,scope,'originals'),'unavailable');
 x=ops.report(manager,scope);assert.equal(x.counts.verified,null);assert.equal(x.counts.released,null);assert.equal(x.state,'named-review-required');assert.equal(x.latency,null);
 operatorAllowed=false;assert.equal(ops.report(manager,scope),null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm,mkdir,writeFile,open,readdir,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createStudioAllowancePreflight} from '../../../tools/rehearsal/studio-allowance-preflight.mjs';
import {openFixtureEventPlanLimits,fixtureEventAllocationTarget} from '../fixture-event-plan-limits.mjs';
import {openLocalCaptureJournal} from '../local-capture-journal.mjs';
import {openResumableLocalSpool} from '../resumable-local-spool.mjs';
import {openDevicePairing,openPairedLocalIngest} from '../local-device-pairing.mjs';
const scope={workspace:'fixture-studio-a',project:'fixture-project-a',event:'fixture-event-a'};
const sibling={...scope,event:'fixture-event-b'};
const owner={kind:'synthetic-authoritative-studio-allowance-session',studio:scope.workspace,principal:'fixture-manager',permission:'allowance:manage',active:true,validUntil:3000};
const unit={photos:'fixture-original-count',bytes:'fixture-original-bytes'};
const policy={kind:'synthetic-reviewed-studio-policy',version:'fixture-capture-plan-v1',enabled:true,cadence:'per-event',units:[unit.photos,unit.bytes],
 expiry:'deny-new-and-consume-at-term-end',renewal:'separate-explicit-grant',release:'reserved-only-including-expired',retry:'one-live-debit-per-logical-operation',reversal:'deny'};
const staff={},camera1={},camera2={};
const ref=(s,device,source)=>({...s,device,function:'fixture-ceremony',source});
const one=ref(scope,'fixture-cam-a','fixture-source-a'),two=ref(scope,'fixture-cam-b','fixture-source-a'),three=ref(scope,'fixture-cam-a','fixture-source-c');
const A=Buffer.from('12345'),B=Buffer.from('678901'),C=Buffer.from('0123456789');
const h=b=>createHash('sha256').update(b).digest('hex');
async function rig(t){
 const dir=await mkdtemp(join(tmpdir(),'shv-event-plan-')),file=join(dir,'book'),queue=join(dir,'intake'),dest=join(dir,'private'),handles=[];
 const db=new DatabaseSync(file);handles.push(db);const book=createStudioAllowancePreflight(db);assert.equal(book.configure(policy).status,'recorded');
 let time=1000,choice=null,quoteSeq=0;
 function allocate(s,photos,bytes,{consume=true,expires=2000}={}){
   const n=++quoteSeq,quote={kind:'synthetic-reviewed-studio-quote',quote:'fixture-q-'+n,policy:policy.version,studio:s.workspace,payer:'fixture-payer',
     amountPaisa:100+n,currency:'INR',startsAt:time,endsAt:expires,validUntil:time+10,
     allowances:[{unit:unit.photos,quantity:photos},{unit:unit.bytes,quantity:bytes}]};
   const proof={kind:'synthetic-confirmed-platform-payment',receipt:'fixture-proof-'+n,quote:quote.quote,payer:quote.payer,amountPaisa:quote.amountPaisa,currency:'INR',verifiedAt:time,verified:true};
   assert.equal(book.grant(quote,proof,time).status,'recorded');
   const alloc={kind:'synthetic-approved-event-allocation',...s,quote:quote.quote,photoUnit:unit.photos,byteUnit:unit.bytes,
     photoReservation:'fixture-photos-'+n,byteReservation:'fixture-bytes-'+n,maxSourceBytes:bytes,chunkBytes:2,approved:true};
   for(const [kind,count,reservation] of [[unit.photos,photos,alloc.photoReservation],[unit.bytes,bytes,alloc.byteReservation]]){
    const command={verb:'reserve',request:'fixture-reserve-'+reservation,quote:quote.quote,reservation,unit:kind,target:fixtureEventAllocationTarget(s),quantity:count,expectedRevision:0};
    assert.equal(book.change(owner,command,time).status,'recorded');
    if(consume){const use={...command,verb:'consume',request:'fixture-consume-'+reservation,expectedRevision:1};
     const approval={kind:'synthetic-approved-target-operation',request:use.request,quote:use.quote,studio:s.workspace,reservation,unit:kind,target:use.target,quantity:count,approved:true,validUntil:time+1};
     assert.equal(book.change(owner,use,time,approval).status,'recorded');}
   }
   return alloc;
 }
 const limits=openFixtureEventPlanLimits({allowanceDb:file,readAllocation:()=>choice,now:()=>time});handles.push(limits);
 const jdir=join(dir,'journal');await mkdir(jdir,{mode:0o700});const journal=openLocalCaptureJournal(jdir);handles.push(journal);
 const shooters=new Map([[camera1,{...one,operator:'fixture-shooter-a'}],[camera2,{...two,operator:'fixture-shooter-b'}]]);
 const pairing=openDevicePairing({file:join(dir,'pairs'),authorizeManager:a=>a===staff,identifyShooter:a=>shooters.get(a),readEventState:s=>({...s,open:true,generation:1}),now:()=>time});handles.push(pairing);
 const p1=pairing.pair(staff,shooters.get(camera1),2500),p2=pairing.pair(staff,shooters.get(camera2),2500);
 const g=await openPairedLocalIngest({pairing,file:queue,root:dest,allowance:limits.gatewayPolicy});handles.push(g);
 const spoolOpen=()=>{const v=openResumableLocalSpool({file:join(dir,'spool'),journal,authorize:(a,r)=>shooters.get(a)?.device===r.device&&r.workspace===scope.workspace&&r.event===scope.event,
    readPolicy:limits.spoolPolicy,submitCapture:g.transfer});handles.push(v);return v;};
 const q=spoolOpen();
 const paths=new Map();
 for(const [r,bytes,name] of [[one,A,'a'],[two,B,'b'],[three,C,'c']]){
  const p=join(dir,name);await writeFile(p,bytes,{mode:0o600});paths.set(r,p);
  const f=await open(p,'r');try{await journal.recordCompleted(r,f);}finally{await f.close();}
 }
 async function stage(a,r,spool=q){const f=await open(paths.get(r),'r');try{return await spool.append(a,r,f,{maxChunks:64});}finally{await f.close();}}
 t.after(async()=>{for(const x of handles.reverse())try{x.close();}catch{}await rm(dir,{force:true,recursive:true});});
 return {db,book,q,spoolOpen,limits,g,p1,p2,dest,allocate,select:v=>choice=v,clock:v=>time=v,stage,paths};
}
test('real spool and paired gateway enforce configured photo and byte unit caps independently; explicit replacement allocation resumes retained bytes',async t=>{
 const r=await rig(t);r.select(r.allocate(scope,1,20));
 assert.deepEqual(r.limits.spoolPolicy(scope),{...scope,open:true,maxReservedBytes:20,maxReservedPhotos:1,maxSourceBytes:20,chunkBytes:2});
 assert.equal((await r.stage(camera1,one)).status,'ready');assert.equal((await r.q.feed(camera1,r.p1,one)).status,'sink-confirmed');
 assert.equal((await r.stage(camera2,two)).status,'staging-capacity-held');
 let reads=0;assert.equal((await r.g.transfer(camera2,r.p2,scope,{...two,hash:h(B),bytes:B.length},()=>{reads++;return [B]})).status,'capacity-paused');assert.equal(reads,0);
 r.select(r.allocate(scope,3,10)); // enough slots, unfit bytes
 assert.equal((await r.stage(camera2,two)).status,'staging-capacity-held');
 assert.equal((await r.g.transfer(camera2,r.p2,scope,{...two,hash:h(B),bytes:B.length},()=>{reads++;return [B]})).status,'capacity-paused');
 r.select(r.allocate(scope,3,20));
 r.q.close();const next=r.spoolOpen();assert.equal((await next.feed(camera1,r.p1,one)).status,'sink-confirmed');
 assert.equal((await r.stage(camera2,two,next)).status,'ready');assert.equal((await next.feed(camera2,r.p2,two)).status,'sink-confirmed');
 assert.equal((await r.stage(camera1,three,next)).status,'staging-capacity-held');assert.equal(reads,0);
 const count=(await readdir(r.dest)).length;assert.equal(count,2);
 const saved=await Promise.all((await readdir(r.dest)).map(p=>readFile(join(r.dest,p,'original'),'utf8')));assert.deepEqual(saved.sort(),[A.toString(),B.toString()].sort());
 // Lower replacement allocation preserves every already committed byte; no deletion, refund or unit reversal.
 r.select(r.allocate(scope,1,4));
 assert.equal((await next.feed(camera2,r.p2,two)).status,'sink-confirmed');
 assert.equal((await r.stage(camera1,three,next)).status,'staging-capacity-held');
 assert.equal((await readdir(r.dest)).length,2);
 for(const [x,y] of [[one,A],[two,B],[three,C]])assert.deepEqual(await readFile(r.paths.get(x)),y);
});
test('draft-only, unconsumed units, wrong workspace/project/event target, wrong unit/reservation mapping and expired actual quote all leave event closed',async t=>{
 const r=await rig(t);assert.equal(r.limits.gatewayPolicy(scope),null);
 const reserved=r.allocate(scope,2,20,{consume:false});r.select(reserved);assert.equal(r.limits.spoolPolicy(scope),null);
 const live=r.allocate(scope,2,20);r.select({...live,approved:false});assert.equal(r.limits.gatewayPolicy(scope),null);
 for(const x of [sibling,{...scope,project:'fixture-other'},{...scope,workspace:'fixture-other'}]){
  r.select({...live,...x});assert.equal(r.limits.gatewayPolicy(x),null);
 }
 r.select({...live,photoReservation:live.byteReservation});assert.equal(r.limits.gatewayPolicy(scope),null);
 r.select({...live,photoUnit:live.byteUnit});assert.equal(r.limits.gatewayPolicy(scope),null);
 r.select(live);assert.equal(r.limits.gatewayPolicy(scope).photos,2);assert.equal((await r.stage(camera1,one)).status,'ready');
 r.clock(2000);assert.equal(r.limits.gatewayPolicy(scope),null);
 assert.equal((await r.q.feed(camera1,r.p1,one)).status,'staging-capacity-held');assert.equal((await readdir(r.dest)).length,0);
 // A new approved fixture term/allocation is supplied separately, not inferred from the editor draft or calendar.
 r.select(r.allocate(scope,2,20,{expires:2400}));assert.equal((await r.q.feed(camera1,r.p1,one)).status,'sink-confirmed');
});
test('two concurrent cameras cannot reserve final configured original slot even with abundant bytes',async t=>{
 const r=await rig(t);r.select(r.allocate(scope,1,100));let streams=0;
 const send=(a,p,ref,body)=>r.g.transfer(a,p,scope,{...ref,hash:h(body),bytes:body.length},()=>{streams++;return [body];});
 const got=await Promise.all([send(camera1,r.p1,one,A),send(camera2,r.p2,two,B)]);
 assert.deepEqual(got.map(x=>x.status).sort(),['capacity-paused','committed']);assert.equal(streams,1);assert.equal((await readdir(r.dest)).length,1);
});

test('lower approved photo cap pauses previously reserved send until separately fenced slot is released; uncertainty still consumes capacity',async t=>{
 const r=await rig(t);r.select(r.allocate(scope,2,100));
 const {CaptureCapacity}=await import('../local-capacity.mjs'),evidence=new Map();
 // Use a private isolated queue, not the capture gateway's database.
 const dir=await mkdtemp(join(tmpdir(),'fixture-photo-reservation-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const q=new CaptureCapacity({file:join(dir,'db'),authorize:()=>true,allowance:r.limits.gatewayPolicy,verifyOutcome:(_s,k)=>evidence.get(k)});t.after(()=>q.close());
 const item=(ref,bytes)=>({...ref,hash:h(bytes),bytes:bytes.length});
 const first=q.reserve(staff,scope,item(one,A)),second=q.reserve(staff,scope,item(two,B));assert.equal(first.status,'reserved');assert.equal(second.status,'reserved');
 r.select(r.allocate(scope,1,100));assert.equal(q.start(staff,scope,first.reservation).status,'capacity-paused');
 assert.equal(q.reconcile(staff,scope,second.reservation).status,'unconfirmed');
 evidence.set(second.reservation,{...scope,...item(two,B),reservation:second.reservation,state:'absent',writerFenced:true});
 assert.equal(q.reconcile(staff,scope,second.reservation).status,'released');
 assert.equal(q.start(staff,scope,first.reservation).status,'send-once');
 q.markUncertain(staff,scope,first.reservation);assert.equal(q.reserve(staff,scope,item(three,C)).status,'capacity-paused');
 evidence.set(first.reservation,{...scope,...item(one,A),reservation:first.reservation,state:'stored',object:'fixture-immutable-object',version:'fixture-v1'});
 assert.equal(q.reconcile(staff,scope,first.reservation).status,'committed');assert.equal(q.reserve(staff,scope,item(three,C)).status,'capacity-paused');
});

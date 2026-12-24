import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,open,mkdir,rm,readdir,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {openLocalCaptureJournal} from '../local-capture-journal.mjs';
import {recordSyntheticFolderDrop} from '../fixtures/completed-folder-drop.mjs';
import {openDevicePairing,openPairedLocalIngest} from '../local-device-pairing.mjs';
import {openLocalCaptureGateway} from '../local-capture-gateway.mjs';
import {openResumableLocalSpool} from '../resumable-local-spool.mjs';
const scope={workspace:'studio',project:'project',event:'event'},actor={},issuer={};
const reference={...scope,device:'camera1',function:'ring',source:'producer-frame1'},data=Buffer.from('0123456789abcde');
function grantCopy(ref){return {...ref,operator:'fixture-staff'};}
async function rig(t,{separateAccounts=false}={}){
 const dir=await mkdtemp(join(tmpdir(),'sv-resume-spool-')),jdir=join(dir,'journal'),dropDir=join(dir,'drop'),dbFile=join(dir,'spool.db'),dest=join(dir,'objects'),queue=join(dir,'intake.db'),all=[];
 await mkdir(jdir,{mode:0o700});await mkdir(dropDir,{mode:0o700});
 let openAccess=true,cap=100,submit=null;
 const journal=openLocalCaptureJournal(jdir);all.push(journal);
 const bindings=new Map([[actor,grantCopy(reference)]]);
 const paired=openDevicePairing({file:join(dir,'pair.db'),authorizeManager:a=>a===issuer,identifyShooter:a=>bindings.get(a),
   readEventState:s=>({...s,open:true,generation:1}),now:()=>100});all.push(paired);
 const pairId=paired.pair(issuer,grantCopy(reference),200);
 const allowance=s=>({...s,open:true,version:'fixture',bytes:100});
 const local=await openPairedLocalIngest({pairing:paired,file:queue,root:dest,allowance});all.push(local);
 const spoolOpen=()=>{const q=openResumableLocalSpool({file:dbFile,journal,authorize:(a,r)=>openAccess&&(separateAccounts?['workspace','project','event','device','function'].every(key=>bindings.get(a)?.[key]===r[key]):a===actor&&r.workspace===scope.workspace),
   readPolicy:s=>({...s,open:true,maxReservedBytes:cap,maxSourceBytes:100,chunkBytes:4}),
   submitCapture:(...a)=>submit?submit(local,...a):local.transfer(...a)});all.push(q);return q;};
 const spool=spoolOpen();
 async function produce(ref=reference,bytes=data,token='frameone'){
   const path=join(dropDir,token+'.ready');await writeFile(path,bytes,{mode:0o600});
   const info=await recordSyntheticFolderDrop({dropDir,scope:{workspace:ref.workspace,project:ref.project,event:ref.event},
     producer:{device:ref.device,function:ref.function},drop:{token,source:ref.source},journal});assert.equal(info.state,'pending');
   return path;
 }
 const operatorGateway=async()=>{const g=await openLocalCaptureGateway({file:queue,root:dest,authorize:a=>a===issuer,allowance});all.push(g);return g;};
 t.after(async()=>{for(const x of all.reverse())try{x.close();}catch{}await rm(dir,{recursive:true,force:true});});
 return {dir,jdir,dropDir,dbFile,dest,queue,enrol:(shooter,ref)=>{const grant=grantCopy(ref);bindings.set(shooter,grant);return paired.pair(issuer,grant,200);},spoolOpen,spool,produce,pairId,operatorGateway,allow:v=>openAccess=v,cap:v=>cap=v,submit:f=>submit=f};
}
async function withHandle(path,f){const h=await open(path,'r');try{return await f(h);}finally{await h.close();}}
test('explicit completed folder frame -> durable journal -> real child process exits after one chunk -> resume remaining chunks -> scoped immutable gateway bytes',async t=>{
 const r=await rig(t),path=await r.produce();const module=new URL('../resumable-local-spool.mjs',import.meta.url).href;
 const jr=new URL('../local-capture-journal.mjs',import.meta.url).href;
 const script=`import {openResumableLocalSpool} from ${JSON.stringify(module)};import {openLocalCaptureJournal} from ${JSON.stringify(jr)};import {open} from 'node:fs/promises';const [j,file,path,ref]=process.argv.slice(1),r=JSON.parse(ref),h=await open(path,'r'),journal=openLocalCaptureJournal(j);const s=openResumableLocalSpool({file,journal,authorize:()=>true,readPolicy:scope=>({...scope,open:true,maxReservedBytes:100,maxSourceBytes:100,chunkBytes:4}),submitCapture:()=>{throw Error('not sending')}});const result=await s.append({},r,h,{maxChunks:1});process.stdout.write(JSON.stringify(result));process.exit(0);`;
 const child=spawnSync(process.execPath,['--input-type=module','-e',script,r.jdir,r.dbFile,path,JSON.stringify(reference)],{encoding:'utf8'});assert.equal(child.status,0,child.stderr);
 assert.equal(JSON.parse(child.stdout).receivedBytes,4);
 const q=r.spoolOpen();
 assert.deepEqual(q.status(actor,reference),{status:'collecting',localAction:'keep-original',receivedBytes:4,totalBytes:data.length});
 let appended=await withHandle(path,h=>q.append(actor,reference,h,{maxChunks:2}));assert.equal(appended.receivedBytes,12);
 appended=await withHandle(path,h=>q.append(actor,reference,h,{maxChunks:8}));assert.equal(appended.status,'ready');
 const result=await q.feed(actor,r.pairId,reference);assert.equal(result.status,'sink-confirmed');assert.equal(result.localAction,'keep-original');
 assert.equal((await q.feed(actor,r.pairId,reference)).status,'sink-confirmed');
 const [p]=await readdir(r.dest);assert.deepEqual(await readFile(join(r.dest,p,'original')),data);assert.deepEqual(await readFile(path),data);
 const db=new DatabaseSync(r.dbFile,{readOnly:true});try{assert.deepEqual(db.prepare('SELECT atByte FROM resume_chunk ORDER BY atByte').all().map(x=>x.atByte),[0,4,8,12]);}finally{db.close();}
});
test('bounded event reservation prevents another camera from oversubscribing; no source reads for denied actor or unknown journal',async t=>{
 const r=await rig(t),a=await r.produce(),ref2={...reference,device:'camera2',source:reference.source},b=await r.produce(ref2,data,'frametwo');
 r.cap(15);
 let res=await withHandle(a,h=>r.spool.append(actor,reference,h,{maxChunks:1}));assert.equal(res.receivedBytes,4);
 assert.equal((await withHandle(b,h=>r.spool.append(actor,ref2,h,{maxChunks:8}))).status,'staging-capacity-held');
 let touched=0;const fake={read(){touched++;throw Error()},stat(){touched++;throw Error()}};
 assert.equal((await r.spool.append({},reference,fake,{maxChunks:1})).status,'not-available');assert.equal(touched,0);
 assert.equal((await withHandle(a,h=>r.spool.append(actor,{...reference,source:'never-recorded'},h,{maxChunks:1}))).status,'original-not-confirmed');
 r.cap(30);
 assert.equal((await withHandle(b,h=>r.spool.append(actor,ref2,h,{maxChunks:8}))).status,'ready');
 assert.equal((await withHandle(a,h=>r.spool.append(actor,reference,h,{maxChunks:8}))).status,'ready');
});
test('changed source does not resume; stored chunk corruption is quarantined before sink admission; originals unchanged',async t=>{
 const r=await rig(t),a=await r.produce();
 assert.equal((await withHandle(a,h=>r.spool.append(actor,reference,h,{maxChunks:1}))).status,'collecting');
 await writeFile(a,Buffer.from('different bytes'));assert.equal((await withHandle(a,h=>r.spool.append(actor,reference,h,{maxChunks:8}))).status,'original-not-confirmed');
 await writeFile(a,data);assert.equal((await withHandle(a,h=>r.spool.append(actor,reference,h,{maxChunks:8}))).status,'ready');
 const db=new DatabaseSync(r.dbFile);db.prepare('UPDATE resume_chunk SET content=? WHERE atByte=4').run(Buffer.from('evil'));db.close();let sends=0;
 r.submit(()=>{sends++;throw Error('cannot send corruption');});
 assert.equal((await r.spool.feed(actor,r.pairId,reference)).status,'quarantined');assert.equal(sends,0);
 assert.deepEqual(await readdir(r.dest),[]);assert.deepEqual(await readFile(a),data);
});
test('gateway response lost after commit: reopen the spool, recover same sink identity without any second byte stream',async t=>{
 const r=await rig(t),a=await r.produce();await withHandle(a,h=>r.spool.append(actor,reference,h,{maxChunks:8}));
 let streams=0;
 r.submit(async (g,...fields)=>{const gen=fields.pop(),got=await g.transfer(...fields,()=>{streams++;return gen();});assert.equal(got.status,'committed');throw Error('lost local reply');});
 assert.equal((await r.spool.feed(actor,r.pairId,reference)).status,'sink-unconfirmed');assert.equal(streams,1);
 r.spool.close();const q=r.spoolOpen();
 r.submit((g,...fields)=>{const gen=fields.pop();return g.transfer(...fields,()=>{streams++;return gen();});});
 assert.equal((await q.feed(actor,r.pairId,reference)).status,'sink-confirmed');assert.equal(streams,1);assert.equal((await readdir(r.dest)).length,1);
});
test('interrupted gateway stream remains uncertain until separate authorized local fencing; no automatic second send, healthy retry uses retained spool',async t=>{
 const r=await rig(t),a=await r.produce();await withHandle(a,h=>r.spool.append(actor,reference,h,{maxChunks:8}));let attempts=0;
 r.submit((g,...args)=>{const gen=args.pop();return g.transfer(...args,async function*(){attempts++;for await(const part of gen()){yield part;throw Error('fixture link broke');}});});
 assert.equal((await r.spool.feed(actor,r.pairId,reference)).status,'unconfirmed');assert.equal(attempts,1);
 const q=r.spoolOpen();assert.ok(['inflight','uncertain'].includes((await q.feed(actor,r.pairId,reference)).status));assert.equal(attempts,1);
 const db=new DatabaseSync(r.queue,{readOnly:true});let row;try{row=db.prepare('SELECT reservation FROM intake WHERE workspace=? AND project=? AND event=? AND device=? AND function=? AND source=?').get(scope.workspace,scope.project,scope.event,reference.device,reference.function,reference.source);}finally{db.close();}
 const g=await r.operatorGateway();assert.equal((await g.recover(issuer,scope,row.reservation)).status,'unconfirmed');
 assert.equal((await g.fenceInterrupted(issuer,scope,row.reservation)).status,'released');
 r.submit(null);assert.equal((await q.feed(actor,r.pairId,reference)).status,'sink-confirmed');
 const folders=await readdir(r.dest);const originals=[];for(const f of folders){const names=await readdir(join(r.dest,f));if(names.includes('original'))originals.push(await readFile(join(r.dest,f,'original')));}
 assert.deepEqual(originals,[data]);
});
test('peer resumes same pinned source without duplicate chunks; late grant revocation does not persist next chunk',async t=>{
 const r=await rig(t),path=await r.produce(),peer=r.spoolOpen();
 const h1=await open(path,'r'),h2=await open(path,'r');
 try{await Promise.all([r.spool.append(actor,reference,h1,{maxChunks:1}),peer.append(actor,reference,h2,{maxChunks:1})]);}
 finally{await h1.close();await h2.close();}
 let current=r.spool.status(actor,reference);assert.ok(current.receivedBytes===4||current.receivedBytes===8);
 const before=current.receivedBytes,h=await open(path,'r');let n=0;
 try{
  // checkForRetry hashes this tiny file using one positional read; only the
  // subsequent staged-chunk read triggers fixture authority withdrawal.
  const wrapped={stat:(...a)=>h.stat(...a),read:async(...a)=>{const v=await h.read(...a);if(++n===2)r.allow(false);return v;}};
  assert.equal((await peer.append(actor,reference,wrapped,{maxChunks:1})).status,'not-available');
 }finally{await h.close();}
 r.allow(true);assert.equal(peer.status(actor,reference).receivedBytes,before);
 assert.equal((await withHandle(path,x=>peer.append(actor,reference,x,{maxChunks:8}))).status,'ready');
 const db=new DatabaseSync(r.dbFile,{readOnly:true});try{assert.deepEqual(db.prepare('SELECT atByte FROM resume_chunk ORDER BY atByte').all().map(x=>x.atByte),[0,4,8,12]);}finally{db.close();}
});
test('five process restarts preserve offline chunks until local receipt and still retain the original',async t=>{
 const bytes=Buffer.from("123456789012345678901234");
 const r=await rig(t),path=await r.produce(reference,bytes);const module=new URL('../resumable-local-spool.mjs',import.meta.url).href;
 const jr=new URL('../local-capture-journal.mjs',import.meta.url).href;
 const script=`import {openResumableLocalSpool} from ${JSON.stringify(module)};import {openLocalCaptureJournal} from ${JSON.stringify(jr)};import {open} from 'node:fs/promises';const [j,file,path,ref]=process.argv.slice(1),r=JSON.parse(ref),h=await open(path,'r'),journal=openLocalCaptureJournal(j);const s=openResumableLocalSpool({file,journal,authorize:()=>true,readPolicy:scope=>({...scope,open:true,maxReservedBytes:100,maxSourceBytes:100,chunkBytes:4}),submitCapture:()=>{throw Error('not sending')}});const result=await s.append({},r,h,{maxChunks:1});process.stdout.write(JSON.stringify(result));process.exit(0);`;
 for(let i=1;i<=5;i++){
 const child=spawnSync(process.execPath,['--input-type=module','-e',script,r.jdir,r.dbFile,path,JSON.stringify(reference)],{encoding:'utf8'});assert.equal(child.status,0,child.stderr);
 assert.equal(JSON.parse(child.stdout).receivedBytes,4*i);
 }
 const q=r.spoolOpen();
 assert.deepEqual(q.status(actor,reference),{status:'collecting',localAction:'keep-original',receivedBytes:20,totalBytes:bytes.length});
 let appended=await withHandle(path,h=>q.append(actor,reference,h,{maxChunks:1}));assert.equal(appended.receivedBytes,24);
 assert.equal(appended.status,'ready');
 const result=await q.feed(actor,r.pairId,reference);assert.equal(result.status,'sink-confirmed');assert.equal(result.localAction,'keep-original');
 assert.equal((await q.feed(actor,r.pairId,reference)).status,'sink-confirmed');
 const [p]=await readdir(r.dest);assert.deepEqual(await readFile(join(r.dest,p,'original')),bytes);assert.deepEqual(await readFile(path),bytes);
 const db=new DatabaseSync(r.dbFile,{readOnly:true});try{assert.deepEqual(db.prepare('SELECT atByte FROM resume_chunk ORDER BY atByte').all().map(x=>x.atByte),[0,4,8,12,16,20]);}finally{db.close();}
});

test('two paired cameras in separate events recover a lost acknowledgement while the other stream keeps moving', async t=>{
 const fixture=await rig(t,{separateAccounts:true});
 const second={...reference,event:'other-event',device:'camera2'},shooter={};
 const pair=fixture.enrol(shooter,second);
 const otherBytes=Buffer.from('independent fixture');
 const [left,right]=await Promise.all([
   fixture.produce(reference,data,'left'),
   fixture.produce(second,otherBytes,'right'),
 ]);
 assert.equal(fixture.spool.status(shooter,reference).status,'not-available');
 assert.equal(fixture.spool.status(actor,second).status,'not-available');
 const staged=await Promise.all([
   withHandle(left,h=>fixture.spool.append(actor,reference,h,{maxChunks:8})),
   withHandle(right,h=>fixture.spool.append(shooter,second,h,{maxChunks:8})),
 ]);
 assert.deepEqual(staged.map(x=>x.status),['ready','ready']);
 fixture.submit(async(g,...fields)=>{
   const result=await g.transfer(...fields);
   if(fields[0]===actor)throw Error('Lost acknowledgement from camera 1');
   return result;
 });
 const results=await Promise.all([
   fixture.spool.feed(actor,fixture.pairId,reference),
   fixture.spool.feed(shooter,pair,second),
 ]);
 assert.deepEqual(results.map(x=>x.status),['sink-unconfirmed','sink-confirmed']);
 fixture.spool.close();
 fixture.submit(null);
 const reopened=fixture.spoolOpen();
 assert.equal((await reopened.feed(actor,fixture.pairId,reference)).status,'sink-confirmed');
 assert.equal((await reopened.feed(shooter,pair,second)).status,'sink-confirmed');
 const objects=await readdir(fixture.dest);
 const saved=await Promise.all(objects.map(folder=>readFile(join(fixture.dest,folder,'original'),'utf8')));
 assert.deepEqual(saved.sort(),[data.toString(),otherBytes.toString()].sort());
 assert.deepEqual(await readFile(left),data);
 assert.deepEqual(await readFile(right),otherBytes);
});

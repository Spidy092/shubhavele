import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,readdir,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {openDevicePairing,openPairedLocalIngest} from '../local-device-pairing.mjs';
const s={workspace:'st-A',project:'pr-A',event:'same-event-name'};
const a={...s,device:'fixture-device-A',function:'mehendi',operator:'operator-one'};
const data=Buffer.from('synthetic not a real photograph');
const obj=(bindings={})=>({source:'card-0001',device:a.device,function:a.function,hash:createHash('sha256').update(data).digest('hex'),bytes:data.length,...bindings});
const del=()=>{let go;const p=new Promise(r=>go=r);return {p,go};};
async function rig(t,hooks={}){
 const root=await mkdtemp(join(tmpdir(),'sv-paired-unit-')),dest=join(root,'private'),instances=[];
 const issuer={},secondManager={},shooter={},foreign={},subject=new WeakMap([[shooter,a]]);let time=100;
 const state={generation:1,open:true};
 const cfg={file:join(root,'grants.db'),now:()=>time,identifyShooter:actor=>subject.get(actor),
  authorizeManager:(actor,b,op)=>((actor===issuer&&b.workspace==='st-A')||(actor===secondManager&&b.workspace==='st-B'))&&['pair','revoke'].includes(op),
  readEventState:b=>({...b,...state})};
 const newPairing=()=>{const v=openDevicePairing(cfg);instances.push(v);return v;};const pairs=newPairing();
 const start=async p=>{const g=await openPairedLocalIngest({pairing:hooks.decorate?.(p)??p,file:join(root,'captures.db'),root:dest,allowance:b=>({...b,bytes:10000,open:true,version:'explicit-test-budget'})});instances.push(g);return g;};
 const g=await start(pairs);
 t.after(async()=>{for(const i of instances.reverse())try{i.close();}catch{}await rm(root,{recursive:true,force:true});});
 return {dest,issuer,secondManager,shooter,foreign,subject,state,cfg,newPairing,pairs,g,start,clock:t=>time=t};
}
test('second shooter is upload-only; mismatched workspace/project/function/device/actor never opens source, even if the event display name is identical',async t=>{
 const r=await rig(t);assert.equal(r.pairs.pair(r.foreign,a,200),null);
 const p=r.pairs.pair(r.issuer,a,200);assert.ok(p);
 assert.equal(r.pairs.pair(r.issuer,{...a,event:'tomorrow'},250),null);
 assert.deepEqual(Object.keys(r.g).sort(),['close','transfer']);let reads=0;
 const src=()=>{reads++;return [data];};
 for(const [who,where,item] of [[r.foreign,s,obj()],[r.shooter,{...s,workspace:'st-B'},obj()],
  [r.shooter,{...s,project:'another-project'},obj()],[r.shooter,s,obj({device:'another-camera'})],[r.shooter,s,obj({function:'reception'})]]){
   assert.deepEqual(await r.g.transfer(who,p,where,item,src),{status:'not-available',localAction:'keep-original'});
 }
 assert.equal(reads,0);assert.equal((await r.g.transfer(r.shooter,p,s,obj(),src)).status,'committed');
 assert.equal((await r.g.transfer(r.shooter,p,s,obj(),src)).status,'committed');assert.equal(reads,1);
 const [f]=await readdir(r.dest);assert.deepEqual(await readFile(join(r.dest,f,'original')),data);
});
test('a close/reopen generation and an explicit expiry block yesterday’s remembered pairing after opening a second ledger handle; old or foreign managers cannot restore permission',async t=>{
 const r=await rig(t),p=r.pairs.pair(r.issuer,a,180);
 const peer=r.newPairing(),g=await r.start(peer);let reads=0,src=()=>{reads++;return [data];};
 r.state.open=false;assert.equal((await g.transfer(r.shooter,p,s,obj(),src)).status,'not-available');
 r.state.generation++;r.state.open=true;assert.equal((await g.transfer(r.shooter,p,s,obj(),src)).status,'not-available');
 assert.equal(peer.revoke(r.foreign,p),false);assert.equal(peer.revoke(r.issuer,p),true);assert.equal(reads,0);
 const next=peer.pair(r.issuer,a,180);assert.notEqual(next,p);r.clock(180);
 assert.equal((await g.transfer(r.shooter,next,s,obj(),src)).status,'not-available');
 const third=peer.pair(r.issuer,a,220);assert.ok(third);assert.equal((await g.transfer(r.shooter,third,s,obj(),src)).status,'committed');
 assert.equal((await g.transfer(r.shooter,p,s,obj(),src)).status,'not-available');assert.equal(reads,1);
});
test('withdrawal at the last byte prevents the immutable rename; no original or reservation handle is revealed, source is kept',async t=>{
 let other,manager,key,attempted=0;
 const r=await rig(t,{decorate:p=>({permits:(...x)=>p.permits(...x),guardOriginal:(...args)=>{
  attempted++;assert.equal(other.revoke(manager,key),true);return p.guardOriginal(...args);}})});
 manager=r.issuer;key=r.pairs.pair(manager,a,200);other=r.newPairing();
 const ret=await r.g.transfer(r.shooter,key,s,obj(),()=>[data]);
 assert.deepEqual(ret,{status:'not-available',localAction:'keep-original'});assert.equal(attempted,1);
 assert.deepEqual(await readdir(r.dest),[]);assert.equal(data.toString(),'synthetic not a real photograph');
});
test('two independently paired cameras can ingest identical source labels; a revoked midstream shooter cannot affect the other device',async t=>{
 const r=await rig(t),b={...a,device:'fixture-device-B',operator:'operator-two'},person={};r.subject.set(person,b);
 const p=r.pairs.pair(r.issuer,a,300),q=r.pairs.pair(r.issuer,b,300),other=r.newPairing();
 const started=del(),release=del();
 const slow=r.g.transfer(r.shooter,p,s,obj(),async function*(){yield data.subarray(0,5);started.go();await release.p;yield data.subarray(5);});
 await started.p;assert.equal(other.revoke(r.issuer,p),true);
 assert.equal((await r.g.transfer(person,q,s,obj({device:b.device}),()=>[data])).status,'committed');
 release.go();assert.equal((await slow).status,'not-available');assert.equal((await readdir(r.dest)).length,1);
 const newA=r.pairs.pair(r.issuer,a,350);assert.ok(newA);
 const kept=await r.g.transfer(r.shooter,newA,s,obj(),()=>{throw Error('uncertain work must not automatically resend');});
 assert.ok(['inflight','uncertain'].includes(kept.status));assert.equal((await readdir(r.dest)).length,1);
});

test('two studios sharing the event name and source label both store independent originals, without interchange of the two active pairs',async t=>{
 const r=await rig(t),sb={...s,workspace:'st-B'},b={...a,...sb,device:'local-device-B',operator:'operator-two'},opB={};
 r.subject.set(opB,b);
 const ka=r.pairs.pair(r.issuer,a,300),kb=r.pairs.pair(r.secondManager,b,300);assert.ok(ka&&kb);
 let bad=0;assert.equal((await r.g.transfer(opB,kb,s,obj({device:b.device}),()=>{bad++;return [data];})).status,'not-available');
 assert.equal((await r.g.transfer(r.shooter,ka,sb,obj(),()=>{bad++;return [data];})).status,'not-available');assert.equal(bad,0);
 const db=Buffer.from('private bytes for studio B'),bb=obj({device:b.device,bytes:db.length,hash:createHash('sha256').update(db).digest('hex')});
 const results=await Promise.all([r.g.transfer(r.shooter,ka,s,obj(),()=>[data]),r.g.transfer(opB,kb,sb,bb,()=>[db])]);
 assert.deepEqual(results.map(x=>x.status),['committed','committed']);
 const dirs=await readdir(r.dest);assert.equal(dirs.length,2);
 const stored=await Promise.all(dirs.map(async x=>{const receipt=JSON.parse(await readFile(join(r.dest,x,'receipt.json')));
  return [receipt.workspace,(await readFile(join(r.dest,x,'original'))).toString()];}));
 assert.deepEqual(Object.fromEntries(stored),{['st-A']:data.toString(),['st-B']:db.toString()});
});

test('a separately started local process revokes an active binding; delayed final bytes cannot commit after that process exits',async t=>{
 const r=await rig(t),p=r.pairs.pair(r.issuer,a,400),began=del(),resume=del();
 const promise=r.g.transfer(r.shooter,p,s,obj(),async function*(){yield data.subarray(0,1);began.go();await resume.p;yield data.subarray(1);});
 await began.p;
 const mod=new URL('../local-device-pairing.mjs',import.meta.url).href;
 const src="import {openDevicePairing} from "+JSON.stringify(mod)+"; const [f,k]=process.argv.slice(1);const x=openDevicePairing({file:f,authorizeManager:(i,s,op)=>i==='fixture-lead'&&s.workspace==='st-A'&&op==='revoke',identifyShooter:()=>null,readEventState:()=>null,now:()=>111});const ok=x.revoke('fixture-lead',k);x.close();process.exitCode=ok?0:1;";
 const child=spawnSync(process.execPath,['--input-type=module','-e',src,r.cfg.file,p],{encoding:'utf8'});resume.go();
 assert.equal(child.status,0,child.stderr);assert.deepEqual(await promise,{status:'not-available',localAction:'keep-original'});
 assert.deepEqual(await readdir(r.dest),[]);
});

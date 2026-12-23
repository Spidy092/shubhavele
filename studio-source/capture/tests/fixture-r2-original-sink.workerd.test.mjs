import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,rm,readFile,writeFile,readdir,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {openLocalCaptureGateway} from '../local-capture-gateway.mjs';
import {openVerifiedLocalOriginalSource} from '../local-original-receipt.mjs';
import {openSourceExceptionLedger} from '../source-exception-ledger.mjs';
const h=b=>createHash('sha256').update(b).digest('hex');
const A={workspace:'studio-a',project:'project',event:'same-event',device:'cam',function:'ceremony',source:'opaque-frame-001'};
const B={...A,workspace:'studio-b'};
const a=Buffer.from('fictional locally-captured original A'),b=Buffer.from('fixture B with same source label');
const scopes=['workspace','project','event','device','function','source'];
const equal=(x,y)=>scopes.every(k=>x?.[k]===y?.[k]);
const worker=`
 import {createFixtureR2OriginalSink} from './sink.mjs';
 export default {async fetch(req,env){
  const message=await req.json(),{actor,ref,bytes,mode}=message;let reads=0,writes=0;
  const authority=(action)=>env.CUSTODY.fetch('https://private-authority.fixture.invalid/'+action,{method:'POST',body:JSON.stringify({actor,ref})});
  const bucket={get:async key=>{reads++;if(mode==='get-unavailable')throw Error('fixture outage');return env.ORIGINALS.get(key);},
   put:async (key,value,opts)=>{writes++;
     if(mode==='put-before')throw Error('fixture interrupted before put');if(mode==='race')await authority('rendezvous');const result=await env.ORIGINALS.put(key,value,opts);
     if(mode==='after-revoke')await authority('withdraw');
     if(mode==='put-after')throw Error('fixture lost reply');return result;
   }};
  const sink=createFixtureR2OriginalSink({bucket,maxBytes:8192,
   authorize:async()=>{const r=await authority('check');return r.status===200;},
   readApprovedReceipt:async()=>{const res=await authority('receipt');return res.ok?await res.json():null;}});
  const result=await sink.transfer(actor,ref,bytes?Uint8Array.from(bytes):null);
  return Response.json({result,reads,writes});
 }};`;
async function fixture(t){
 const dir=await mkdtemp(join(tmpdir(),'sv-r2-immutable-original-')),root=join(dir,'local-objects'),file=join(dir,'local-db');
 const grants=new Map([['a',A],['b',B]]),sources=[],mfs=[],outgoing=[];
 const permit=(actor,ref)=>equal(grants.get(actor),ref);
 const gateway=await openLocalCaptureGateway({root,file,authorize:()=>true,allowance:s=>({...s,open:true,bytes:10000,version:'synthetic-local-budget'})});
 const openReader=()=>{const q=openVerifiedLocalOriginalSource({privateRoot:root,gatewayDb:file,maxBytes:8192,authorize:permit});sources.push(q);return q;};let reader=openReader();
 const items=new Map();
 for(const [actor,ref,bytes] of [['a',A,a],['b',B,b]]){
  const ret=await gateway.transfer(actor,ref,{...ref,bytes:bytes.length,hash:h(bytes)},()=>[bytes]);assert.equal(ret.status,'committed');
  const local=await reader.read(actor,ref);assert.deepEqual(local.body,bytes);items.set(actor,local);
 }
 const contents=await readFile(new URL('../fixture-r2-original-sink.mjs',import.meta.url),'utf8');
 let arrivals=0,releaseRace;const both=new Promise(r=>{releaseRace=r;});
 async function custody(req){
   const {actor,ref}=await req.json();const path=new URL(req.url).pathname;
   if(path==='/withdraw'){if(permit(actor,ref))grants.delete(actor);return new Response(null);}
   if(!permit(actor,ref))return new Response(null,{status:403});
   if(path==='/check')return new Response(null,{status:200});
   if(path==='/rendezvous'){if(++arrivals===2)releaseRace();await both;return new Response(null);}
   const local=await reader.read(actor,ref);return local?Response.json(local.receipt):new Response(null,{status:404});
 }
 async function start(){
   const mf=new Miniflare({...convertV4MiniflareOptions({workers:[
    {name:'private-capture-fixture',compatibilityDate:'2026-12-01',modules:[{type:'ESModule',path:'entry.mjs',contents:worker},{type:'ESModule',path:'sink.mjs',contents}],
      r2Buckets:['ORIGINALS'],serviceBindings:{CUSTODY:custody},outboundService:'no-egress'},
    {name:'no-egress',compatibilityDate:'2026-12-01',modules:true,script:'export default {fetch(r,e){return e.BLOCK.fetch(r)}};',
      serviceBindings:{BLOCK(r){outgoing.push(r.url);return new Response(null,{status:502});}}}
   ]}),resourcePersistencePath:join(dir,'persisted-fixture-r2')});mfs.push(mf);
   const bucket=await mf.getR2Bucket('ORIGINALS','private-capture-fixture');
   return {mf,bucket,async send(actor,ref,bytes,mode){
    const res=await mf.dispatchFetch('https://private-capture.fixture.invalid/test-only',{method:'POST',body:JSON.stringify({actor,ref,bytes:bytes?[...bytes]:null,mode})});
    assert.equal(res.status,200,await res.clone().text());return res.json();
   }};
 }
 const r=await start();
 t.after(async()=>{for(const mf of mfs)try{await mf.dispose();}catch{}for(const q of sources)try{q.close();}catch{}gateway.close();assert.deepEqual(outgoing,[]);await rm(dir,{recursive:true,force:true});});
 return {...r,dir,root,file,items,grants,reader,start,reopenReader(){reader.close();reader=openReader();}};
}
test('actual scoped gateway originals -> private Workerd R2 -> independent object/hash/version receipt; duplicate delivery preserves both distinct sources and original bytes',async t=>{
 const r=await fixture(t);
 const wrong=await r.send('a',B,b);assert.equal(wrong.result.status,'not-available');assert.equal(wrong.reads,0);assert.equal(wrong.writes,0);
 const first=await r.send('a',A,a),second=await r.send('b',B,b);
 for(const z of [first,second]){assert.equal(z.result.status,'verified-fixture-original');assert.equal(z.result.guestReleaseAuthorized,false);assert.ok(z.result.objectVersion);}
 assert.notEqual(first.result.objectId,second.result.objectId);
 const again=await r.send('a',A,null);assert.equal(again.writes,0);assert.equal(again.result.objectVersion,first.result.objectVersion);
 const rows=(await r.bucket.list()).objects;assert.equal(rows.length,2);
 for(const [out,expected] of [[first,a],[second,b]]){
  const v=await r.bucket.get(out.result.objectId);assert.equal(v.version,out.result.objectVersion);assert.equal(out.result.sha,h(expected));
  assert.deepEqual(Buffer.from(await v.arrayBuffer()),expected);assert.equal(v.httpMetadata.cacheControl,'private, no-store');
 }
 r.reopenReader();await r.mf.dispose();const reopened=await r.start();
 const restored=await reopened.send('a',A,null);assert.equal(restored.result.objectVersion,first.result.objectVersion);assert.equal(restored.writes,0);
});
test('actual failed put before commit can retry same deterministic condition; lost response after real R2 put is recovered by complete readback, never overwritten',async t=>{
 const r=await fixture(t);
 const fail=await r.send('a',A,a,'put-before');assert.equal(fail.result.status,'unconfirmed');assert.equal(fail.writes,1);assert.equal((await r.bucket.list()).objects.length,0);
 const unknown=await r.send('a',A,a,'get-unavailable');assert.equal(unknown.result.status,'unconfirmed');assert.equal(unknown.writes,0);
 const lost=await r.send('a',A,a,'put-after');assert.equal(lost.result.status,'verified-fixture-original');assert.equal(lost.writes,1);
 const retry=await r.send('a',A,a);assert.equal(retry.writes,0);assert.equal(retry.result.objectVersion,lost.result.objectVersion);
 const list=(await r.bucket.list()).objects;assert.equal(list.length,1);
});
test('two Workerd puts both reach native condition before either writes, agree on one native R2 version; an altered existing object is never repaired by overwrite',{timeout:20000},async t=>{
 const r=await fixture(t);
 const [x,y]=await Promise.all([r.send('a',A,a,'race'),r.send('a',A,a,'race')]);assert.equal(x.writes,1);assert.equal(y.writes,1);
 assert.equal(x.result.status,'verified-fixture-original');assert.equal(y.result.status,'verified-fixture-original');
 assert.equal(x.result.objectVersion,y.result.objectVersion);assert.equal((await r.bucket.list()).objects.length,1);
 const orig=await r.bucket.get(x.result.objectId);
 // Intentionally damage only this disposable R2 fixture; the adapter must not overwrite.
 const damaged=Buffer.from(a);damaged[0]^=1;const bad=await r.bucket.put(orig.key,damaged,{customMetadata:orig.customMetadata,httpMetadata:orig.httpMetadata});
 const held=await r.send('a',A,a);assert.equal(held.result.status,'immutable-conflict');assert.equal(held.writes,0);
 const unchanged=await r.bucket.get(orig.key);assert.equal(unchanged.version,bad.version);assert.deepEqual(Buffer.from(await unchanged.arrayBuffer()),damaged);
});
test('source payload mismatch, damaged local receipt/original, and symlink do not authorize R2 write; revoke after put yields no release receipt',async t=>{
 const r=await fixture(t);
 let held=await r.send('a',A,b);assert.equal(held.result.status,'source-not-confirmed');assert.equal(held.writes,0);
 const object=r.items.get('a').receipt.object;const path=join(r.root,object,'original');
 await writeFile(path,Buffer.from('altered local original'));
 assert.equal(await r.reader.read('a',A),null);
 held=await r.send('a',A,a);assert.equal(held.result.status,'not-available');assert.equal(held.writes,0);
 await writeFile(path,a);
 const receiptPath=join(r.root,object,'receipt.json'),originalReceipt=await readFile(receiptPath);
 const badReceipt=JSON.parse(originalReceipt);badReceipt.event='other-event';
 await writeFile(receiptPath,JSON.stringify(badReceipt));assert.equal(await r.reader.read('a',A),null);
 assert.equal((await r.send('a',A,a)).writes,0);await writeFile(receiptPath,originalReceipt);
 const fresh=await r.send('a',A,a,'after-revoke');assert.equal(fresh.result.status,'not-available');assert.equal(fresh.result.guestReleaseAuthorized,false);
 assert.equal((await r.bucket.list()).objects.length,1); // previously committed private bytes; no retroactive deletion
 assert.equal((await r.send('a',A,a)).result.status,'not-available');
 const objectB=r.items.get('b').receipt.object;const pathB=join(r.root,objectB,'original');
 await rm(pathB);await symlink(path,pathB);
 assert.equal(await r.reader.read('b',B),null);
 assert.equal((await r.send('b',B,b)).writes,0);
 assert.equal((await readdir(r.root)).length,2);
});
test('real private R2 object receipt feeds the existing separately scoped DEV20 reconciliation; missing inventory cannot be interpreted as indexed or released',async t=>{
 const r=await fixture(t),uploaded=await r.send('a',A,a),proof=uploaded.result;
 const scope={workspace:A.workspace,project:A.project,event:A.event},who={},frames={};
 const ledger=openSourceExceptionLedger({file:join(r.dir,'observations.db'),maxRows:8,authorize:(x,s)=>x===who&&s.workspace===scope.workspace,
   readRecheckPolicy:s=>({...s,allowRecheck:true}),readStage:(_s,stage)=>frames[stage]});t.after(()=>ledger.close());
 const source={device:A.device,function:A.function,source:A.source};
 const identity={objectId:proof.objectId,objectVersion:proof.objectVersion,sha:proof.sha,byteSize:proof.byteSize};
 // DEV20 fixture uses opaque ASCII object identities; the controller maps this
 // qualified R2 key into a fixed digest, independently joining the read version.
 const objectId=h(identity.objectId),version=identity.objectVersion;
 const normalized={objectId,objectVersion:version,sha:identity.sha,byteSize:identity.byteSize};
 const set=(stage,revision,rows)=>{frames[stage]={...scope,stage,revision,complete:true,rows:rows.map(x=>({...scope,...x}))};
   assert.equal(ledger.refresh(who,scope,stage),'observed');};
 set('manifest',1,[source]);set('gateway',1,[{...source,status:'verified',...normalized}]);
 set('processing',1,[]);set('index',1,[]);set('release',1,[]);
 const object=await r.bucket.get(proof.objectId);const bytes=Buffer.from(await object.arrayBuffer());
 set('originals',1,[{kind:'immutable-original',objectId:h(object.key),objectVersion:object.version,sha:h(bytes),byteSize:bytes.length}]);
 let report=ledger.report(who,scope);assert.equal(report.counts.verified,1);assert.deepEqual(report.sources[0].stages,{processing:'not-observed',index:'not-observed',release:'not-observed'});
 assert.equal(report.guestReleaseAuthorized,false);assert.equal(ledger.rebuildRechecks(who,scope).length,1);
 frames.originals=undefined;assert.equal(ledger.refresh(who,scope,'originals'),'unavailable');
 report=ledger.report(who,scope);assert.equal(report.counts.verified,0);assert.equal(report.counts.unresolved,1);
 assert.equal(report.guestReleaseAuthorized,false);assert.deepEqual(ledger.rebuildRechecks(who,scope),[]);
});

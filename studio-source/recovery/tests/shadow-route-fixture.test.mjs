import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {openFixtureRouteLedger,sqliteFixtureBlobs,r2FixtureBlobs} from '../shadow-route-fixture.mjs';
import {origin,accountA,accountB,grants,scope,recipient,cache,fixtureObjects,seedFixture} from '../../service/tests/private-proof-portability-fixtures.mjs';

const transient=()=>{let done;const promise=new Promise(r=>done=r);return {promise,done};};
const bytes=s=>Buffer.from(s);
const make=async t=>{const temp=await mkdtemp(join(tmpdir(),'shv-lp59-local-'));t.after(()=>rm(temp,{recursive:true,force:true}));return n=>join(temp,n);};
const payload=(k,s,rev=0,op=k)=>({key:'proofs/fixture-'+k,bytes:bytes(s),op:'fixture-'+op,expectedRevision:rev});
const expectCode=c=>e=>e?.code===c;
const route='proofs/fixture-a';

test('verified final delta is fenced against a newly acknowledged upload during the switch; CAS rollback and restart keep acknowledged bytes',async t=>{
 const p=await make(t),a=sqliteFixtureBlobs(p('a')),b=sqliteFixtureBlobs(p('b'));
 const entered=transient(),resume=transient();let block=false;
 const stores={primary:a,alternate:{...b,async get(k){const v=await b.get(k);if(block){block=false;entered.done();await resume.promise;}return v;}}};
 const x=openFixtureRouteLedger(p('journal'),stores),other=openFixtureRouteLedger(p('journal'),stores);
 try{await x.upload(payload('a','one'));await x.refresh('alternate');block=true;
  const switching=x.switchTo('alternate');await entered.promise;
  assert.deepEqual(await other.upload(payload('b','two')),{revision:1,replayed:false});resume.done();
  await assert.rejects(switching,expectCode('inventory_changed_retry'));
  await assert.rejects(x.switchTo('alternate'),expectCode('missing_or_damaged_blob'));assert.equal(x.state().active,'primary');
  await x.refresh('alternate');assert.equal((await x.switchTo('alternate')).verified,2);
  await x.upload(payload('a','three',1,'edit-a'));await assert.rejects(x.switchTo('primary'),expectCode('missing_or_damaged_blob'));
  await x.refresh('primary');await x.switchTo('primary');
  assert.deepEqual(await other.upload(payload('a','three',1,'edit-a')),{revision:2,replayed:true});
  await assert.rejects(other.upload(payload('a','another',1,'edit-a')),expectCode('operation_conflict'));
  assert.equal((await other.read(route)).toString(),'three');assert.equal((await other.read('proofs/fixture-b')).toString(),'two');
 }finally{x.close();other.close();}
 const resumed=openFixtureRouteLedger(p('journal'),stores);
 try{assert.equal(resumed.state().active,'primary');assert.equal((await resumed.read(route)).toString(),'three');}finally{resumed.close();a.close();b.close();}
});
test('in-flight write to old generation never acknowledges; retry to selected store only once. Tombstone hides a stalled read and cannot be replayed into existence',async t=>{
 const p=await make(t),a=sqliteFixtureBlobs(p('a')),b=sqliteFixtureBlobs(p('b'));
 const entered=transient(),resume=transient(),readIn=transient(),readOut=transient();let hold=false,holdRead=false;
 const stores={primary:{...a,async put(k,v){await a.put(k,v);if(hold){hold=false;entered.done();await resume.promise;}}},
   alternate:{...b,async get(k){const v=await b.get(k);if(holdRead){holdRead=false;readIn.done();await readOut.promise;}return v;}}};
 const l=openFixtureRouteLedger(p('journal'),stores),actor=openFixtureRouteLedger(p('journal'),stores);
 try{await l.upload(payload('a','original'));await l.refresh('alternate');
  hold=true;const pending=l.upload(payload('b','late'));await entered.promise;await actor.switchTo('alternate');resume.done();
  await assert.rejects(pending,expectCode('generation_changed_retry'));assert.equal(await l.read('proofs/fixture-b'),null);
  await l.upload(payload('b','late'));assert.equal((await l.read('proofs/fixture-b')).toString(),'late');
  holdRead=true;const old=l.read(route);await readIn.promise;actor.retire(route,1);readOut.done();assert.equal(await old,null);
  await l.refresh('primary');await l.switchTo('primary');assert.equal(await l.read(route),null);
  assert.deepEqual(await l.upload(payload('a','original')),{revision:1,replayed:true});assert.equal(await l.read(route),null);
  await assert.rejects(l.upload(payload('a','new',2,'restore')),expectCode('retired_object'));
 }finally{l.close();actor.close();a.close();b.close();}
});
test('damaged/partial alternate never takes traffic; existing full object is still delivered from the primary; retry repairs eligible bytes only',async t=>{
 const p=await make(t),a=sqliteFixtureBlobs(p('a')),b=sqliteFixtureBlobs(p('b'));let failAt=2,puts=0,damage=false;
 const alternate={async put(d,v){if(++puts===failAt)throw Error('fixture-disk-full');await b.put(d,v);},async get(d){const v=await b.get(d);return damage&&v?Buffer.from('damaged'):v;}};
 const l=openFixtureRouteLedger(p('j'),{primary:a,alternate});
 try{await l.upload(payload('a','A'));await l.upload(payload('b','B'));await assert.rejects(l.refresh('alternate'),/fixture-disk-full/);
  await assert.rejects(l.switchTo('alternate'),expectCode('missing_or_damaged_blob'));assert.equal((await l.read(route)).toString(),'A');
  failAt=0;await l.refresh('alternate');damage=true;await assert.rejects(l.switchTo('alternate'),expectCode('missing_or_damaged_blob'));
  assert.equal(l.state().active,'primary');damage=false;await l.switchTo('alternate');assert.equal((await l.read('proofs/fixture-b')).toString(),'B');
 }finally{l.close();a.close();b.close();}
});
test('existing files and symlinks are never opened as a disposable journal; alternate and route are not interchangeable',async t=>{
 const p=await make(t);await writeFile(p('unrelated'),'retain unchanged',{mode:0o600});await symlink(p('unrelated'),p('link'));
 assert.throws(()=>sqliteFixtureBlobs(p('unrelated')));assert.throws(()=>sqliteFixtureBlobs(p('link')),expectCode('not_a_private_fixture'));
 assert.equal(await readFile(p('unrelated'),'utf8'),'retain unchanged');const blob=sqliteFixtureBlobs(p('object-store'));
 try{assert.throws(()=>openFixtureRouteLedger(p('object-store'),{primary:blob,alternate:blob}),expectCode('not_a_private_fixture'));}finally{blob.close();}
});
test('actual Studio proof endpoint keeps route, exact content, grants and denials across real local R2 → SQLite → R2 read switches', {timeout:30000},async t=>{
 const p=await make(t);const alt=sqliteFixtureBlobs(p('alternate'));let ledger;let reads=0;const egress=[];
 const entry=`import {createPhotoStudioWorker} from './worker.mjs';
 const worker=createPhotoStudioWorker({resolveIdentity:async req=>{const s=req.headers.get('x-fixture-subject');return ['fixture-owner-a','fixture-owner-b'].includes(s)?{subject:s,teamAdmin:false}:null;}});
 export default {async fetch(req,env){return worker.fetch(req,{DB:env.DB,PROOFS:{async get(k){const r=await env.READ.fetch(new Request('https://objects.fixture.invalid/read',{method:'POST',body:k}));return r.status===200?{body:r.body}:null;}}});}};`;
 const modules=[{type:'ESModule',path:'fixture-entry.mjs',contents:entry},...await Promise.all(['worker.mjs','review.mjs','images.mjs','recipient.mjs','desk.mjs','owner-activation.mjs'].map(async path=>({type:'ESModule',path,contents:await readFile(new URL('../../service/'+path,import.meta.url),'utf8')})))];
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'proof',compatibilityDate:'2026-12-01',modules,d1Databases:['DB'],r2Buckets:['LOCAL'],outboundService:'offline',
 serviceBindings:{READ:async(req)=>{reads++;const b=await ledger.read(await req.text());return new Response(b,{status:b?200:404});}}},
 {name:'offline',compatibilityDate:'2026-12-01',modules:true,script:'export default {fetch(r,e){return e.BLOCK.fetch(r)}}',serviceBindings:{BLOCK(req){egress.push(new URL(req.url).host);return new Response(null,{status:502});}}}]}));
 try{const db=await mf.getD1Database('DB','proof');await seedFixture(db);
  ledger=openFixtureRouteLedger(p('journal'),{primary:r2FixtureBlobs(await mf.getR2Bucket('LOCAL','proof')),alternate:alt});
  for(const [k,b] of fixtureObjects)await ledger.upload({key:k,bytes:b,op:k.slice(7),expectedRevision:0});
  const req=async(path,who,pass)=>{const headers={origin};if(who)headers['x-fixture-subject']=who;if(pass)headers.Authorization='Bearer '+pass;
   const r=await mf.dispatchFetch(origin+path,{headers});return [r.status,r.headers.get('cache-control'),Buffer.from(await r.arrayBuffer())];};
  const link=recipient('same-id'),owner=scope('a','proofs/same-id');const allowed=await req(link,null,grants.a);
  assert.deepEqual(allowed,[200,cache,fixtureObjects.get(route)]);
  const denied=async(path,who,pass)=>{const was=reads;const [s,c]=await req(path,who,pass);assert.ok([401,404].includes(s));assert.equal(c,cache);assert.equal(reads,was);};
  await ledger.refresh('alternate');await ledger.switchTo('alternate');assert.deepEqual(await req(link,null,grants.a),allowed);
  await denied(owner,accountB);await denied(link,null,grants.expired);
  // A pinned/approved studio proof is immutable. Add a genuinely new proof and leave
  // original bytes and old edition membership intact; it is not shared by that old pass.
  const revision=bytes('synthetic additional proof bytes'),additional=scope('a','proofs/new-a');
  await ledger.upload({key:'proofs/fixture-a2',op:'fixture-proof-add',bytes:revision,expectedRevision:0});
  await db.prepare('INSERT INTO photo_proofs VALUES (?,?,?,?,?)').bind('studio-a','gallery-a','new-a','proofs/fixture-a2',revision.length).run();
  assert.deepEqual(await req(additional,accountA),[200,cache,revision]);await denied(recipient('new-a'),null,grants.a);
  await db.prepare('UPDATE photo_review_grants SET revoked=1 WHERE id=?').bind('grant-a').run();
  await denied(link,null,grants.a);await assert.rejects(ledger.switchTo('primary'),expectCode('missing_or_damaged_blob'));
  await ledger.refresh('primary');await ledger.switchTo('primary');
  assert.deepEqual(await req(additional,accountA),[200,cache,revision]);assert.deepEqual(await req(owner,accountA),allowed);await denied(link,null,grants.a);await denied(owner,accountB);
  assert.deepEqual(await req(link,null,grants.b),[200,cache,fixtureObjects.get('proofs/fixture-b')]);assert.deepEqual(egress,[]);
 }finally{await mf.dispose();ledger?.close();alt.close();}
});

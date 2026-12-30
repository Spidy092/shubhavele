import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { OwnerRenditions, readPrivateFile } from '../tools/owner-renditions/queue.mjs';
const sharp=createRequire(import.meta.url)('sharp');
const hash=v=>createHash('sha256').update(v).digest('hex');
const s={owner:'one',invitation:'draft-a',asset:'photo-a'};
const p={width:16,height:16,quality:85,maxPixels:40000,maxInputBytes:100000,maxOutputBytes:10000,
  maxOwnerBytes:10000,leaseMs:500,retryMs:50,maxAttempts:2};
const key=s=>JSON.stringify([s.owner,s.invitation,s.asset]);
async function sample() {
  // Asymmetric image; JPEG orientation 6 should become tall after rotation. No personal imagery.
  const pixels=Buffer.alloc(64*32*3);
  for(let y=0;y<32;y++)for(let x=0;x<64;x++){pixels[(y*64+x)*3+(x<32?0:2)]=255;}
  return sharp(pixels,{raw:{width:64,height:32,channels:3}}).withMetadata({orientation:6})
    .withExif({'IFD0':{'Artist':'FICTIONAL-PRIVATE'}}).jpeg({quality:96}).toBuffer();
}
async function rig(t,{policy=p}={}) {
  const dir=await mkdtemp(join(tmpdir(),'shv-rendition-test-'));let seq=0,time=100,impl=readPrivateFile;
  const map=new Map(), files=new Map(), opened=[];
  const lookup=x=>map.get(key(x)) || null;
  const readSource=(x,bytes,cap)=>impl(files.get(JSON.stringify([key(x),x.revision])),bytes,cap);
  const open=()=>{const q=new OwnerRenditions({file:join(dir,'queue.sqlite'),policy,lookup,readSource,now:()=>time});
    opened.push(q);return q;};
  const put=async(x,v,b,mime='image/jpeg')=>{
    const path=join(dir,'obj-'+ ++seq);await writeFile(path,b);
    files.set(JSON.stringify([key(x),v]),path);
    const r={...x,revision:v,size:b.length,mime,hash:hash(b)};map.set(key(x),r);return {r,path};
  };
  t.after(async()=>{for(const q of opened) try{q.close();}catch{};await rm(dir,{recursive:true,force:true});});
  return {map,open,put,dir,q:open(),advance:n=>time+=n,read:f=>impl=f};
}

test('immutable file -> reopened queue -> rotated metadata-free, aspect-correct WebP; duplicate enqueue stays idempotent',async t=>{
  const r=await rig(t), data=await sample();
  assert.ok((await sharp(data).metadata()).exif);
  const obj=await r.put(s,1,data);assert.equal(r.q.enqueue(s),'queued');
  assert.equal(r.q.enqueue(s),'queued');r.q.close();const q=r.open();
  assert.equal(q.status(s).state,'queued');assert.equal(await q.workOne(),'ready');
  const out=q.read(s);assert.equal(out.width,8);assert.equal(out.height,16);
  assert.equal(hash(out.bytes),out.hash);assert.equal(out.revision,1);
  const meta=await sharp(out.bytes).metadata();assert.equal(meta.format,'webp');
  for(const prop of ['exif','icc','xmp','iptc','orientation']) assert.equal(meta[prop],undefined);
  const {data:raw,info}=await sharp(out.bytes).removeAlpha().raw().toBuffer({resolveWithObject:true});
  assert.ok(raw[0]>raw[2]+100);
  const pos=(info.width*(info.height-1))*info.channels;assert.ok(raw[pos+2]>raw[pos]+100);
  assert.equal((await stat(obj.path)).size,data.length);assert.equal(q.enqueue(s),'ready');assert.equal(await q.workOne(),'idle');
});
test('false format and corrupt content never become guest-ready, previous good result remains byte-identical',async t=>{
  const r=await rig(t), data=await sample();await r.put(s,1,data);r.q.enqueue(s);await r.q.workOne();const good=r.q.read(s);
  await r.put(s,2,data,'image/png');r.q.enqueue(s);assert.equal(r.q.read(s),null);
  assert.equal(await r.q.workOne(),'rejected');assert.equal(r.q.status(s).reason,'unsupported-image');
  assert.equal(r.q.retry(s),false);assert.deepEqual(r.q.read(s,{allowPrevious:true}).bytes,good.bytes);
  const png=await sharp({create:{width:8,height:8,channels:3,background:'yellow'}}).png().toBuffer();
  // Damage real PNG pixel data without changing the header/size/IEND structure.
  const corrupt=Buffer.from(png);corrupt[corrupt.indexOf('IDAT')+6]^=127;
  await r.put(s,3,corrupt,'image/png');r.q.enqueue(s);assert.equal(await r.q.workOne(),'rejected');
  assert.equal(r.q.status(s).reason,'decode-failed');assert.equal(r.q.read(s),null);
  assert.deepEqual(r.q.read(s,{allowPrevious:true}).bytes,good.bytes);
});
test('same filenames/IDs cannot cross invitation or owner, bad/missing scope is denied and revocation is rechecked before commit',async t=>{
  const r=await rig(t), data=await sample(), other={...s,owner:'two'}, second={...s,invitation:'draft-b'};
  await r.put(s,1,data);r.q.enqueue(s);
  for(const x of [other,second]){assert.equal(r.q.enqueue(x),'not-available');assert.equal(r.q.status(x),null);assert.equal(r.q.read(x),null);}
  r.map.set(key(other),r.map.get(key(s)));assert.equal(r.q.enqueue(other),'not-available');
  r.read(async(...a)=>{const b=await readPrivateFile(...a);r.map.delete(key(s));return b;});
  assert.equal(await r.q.workOne(),'rejected');assert.equal(r.q.read(s,{allowPrevious:true}),null);
});
test('source held offline retries later without delaying other jobs; explicit retry after bounded attempts does not duplicate output',async t=>{
  const r=await rig(t), b={...s,asset:'next'}, data=await sample(), aObj=await r.put(s,1,data);
  await r.put(b,1,data);r.q.enqueue(s);r.q.enqueue(b);
  r.read(async(path,...args)=>{if(path===aObj.path)throw new Error('temporarily unmounted');return readPrivateFile(path,...args);});
  assert.equal(await r.q.workOne(),'retry');assert.equal(await r.q.workOne(),'ready');assert.equal(r.q.read(b).revision,1);
  assert.equal(await r.q.workOne(),'idle');r.advance(p.retryMs);
  assert.equal(await r.q.workOne(),'failed');assert.equal(r.q.status(s).attempts,2);
  r.read(readPrivateFile);assert.ok(r.q.retry(s));assert.equal(r.q.retry(s),false);assert.equal(await r.q.workOne(),'ready');
  assert.equal(await r.q.workOne(),'idle');
});
test('expired worker result cannot commit over reclaimed job or consume owner bytes twice',async t=>{
  const r=await rig(t), data=await sample();await r.put(s,1,data);r.q.enqueue(s);
  let start,release;const started=new Promise(res=>start=res),hold=new Promise(res=>release=res);
  r.read(async(...a)=>{start();await hold;return readPrivateFile(...a);});
  const old=r.q.workOne();await started;
  const q2=r.open();assert.equal(await q2.workOne(),'idle');r.advance(p.leaseMs);r.read(readPrivateFile);
  assert.equal(await q2.workOne(),'ready');const good=q2.read(s);release();assert.equal(await old,'superseded');
  assert.equal(q2.status(s).attempts,2);assert.deepEqual(q2.read(s).bytes,good.bytes);
});
test('new authoritative revision fences previous worker even before lease expiration',async t=>{
  const r=await rig(t), data=await sample();await r.put(s,1,data);r.q.enqueue(s);
  let start,release;const a=new Promise(resolve=>start=resolve),b=new Promise(resolve=>release=resolve);
  r.read(async(...args)=>{start();await b;return readPrivateFile(...args);});
  const old=r.q.workOne();await a;const q2=r.open();
  await r.put(s,2,data);q2.enqueue(s);release();assert.equal(await old,'superseded');assert.equal(q2.read(s),null);
  assert.equal(await q2.workOne(),'ready');assert.equal(q2.read(s).revision,2);
});
test('size and digest checked against accepted receipts; subsequent valid asset still processes',async t=>{
  const r=await rig(t), data=await sample(),{path}=await r.put(s,1,data);r.q.enqueue(s);
  await writeFile(path,data.subarray(0,-4));assert.equal(await r.q.workOne(),'rejected');assert.equal(r.q.status(s).reason,'source-size');
  const next=await r.put(s,2,data);r.q.enqueue(s);await writeFile(next.path,Buffer.alloc(data.length));
  assert.equal(await r.q.workOne(),'rejected');assert.equal(r.q.status(s).reason,'source-mismatch');
  await r.put(s,3,data);r.q.enqueue(s);assert.equal(await r.q.workOne(),'ready');
});
test('owner byte ceilings isolate owners; replacing a rendition credits its prior bytes; profile cannot drift',async t=>{
  const data=await sample(), first=await rig(t);await first.put(s,1,data);first.q.enqueue(s);await first.q.workOne();
  const cap=first.q.read(s).bytes.length,r=await rig(t,{policy:{...p,maxOwnerBytes:cap}});
  const other={...s,owner:'second'},sameOwner={...s,invitation:'draft-b'};
  for(const x of [s,sameOwner,other]){await r.put(x,1,data);r.q.enqueue(x);}
  assert.equal(await r.q.workOne(),'ready');assert.equal(await r.q.workOne(),'failed');
  assert.equal(r.q.status(sameOwner).reason,'storage-full');assert.equal(r.q.read(sameOwner),null);
  assert.equal(await r.q.workOne(),'ready');await r.put(s,2,data);r.q.enqueue(s);
  assert.equal(await r.q.workOne(),'ready');assert.equal(r.q.read(s).revision,2);
  assert.throws(()=>new OwnerRenditions({file:join(r.dir,'queue.sqlite'),policy:p,lookup:()=>null,readSource:()=>null}),/incompatible/);
});
test('idle abandoned final lease fails visibly; malformed policy rejected before creating a ledger',async t=>{
  const r=await rig(t,{policy:{...p,maxAttempts:1}});await r.put(s,1,await sample());r.q.enqueue(s);
  assert.ok(r.q.claim());r.advance(p.leaseMs);const q=r.open();assert.equal(await q.workOne(),'idle');
  assert.equal(q.status(s).reason,'attempts-exhausted');
  assert.throws(()=>new OwnerRenditions({file:join(r.dir,'invalid.sqlite'),policy:{},lookup:null,readSource:null}),/missing rendition policy/);
});

test('real application schema -> authorized receipt -> private object -> rendition, without mutating app state or publishing',async t=>{
  const { DatabaseSync }=await import('node:sqlite');
  const { readFile }=await import('node:fs/promises');
  const { openOwnerMediaSource }=await import('../tools/owner-renditions/application-source.mjs');
  const dir=await mkdtemp(join(tmpdir(),'shv-rendition-source-test-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'app.sqlite'), db=new DatabaseSync(file);t.after(()=>db.close());
  db.exec(await readFile(new URL('../workers/application/migrations/0002_invitations.sql',import.meta.url),'utf8'));
  const data=await sample(), key='owned/'+s.invitation+'/'+s.asset+'.jpg', obj=join(dir,'immutable');
  await writeFile(obj,data);
  db.prepare('INSERT INTO invitations VALUES(?,?,?,?,?,?,?,?)')
    .run(s.invitation,s.owner,'public-fixture','naadu','{}',1,1,1);
  db.prepare('INSERT INTO media VALUES(?,?,?,?,?,?,?,?,?)').run(s.asset,s.invitation,key,'image/jpeg',data.length,64,32,hash(data),1);
  const seen=[];
  const src=openOwnerMediaSource({applicationDb:file,readPrivateObject:(k,...rest)=>{seen.push(k);assert.equal(k,key);
    return readPrivateFile(obj,...rest);}});t.after(()=>src.close());
  const q=new OwnerRenditions({file:join(dir,'derived.sqlite'),policy:p,...src});
  t.after(()=>q.close());assert.equal(q.enqueue({...s,owner:'unrelated'}),'not-available');assert.deepEqual(seen,[]);
  assert.equal(q.enqueue(s),'queued');assert.equal(await q.workOne(),'ready');assert.deepEqual(seen,[key]);
  assert.equal(q.read(s).width,8);assert.equal(db.prepare('SELECT sha256 FROM media').get().sha256,hash(data));
  assert.equal(db.prepare('SELECT COUNT(*) n FROM revisions').get().n,0);
  db.prepare('UPDATE invitations SET owner_id=? WHERE id=?').run('transferred',s.invitation);
  assert.equal(q.read(s,{allowPrevious:true}),null);assert.equal(q.read({...s,owner:'transferred'}),null);
});

test('corrupted stored derived rendition is unavailable, including private previous fallback, without mutating source',async t=>{
  const r=await rig(t), data=await sample();
  const source=await r.put(s,1,data);r.q.enqueue(s);assert.equal(await r.q.workOne(),'ready');
  const good=r.q.read(s);assert.ok(good);assert.equal(hash(good.bytes),good.hash);
  const damaged=Buffer.from(good.bytes);damaged[damaged.length-1]^=127;
  r.q.db.prepare('UPDATE job SET good=? WHERE owner=? AND invitation=? AND asset=?')
    .run(damaged,s.owner,s.invitation,s.asset);
  assert.equal(r.q.read(s),null);
  assert.equal(r.q.read(s,{allowPrevious:true}),null);
  assert.equal((await stat(source.path)).size,data.length);
  // A new authoritative immutable receipt still generates a valid fresh result.
  await r.put(s,2,data);assert.equal(r.q.enqueue(s),'queued');
  assert.equal(r.q.read(s,{allowPrevious:true}),null);
  assert.equal(await r.q.workOne(),'ready');const fresh=r.q.read(s);
  assert.equal(fresh.revision,2);assert.equal(hash(fresh.bytes),fresh.hash);
});

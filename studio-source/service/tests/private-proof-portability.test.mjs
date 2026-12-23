import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const hash = input => createHash('sha256').update(Buffer.from(input)).digest('hex');
const origin = 'https://studio-proof-portability.fixture.invalid';
const primary = 'primary', mirror = 'mirror';
const accountA = 'fixture-owner-a', accountB = 'fixture-owner-b';
const grants = Object.fromEntries(['a','b','expired'].map((k,i) => [k, 'ps1_'+String(i+1).repeat(64)]));
const scope = (k,id) => '/api/studios/studio-'+k+'/galleries/gallery-'+k+'/'+id;
const recipient = id => '/api/review/proofs/'+id;
const proofType = 'image/png';
const cache = 'private, no-store';
const fixtureObjects = new Map([
  ['proofs/fixture-a',Buffer.from('fixture bytes for studio A')],
  ['proofs/fixture-b',Buffer.from('fixture bytes for studio B')],
  ['proofs/fixture-b2',Buffer.from('fixture bytes visible in studio B only')],
]);

// Test harness only: no runtime selector, no customer input, production routing or network.
const entry = `
  import {createPhotoStudioWorker} from './worker.mjs';
  const accounts = new Set(['fixture-owner-a','fixture-owner-b']);
  const worker = createPhotoStudioWorker({
    resolveIdentity: async request => {
      const subject=request.headers.get('x-fixture-subject');
      return accounts.has(subject)?{subject,teamAdmin:false}:null;
    }
  });
  export default { async fetch(request,env) {
    const bucket=request.headers.get('x-fixture-store')==='mirror'?env.MIRROR:env.PRIMARY;
    let reads=0;
    const res=await worker.fetch(request,{DB:env.DB,PROOFS:{async get(key){reads++;return bucket.get(key);}}});
    const headers=new Headers(res.headers);
    headers.set('x-fixture-reads',String(reads));
    return new Response(res.body,{status:res.status,headers});
  }};
`;

// Only the columns required by the existing read/revoke queries. This test does
// not apply a project migration, export a private database or test schema conversion.
const fixtureTables = [
  'CREATE TABLE photo_studios(id TEXT PRIMARY KEY)',
  'CREATE TABLE photo_studio_memberships(studio_id TEXT,subject TEXT,active INTEGER,PRIMARY KEY(studio_id,subject))',
  'CREATE TABLE photo_galleries(id TEXT PRIMARY KEY,studio_id TEXT,name TEXT,project_id TEXT,created_at TEXT)',
  'CREATE TABLE photo_gallery_revisions(studio_id TEXT,gallery_id TEXT,version INT,items_json TEXT,PRIMARY KEY(studio_id,gallery_id,version))',
  'CREATE TABLE photo_review_grants(id TEXT PRIMARY KEY,token_digest TEXT UNIQUE,studio_id TEXT,gallery_id TEXT,version INT,role TEXT,created_by TEXT,expires_at INT,revoked INT)',
  'CREATE TABLE photo_proofs(studio_id TEXT,gallery_id TEXT,asset_id TEXT,storage_key TEXT UNIQUE,byte_size INT,PRIMARY KEY(studio_id,gallery_id,asset_id))',
];

async function seedFixture(db) {
  await db.batch(fixtureTables.map(q=>db.prepare(q)));
  const q=(sql,...args)=>db.prepare(sql).bind(...args);
  await db.batch([
    q('INSERT INTO photo_studios VALUES (?),(?)','studio-a','studio-b'),
    q('INSERT INTO photo_studio_memberships VALUES (?,?,1),(?,?,1)','studio-a',accountA,'studio-b',accountB),
    q('INSERT INTO photo_galleries VALUES (?,?,?,?,?),(?,?,?,?,?)',
      'gallery-a','studio-a','Gallery A','project-a','fixture',
      'gallery-b','studio-b','Gallery B','project-b','fixture'),
    ...['a','b'].map(id=>q('INSERT INTO photo_gallery_revisions VALUES (?,?,1,?)',
      'studio-'+id,'gallery-'+id,JSON.stringify((id==='a'?['same-id']:['same-id','only-b']).map(assetId=>({assetId}))))),
    ...[['a',accountA,'a',3600],['b',accountB,'b',3600],['a',accountA,'expired',-1]]
     .map(([st,actor,j,ttl])=>q('INSERT INTO photo_review_grants VALUES (?,?,?,?,1,\'family\',?,unixepoch()+?,0)',
        'grant-'+j,hash(grants[j]),'studio-'+st,'gallery-'+st,actor,ttl)),
    ...[['a','same-id','fixture-a'],['b','same-id','fixture-b'],['b','only-b','fixture-b2']]
     .map(([st,asset,id])=>q('INSERT INTO photo_proofs VALUES (?,?,?,?,?)',
       'studio-'+st,'gallery-'+st,asset,'proofs/'+id,fixtureObjects.get('proofs/'+id).length))
  ]);
}

async function audit(expected, bucket) {
  const errors=[];
  const {objects,truncated}=await bucket.list();
  assert.equal(truncated,false,'fixture assumes a single page only');
  for (const obj of objects) if(!expected.has(obj.key)) errors.push('extra '+obj.key);
  for (const [key, bytes] of expected) {
    const obj=await bucket.get(key);
    if(!obj) {errors.push('missing '+key);continue;}
    if(obj.size!==bytes.length || hash(await obj.arrayBuffer())!==hash(bytes)) errors.push('bytes '+key);
    if(obj.httpMetadata?.contentType!==proofType || obj.httpMetadata?.cacheControl!==cache) errors.push('metadata '+key);
  }
  return errors;
}

test('LP-59 protected proof reads: shadow parity, no-go on content/metadata drift, and no revival of revoked access on a read rollback', {timeout:25000},async t=>{
  const outgoing=[];
  const modules=[{type:'ESModule',path:'fixture-entry.mjs',contents:entry},
    ...await Promise.all(['worker.mjs','review.mjs','images.mjs','recipient.mjs','desk.mjs','owner-activation.mjs'].map(async path=>({
      type:'ESModule',path,contents:await readFile(new URL('../'+path,import.meta.url),'utf8')
    })))];
  const mf=new Miniflare(convertV4MiniflareOptions({workers:[
    {name:'portability',compatibilityDate:'2026-12-01',modules,d1Databases:['DB'],r2Buckets:['PRIMARY','MIRROR'],outboundService:'p9-no-egress'},
    {name:'p9-no-egress',compatibilityDate:'2026-12-01',modules:true,
      script:'export default {fetch(request,env){return env.BLOCK.fetch(request)}};',
      serviceBindings:{BLOCK(request){outgoing.push(new URL(request.url).hostname);return new Response(null,{status:502});}}},
  ]}));
  t.after(()=>mf.dispose());
  const db=await mf.getD1Database('DB','portability');
  const source=await mf.getR2Bucket('PRIMARY','portability');
  const alternate=await mf.getR2Bucket('MIRROR','portability');
  await seedFixture(db);
  const write=(bucket,k,b,contentType=proofType)=>bucket.put(k,b,{httpMetadata:{contentType,cacheControl:cache}});
  for(const [key,bytes] of fixtureObjects) await write(source,key,bytes);
  assert.deepEqual(await audit(fixtureObjects,source),[]);
  let selected=primary;
  let scopeParityPassed=false;
  async function selectAlternate() {
    const errors=await audit(fixtureObjects,alternate);
    if(errors.length)return errors;
    if(!scopeParityPassed)return ['protected route parity not verified'];
    selected=mirror;return [];
  }
  async function req(path,{who,pass,store=selected,method='GET'}={}) {
    const headers={Origin:origin,'x-fixture-store':store};
    if(who)headers['x-fixture-subject']=who;
    if(pass)headers.Authorization='Bearer '+pass;
    const response=await mf.dispatchFetch(origin+path,{headers,method});
    const body=Buffer.from(await response.arrayBuffer());
    return {status:response.status,cache:response.headers.get('cache-control'),kind:response.headers.get('content-type'),
      reads:Number(response.headers.get('x-fixture-reads')),body};
  }

  // Deliberately block a candidate containing all three kinds of parity problems.
  await write(alternate,'proofs/fixture-a',fixtureObjects.get('proofs/fixture-a'),'text/plain');
  const altered=Buffer.from(fixtureObjects.get('proofs/fixture-b')); altered[0]^=1;
  await write(alternate,'proofs/fixture-b',altered);
  const preflight=await selectAlternate();
  assert.deepEqual(preflight,['metadata proofs/fixture-a','bytes proofs/fixture-b','missing proofs/fixture-b2']);
  assert.equal(selected,primary);
  assert.deepEqual((await req(recipient('same-id'),{pass:grants.a})).body,fixtureObjects.get('proofs/fixture-a'));

  // Restore a disposable alternate directly from actual source bytes and metadata.
  for(const [key,bytes] of fixtureObjects) {
    const obj=await source.get(key), copy=Buffer.from(await obj.arrayBuffer());
    assert.deepEqual(copy,bytes);
    await write(alternate,key,copy,obj.httpMetadata.contentType);
  }
  assert.deepEqual(await selectAlternate(),['protected route parity not verified']);
  assert.equal(selected,primary);

  const cases=[
    [scope('a','proofs/same-id'),{who:accountA},200,'proofs/fixture-a'],
    [scope('b','proofs/same-id'),{who:accountB},200,'proofs/fixture-b'],
    [scope('b','proofs/same-id'),{who:accountA},404],
    [scope('a','proofs/same-id'),{},401],
    [recipient('same-id'),{pass:grants.a},200,'proofs/fixture-a'],
    [recipient('same-id'),{pass:grants.b},200,'proofs/fixture-b'],
    [recipient('only-b'),{pass:grants.a},404],
    [recipient('same-id'),{pass:grants.expired},404],
    [recipient('same-id'),{},401],
  ];
  for(const [path,opts,status,key] of cases) {
    const a=await req(path,{...opts,store:primary});
    const b=await req(path,{...opts,store:mirror});
    assert.deepEqual(b,a);
    assert.equal(a.status,status);
    assert.equal(a.cache,cache);
    assert.equal(a.reads,status===200?1:0,'denied request must not read proof bytes');
    if (key) {assert.equal(a.kind,proofType);assert.equal(hash(a.body),hash(fixtureObjects.get(key)));}
    else assert.match(a.kind,/application\/json/);
  }

  scopeParityPassed=true;
  assert.deepEqual(await selectAlternate(),[]);
  assert.equal(selected,mirror);
  assert.equal((await req(recipient('same-id'),{pass:grants.a})).status,200);
  const revoke=await req(scope('a','grants/grant-a'),{who:accountA,method:'DELETE'});
  assert.equal(revoke.status,200);
  assert.deepEqual(JSON.parse(revoke.body),{revoked:true});
  for(const lane of [mirror,primary]) {
    selected=lane; // rollback changes reads only; the same current grant DB stays authoritative.
    const dead=await req(recipient('same-id'),{pass:grants.a});
    assert.equal(dead.status,404);
    assert.equal(dead.cache,cache);
    assert.equal(dead.reads,0);
    assert.equal((await req(scope('a','proofs/same-id'),{who:accountA})).status,200);
    assert.deepEqual((await req(recipient('same-id'),{pass:grants.b})).body,fixtureObjects.get('proofs/fixture-b'));
  }
  assert.deepEqual(await audit(fixtureObjects,source),[]);
  assert.deepEqual(await audit(fixtureObjects,alternate),[]);
  assert.deepEqual(outgoing,[]);
});

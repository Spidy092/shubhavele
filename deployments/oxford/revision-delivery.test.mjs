import test from 'node:test';import assert from 'node:assert/strict';import{readFileSync}from'node:fs';import{createHash}from'node:crypto'
import old from './grant-previous.mjs';import fresh from './grant-revision.mjs';import dual from './dual-delivery-two-generations.mjs';
import {stageRevision,switchRevision} from './revision-transaction.mjs';
import oldDual from './delivery-dual.mjs';
const bases=['https://shubhavele.life/i/'+old.id+'/','https://oxford-crescendo-2027.shubhavele.life/']
const live='live/'+old.id+'/index.html',oldRoot=new URL('./generation-2-release/',import.meta.url),newRoot=new URL('./release/',import.meta.url)
const sha=b=>createHash('sha256').update(b instanceof ArrayBuffer?new Uint8Array(b):b).digest('hex')
const read=(root,file)=>readFileSync(new URL(file,root))
const exactBytes=b=>Uint8Array.from(b).buffer
class Bucket{
 #data=new Map;writes=0; beforePut=null;
 async get(key){return this.#data.get(key)||null}
 async head(key){return this.get(key)}
 async put(key,data,options){
  if(this.beforePut)await this.beforePut(key,options)
  const current=this.#data.get(key),cond=options.onlyIf
  if(cond?.etagDoesNotMatch==='*'&&current)return null;
  if(cond?.etagMatches!==undefined&&current?.etag!==cond.etagMatches)return null
  const copy=exactBytes(new Uint8Array(data));const etag=sha(copy)
  const row={etag,customMetadata:structuredClone(options.customMetadata),arrayBuffer:async()=>copy.slice(0)}
  this.writes++;this.#data.set(key,row);return row
 }
 replace(key,record){this.#data.set(key,record)}
}
const m=(g,kind)=>({release:g.release,publicId:g.id,generation:String(g.generation),sponsor:g.sponsor,type:g.type,kind})
async function fixture(){
 const env={PUBLISHED_HTML:new Bucket,ASSETS_R2:new Bucket}
 for(const f of Object.keys(old.files)){
  const b=exactBytes(read(oldRoot,f))
  if(f==='index.html'){await env.PUBLISHED_HTML.put(live,b,{customMetadata:m(old,'live')});await env.PUBLISHED_HTML.put('history/'+old.id+'/'+old.release+'/index.html',b,{customMetadata:m(old,'history')})}
  else await env.ASSETS_R2.put('builds/'+old.release+'/'+f,b,{customMetadata:m(old,'asset')})
 }
 return env
}
async function both(env,g,root){
 for(const base of bases)for(const f of Object.keys(g.files)){
  const url=base+(f==='index.html'?'':f)
  const r=await dual.fetch(new Request(url),env);assert.equal(r.status,200,f);assert.equal(r.headers.get('Content-Type'),g.files[f].mime);assert.equal(sha(await r.arrayBuffer()),g.files[f].sha);assert.equal(g.files[f].sha,sha(read(root,f)))
 }
}
test('source delta only HTML, JS and CSS, old audio code unchanged',()=>{
 const changed=Object.keys(old.files).filter(f=>old.files[f].sha!==fresh.files[f].sha);assert.deepEqual(changed,['index.html','story.js','style.css'])
 const before=read(oldRoot,'story.js').toString(),after=read(newRoot,'story.js').toString();assert.equal(before.slice(before.indexOf('function tone('),before.indexOf('sound.onclick=')),after.slice(after.indexOf('function tone('),after.indexOf('sound.onclick=')));
 assert(read(newRoot,'index.html').toString().includes('name="oxford-release-generation" content="3"'));assert.notEqual(old.files['index.html'].sha,fresh.files['index.html'].sha,'distinct immutable pointer bytes per generation');assert(!read(newRoot,'index.html').toString().includes('Save the date'));assert(!after.includes('Save the date'));assert(after.includes('♥ Oxford'));assert(after.includes('Create a souvenir'))
});
test('old delivery still serves every previous file; staging does not flip; activate once; rollback both exact origins',async()=>{
 const env=await fixture();await both(env,old,oldRoot);
 for(const base of bases){const a=await oldDual.fetch(new Request(base),env),b=await dual.fetch(new Request(base),env);assert.equal(a.status,b.status);assert.deepEqual([...a.headers],[...b.headers]);assert.equal(sha(await a.arrayBuffer()),sha(await b.arrayBuffer()))}
 const before=await env.PUBLISHED_HTML.get(live);assert.equal(await stageRevision(env,async f=>exactBytes(read(newRoot,f))),fresh.release);assert.equal((await env.PUBLISHED_HTML.get(live)).etag,before.etag);await both(env,old,oldRoot);
 assert.equal(await switchRevision(env,'forward',before.etag),fresh.release);await both(env,fresh,newRoot);
 const next=await env.PUBLISHED_HTML.get(live);assert.notEqual(next.etag,before.etag);await assert.rejects(switchRevision(env,'forward',before.etag));
 assert.equal(await switchRevision(env,'rollback',next.etag),old.release);await both(env,old,oldRoot);
});
test('missing candidate staging, tamper and stale pointer deny switching',async()=>{
 const env=await fixture(),before=await env.PUBLISHED_HTML.get(live);
 await assert.rejects(switchRevision(env,'forward',before.etag));
 await assert.rejects(stageRevision(env,async f=>f==='story.js'?new ArrayBuffer(0):exactBytes(read(newRoot,f))));
 assert.equal((await env.PUBLISHED_HTML.get(live)).etag,before.etag);
 await stageRevision(env,async f=>exactBytes(read(newRoot,f)));
 await assert.rejects(switchRevision(env,'forward','wrong-etag'));
 assert.equal((await env.PUBLISHED_HTML.get(live)).etag,before.etag);
 const key='builds/'+fresh.release+'/story.js',obj=await env.ASSETS_R2.get(key);env.ASSETS_R2.replace(key,{...obj,arrayBuffer:async()=>new ArrayBuffer(0)});
 await assert.rejects(switchRevision(env,'forward',before.etag));assert.equal((await env.PUBLISHED_HTML.get(live)).etag,before.etag)
});
test('concurrent transition and wrong metadata fail closed; other host and paths denied',async()=>{
 const env=await fixture(),before=await env.PUBLISHED_HTML.get(live);await stageRevision(env,async f=>exactBytes(read(newRoot,f)));
 const results=await Promise.allSettled([switchRevision(env,'forward',before.etag),switchRevision(env,'forward',before.etag)]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.filter(r=>r.status==='rejected').length,1)
 for(const u of ['https://unrelated.shubhavele.life/','https://oxford-crescendo-2027.shubhavele.life/api/auth/','https://oxford-crescendo-2027.shubhavele.life/index.html'])assert.equal((await dual.fetch(new Request(u),env)).status,404)
 const row=await env.PUBLISHED_HTML.get(live);env.PUBLISHED_HTML.replace(live,{...row,customMetadata:{...row.customMetadata,generation:'9'}});for(const base of bases)assert.equal((await dual.fetch(new Request(base),env)).status,404);
});

test('damaged old immutable asset prevents staging or pointer change',async()=>{
 const env=await fixture(),before=await env.PUBLISHED_HTML.get(live);
 const key='builds/'+old.release+'/story.js',obj=await env.ASSETS_R2.get(key);
 env.ASSETS_R2.replace(key,{...obj,arrayBuffer:async()=>new ArrayBuffer(0)});
 const assetWrites=env.ASSETS_R2.writes,htmlWrites=env.PUBLISHED_HTML.writes;
 await assert.rejects(stageRevision(env,async f=>exactBytes(read(newRoot,f))),/hash mismatch/);
 assert.equal(env.ASSETS_R2.writes,assetWrites);assert.equal(env.PUBLISHED_HTML.writes,htmlWrites);
 assert.equal((await env.PUBLISHED_HTML.get(live)).etag,before.etag);
});

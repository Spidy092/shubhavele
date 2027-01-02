import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync,statSync} from 'node:fs'
import {createHash} from 'node:crypto'
import prior from './grant-previous.mjs'
import next from './grant-revision.mjs'
import oldApex from './delivery-two-generations.mjs'
import oldDual from './dual-delivery-two-generations.mjs'
import apex from './delivery-static-approved.mjs'
import dual from './dual-delivery-static-approved.mjs'
import {staticGuestConfig} from './static-guest-candidate.mjs'

const origin='https://shubhavele.life/i/'+prior.id+'/',sub='https://oxford-crescendo-2027.shubhavele.life/'
const live='live/'+prior.id+'/index.html'
const sha=b=>createHash('sha256').update(new Uint8Array(b)).digest('hex')
const read=(folder,f)=>Uint8Array.from(readFileSync(new URL(folder+'/'+f,import.meta.url))).buffer
const expiry=()=>String(Date.now()+3600000)
const meta=(g,expiresAt=expiry())=>({release:g.release,publicId:g.id,generation:String(g.generation),sponsor:g.sponsor,type:g.type,kind:'live',expiresAt})
function fixture(grant=prior){
 const folder=grant===prior?'generation-3-release':'release'
 let pointer={bytes:read(folder,'index.html'),customMetadata:meta(grant),etag:grant.files['index.html'].sha}
 let sourceCalls=[],r2Calls=[],sourceHook=null,readHook=null
 const copy=()=>pointer?{etag:pointer.etag,customMetadata:structuredClone(pointer.customMetadata),arrayBuffer:async()=>pointer.bytes.slice(0)}:null
 const env={
  PUBLISHED_HTML:{get:async key=>{assert.equal(key,live);r2Calls.push(['get',key]);return copy()},head:async key=>{assert.equal(key,live);r2Calls.push(['head',key]);return copy()},put(){assert.fail('unexpected R2 pointer write')}},
  ASSETS_R2:{get:async key=>{
   r2Calls.push(['get-asset',key]);const parts=key.split('/')
   assert.equal(parts[0],'builds');assert.equal(parts[1],grant.release);assert.equal(parts.length,3)
   if(!Object.hasOwn(grant.files,parts[2]))return null
   const bytes=read(folder,parts[2]);return {arrayBuffer:async()=>bytes}
  },put(){assert.fail('unexpected R2 asset write')}},
  SOURCE:{fetch:async request=>{
   sourceCalls.push({url:request.url,method:request.method,headers:[...request.headers]})
   if(sourceHook)return sourceHook(request)
   const name=new URL(request.url).pathname.slice(1)
   if(!Object.hasOwn(next.files,name))return new Response(null,{status:404})
   return new Response(read('release',name))
  }}
 }
 return {env,sourceCalls,r2Calls,readPointer:()=>pointer,setPointer:p=>{pointer=p},hook:h=>{sourceHook=h}}
}
const headers=r=>[...r.headers]
const handlerByBase=base=>base===origin?apex:dual
const canonicalByBase=base=>base===origin?oldApex:oldDual

test('immutable approved package fits free static limits and both exact existing version configurations',()=>{
 const files=readdirSync(new URL('./release/',import.meta.url)).sort()
 assert.deepEqual(files,Object.keys(next.files).sort());assert.equal(files.length,23)
 for(const file of files){
  const path=new URL('release/'+file,import.meta.url)
  assert.ok(statSync(path).size<=25*1024*1024);assert.equal(sha(read('release',file)),next.files[file].sha)
 }
 assert.deepEqual(Object.keys(prior.files).filter(f=>prior.files[f].sha!==next.files[f].sha),['index.html'])
 assert.deepEqual(Object.keys(next.files).filter(f=>!Object.hasOwn(prior.files,f)),['og-social.jpeg'])
 for(const i of [0,1]){
  const c=staticGuestConfig(i,'shubhavele-oxford-published-html','shubhavele-oxford-assets')
  assert.equal(c.name,['shubhavele-oxford-delivery','shubhavele-oxford-subdomain-delivery'][i]);assert.equal(c.main,['delivery-static-approved.mjs','dual-delivery-static-approved.mjs'][i])
  assert.equal(c.workers_dev,false);assert.equal(c.preview_urls,false);assert.equal(c.routes,undefined);assert.equal(c.triggers,undefined)
  assert.deepEqual(c.assets,{directory:'./release',binding:'SOURCE',base_path:'/',run_worker_first:true,html_handling:'none',not_found_handling:'none'})
  assert.equal(c.r2_buckets.length,2)
 }
 assert.throws(()=>staticGuestConfig(2,'shubhavele-oxford-published-html','shubhavele-oxford-assets'));assert.throws(()=>staticGuestConfig(0,'other','shubhavele-oxford-assets'))
})
test('both guest URLs serve every exact gen4 asset and canonical response headers without pointer or R2 asset writes/reads',async()=>{
 const f=fixture(),baseline=fixture(next)
 for(const base of [origin,sub]){
  for(const [file,def] of Object.entries(next.files)){
   const url=base+(file==='index.html'?'':file)
   const r=await handlerByBase(base).fetch(new Request(url),f.env),b=await canonicalByBase(base).fetch(new Request(url),baseline.env)
   assert.equal(r.status,200,file);assert.equal(b.status,200,file)
   assert.deepEqual(headers(r),headers(b),file);assert.equal(sha(await r.arrayBuffer()),def.sha,file)
  }
 }
 assert.equal(f.readPointer().customMetadata.generation,'3');assert.equal(f.readPointer().etag,prior.files['index.html'].sha)
 assert.equal(f.r2Calls.filter(([action])=>action==='get-asset').length,0)
 assert.equal(f.sourceCalls.length,46)
 const html=Buffer.from(await(await apex.fetch(new Request(origin),f.env)).arrayBuffer()).toString()
 assert.ok(html.includes('oxford-release-generation" content="4"'))
 assert.ok(html.includes('property="og:image" content="'+origin+'og-social.jpeg"'))
 assert.ok(html.includes('<link rel="icon" type="image/jpeg" href="crest.jpeg">'))
})
test('HEAD, ETag, exact host/path and method restrictions unchanged; no client headers reach SOURCE',async()=>{
 const f=fixture(),b=fixture(next)
 for(const base of [origin,sub])for(const file of ['','og-social.jpeg','crest.jpeg','crescendo.ics']){
  const url=base+file,resource=file||'index.html',etag='"'+next.files[resource].sha+'"'
  for(const [method,cond] of [['HEAD',undefined],['GET',etag],['HEAD',etag]]){
   const h=cond?{'If-None-Match':cond}:{}
   const r=await handlerByBase(base).fetch(new Request(url,{method,headers:h}),f.env)
   const canonical=await canonicalByBase(base).fetch(new Request(url,{method,headers:h}),b.env)
   assert.equal(r.status,canonical.status);assert.deepEqual(headers(r),headers(canonical));assert.equal((await r.arrayBuffer()).byteLength,0)
  }
 }
 for(const [handler,url,method,status] of [
  [apex,'https://shubhavele.life/app/','GET',404],
  [apex,sub,'GET',404],
  [dual,'https://other.shubhavele.life/','GET',404],
  [dual,sub+'index.html','GET',404],
  [dual,sub+'api/auth/','GET',404],
  [dual,sub+'%73tory.js','GET',404],
  [dual,sub+'../unknown','GET',404],
  [dual,sub,'POST',405],
  [apex,origin+'story.js','PUT',405],
  [apex,origin+'unknown.json','GET',404]
 ]){
  const before=f.sourceCalls.length
  assert.equal((await handler.fetch(new Request(url,{method}),f.env)).status,status)
  assert.equal(f.sourceCalls.length,before)
 }
 const r=await apex.fetch(new Request(origin+'story.js?tracking=one',{headers:{Cookie:'sample=1',Authorization:'Bearer sample','If-None-Match':'"bad"','Range':'bytes=0-2'}}),f.env)
 assert.equal(r.status,200);assert.deepEqual(f.sourceCalls.at(-1),{url:'https://assets.local/story.js',method:'GET',headers:[]})
})
test('withdrawal, expired/invalid/unknown pointer and metadata-only change during source read fail closed',async()=>{
 for(const kind of ['missing','expired','bad-time','wrong-id','unknown-generation','unexpected-meta','bad-hash','during-expiry','during-takedown','during-metadata']){
  const f=fixture(),p=f.readPointer()
  if(kind==='missing')f.setPointer(null)
  if(kind==='expired')p.customMetadata.expiresAt='0'
  if(kind==='bad-time')p.customMetadata.expiresAt='Infinity'
  if(kind==='wrong-id')p.customMetadata.publicId='other'
  if(kind==='unknown-generation')p.customMetadata.generation='5'
  if(kind==='unexpected-meta')p.customMetadata.suspended='true'
  if(kind==='bad-hash')p.bytes=new ArrayBuffer(0)
  if(kind.startsWith('during'))f.hook(req=>{
   if(kind==='during-expiry')p.customMetadata.expiresAt='0'
   if(kind==='during-takedown')f.setPointer(null)
   if(kind==='during-metadata')p.customMetadata.expiresAt=String(Number(p.customMetadata.expiresAt)+3600000)
   return new Response(read('release',new URL(req.url).pathname.slice(1)))
  })
  const r=await apex.fetch(new Request(origin+'og-social.jpeg'),f.env)
  assert.equal(r.status,kind==='bad-hash'?503:404,kind);assert.equal((await r.arrayBuffer()).byteLength,0)
 }
 for(const kind of ['missing','wrong-bytes']){
  const f=fixture();f.hook(()=>kind==='missing'?new Response(null,{status:404}):new Response(new Uint8Array([1,2,3])))
  assert.equal((await dual.fetch(new Request(sub+'og-social.jpeg'),f.env)).status,503)
 }
})
test('genuine gen4 R2 pointer uses canonical assets through the strict shared final guard; prior-version rollback remains compatible',async()=>{
 const f=fixture(next)
 for(const base of [origin,sub]){
  const r=await handlerByBase(base).fetch(new Request(base),f.env)
  const b=await canonicalByBase(base).fetch(new Request(base),f.env)
  assert.equal(r.status,200);assert.deepEqual(headers(r),headers(b));assert.equal(sha(await r.arrayBuffer()),next.files['index.html'].sha)
 }
 assert.equal(f.sourceCalls.length,0)
 const old=fixture()
 // Apex-first static cutover: old subdomain HTML still requests old shared
 // assets which are byte-identical in the new apex. Reverse order rollback.
 const oldSub=await oldDual.fetch(new Request(sub),old.env)
 assert.equal(oldSub.status,200);assert.equal(sha(await oldSub.arrayBuffer()),prior.files['index.html'].sha)
 for(const file of Object.keys(prior.files).filter(f=>f!=='index.html')){
  const x=await apex.fetch(new Request(origin+file),old.env)
  assert.equal(x.status,200);assert.equal(sha(await x.arrayBuffer()),prior.files[file].sha)
 }
})

test('genuine gen4 pointer cannot bypass final metadata/expiry/ETag gate after canonical asset read',async()=>{
 for(const kind of ['suspended','changed-expiry','changed-etag','withdrawn','corrupt-asset']){
  const f=fixture(next),p=f.readPointer()
  const original=f.env.ASSETS_R2.get
  f.env.ASSETS_R2.get=async key=>{
   const obj=await original(key)
   if(kind==='suspended')p.customMetadata.suspended='true'
   if(kind==='changed-expiry')p.customMetadata.expiresAt=String(Number(p.customMetadata.expiresAt)+3600000)
   if(kind==='changed-etag')p.etag='0'.repeat(64)
   if(kind==='withdrawn')f.setPointer(null)
   if(kind==='corrupt-asset')return {arrayBuffer:async()=>new ArrayBuffer(0)}
   return obj
  }
  const r=await dual.fetch(new Request(sub+'og-social.jpeg'),f.env)
  assert.equal(r.status,kind==='corrupt-asset'?503:404,kind);assert.equal(f.sourceCalls.length,0)
 }
})

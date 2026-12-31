import test from 'node:test';import assert from 'node:assert/strict';import{readFileSync}from'node:fs';import{createHash}from'node:crypto'
import old from './grant-previous.mjs';import fresh from './grant-revision.mjs';import handler,{executeApprovedRevision} from './scheduled-revision.mjs'
import dual from './dual-delivery-two-generations.mjs'
const bases=['https://shubhavele.life/i/'+old.id+'/','https://oxford-crescendo-2027.shubhavele.life/']
const live='live/'+old.id+'/index.html',oldRoot=new URL('./generation-3-release/',import.meta.url),newRoot=new URL('./release/',import.meta.url)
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

const setup=async()=>{
 const env=await fixture()
 env.SOURCE={async fetch(request){const file=new URL(request.url).pathname.slice(1);if(!Object.hasOwn(fresh.files,file))return new Response(null,{status:404});return new Response(exactBytes(read(newRoot,file)))}}
 return env
}
const when=()=>Math.floor(Date.now()/60000)*60000
const cronFor=t=>{const d=new Date(t);return d.getUTCMinutes()+' '+d.getUTCHours()+' '+d.getUTCDate()+' '+(d.getUTCMonth()+1)+' *'}
const run=(env,operation,scheduledTime=when(),eventTime=scheduledTime,cron=cronFor(scheduledTime))=>executeApprovedRevision({scheduledTime:eventTime,cron},env,{operation,scheduledTime})
test('default fetch always 404, inactive default schedule leaves pointer unchanged',async()=>{
 const env=await setup(),before=await env.PUBLISHED_HTML.get(live),writes=env.PUBLISHED_HTML.writes+env.ASSETS_R2.writes
 assert.equal(handler.fetch(new Request('https://example.test/',{method:'POST'})).status,404)
 await handler.scheduled({scheduledTime:when()},env)
 assert.equal(env.PUBLISHED_HTML.writes+env.ASSETS_R2.writes,writes)
 assert.equal((await env.PUBLISHED_HTML.get(live)).etag,before.etag)
})
test('forward approved minute only, all assets valid; repeat makes no writes; rollback next approval only',async()=>{
 const env=await setup(),before=await env.PUBLISHED_HTML.get(live)
 before.customMetadata.expiresAt=String(Date.now()+3600000)
 const writes=env.PUBLISHED_HTML.writes+env.ASSETS_R2.writes
 assert.equal(await run(env,'forward',when(),when()+60000),'inactive')
 assert.equal(await run(env,'forward',when()-3600000),'inactive')
 assert.equal(env.PUBLISHED_HTML.writes+env.ASSETS_R2.writes,writes)
 assert.equal(await run(env,'forward'),'published generation 4')
 await both(env,fresh,newRoot)
 assert.equal((await env.PUBLISHED_HTML.get(live)).customMetadata.expiresAt,before.customMetadata.expiresAt)
 const promotedWrites=env.PUBLISHED_HTML.writes+env.ASSETS_R2.writes
 assert.equal(await run(env,'forward'),'already complete')
 assert.equal(env.PUBLISHED_HTML.writes+env.ASSETS_R2.writes,promotedWrites)
 assert.equal(await run(env,'rollback',when()-60000,when()),'inactive')
 assert.equal(await run(env,'rollback'),'restored generation 3')
 await both(env,old,oldRoot)
 assert.equal((await env.PUBLISHED_HTML.get(live)).customMetadata.expiresAt,before.customMetadata.expiresAt)
 assert.equal(await run(env,'rollback'),'already complete')
})
test('unknown identity, tampered historic asset and invalid expiry refuse all pointer writes',async()=>{
 for(const mode of ['identity','asset','expiry']){
  const env=await setup(),before=await env.PUBLISHED_HTML.get(live)
  if(mode==='identity')before.customMetadata.publicId='unexpected'
  if(mode==='expiry')before.customMetadata.expiresAt='0'
  if(mode==='asset'){
   const key='builds/'+old.release+'/story.js',obj=await env.ASSETS_R2.get(key)
   env.ASSETS_R2.replace(key,{...obj,arrayBuffer:async()=>new ArrayBuffer(0)})
  }
  const writes=env.PUBLISHED_HTML.writes
  await assert.rejects(run(env,'forward'))
  assert.equal(env.PUBLISHED_HTML.writes,writes)
 }
})
test('missing approved source stops before switch; already promoted state is verified not trusted by release alone',async()=>{
 const env=await setup(),before=await env.PUBLISHED_HTML.get(live)
 env.SOURCE={fetch:async()=>new Response(null,{status:404})}
 await assert.rejects(run(env,'forward'))
 assert.equal((await env.PUBLISHED_HTML.get(live)).etag,before.etag)
 const env2=await setup()
 await run(env2,'forward')
 const active=await env2.PUBLISHED_HTML.get(live)
 active.customMetadata.sponsor='wrong'
 const writes=env2.PUBLISHED_HTML.writes
 await assert.rejects(run(env2,'forward'))
 assert.equal(env2.PUBLISHED_HTML.writes,writes)
})

test('same approved cron with 25s scheduler jitter publishes; wrong cron, adjacent minute, and closed window never write',async()=>{
 const env=await setup(),intended=when()-60000,before=env.PUBLISHED_HTML.writes+env.ASSETS_R2.writes
 assert.equal(await run(env,'forward',intended,intended+25000,'* * * * *'),'inactive')
 assert.equal(await run(env,'forward',intended,intended-1),'inactive')
 assert.equal(await run(env,'forward',intended,intended+60000),'inactive')
 assert.equal(await run(env,'forward',when()-3600000,when()-3600000+25000),'inactive')
 assert.equal(env.PUBLISHED_HTML.writes+env.ASSETS_R2.writes,before)
 assert.equal(await run(env,'forward',intended,intended+25000),'published generation 4')
 await both(env,fresh,newRoot)
 const after=env.PUBLISHED_HTML.writes+env.ASSETS_R2.writes
 assert.equal(await run(env,'forward',intended,intended+59000),'already complete')
 assert.equal(env.PUBLISHED_HTML.writes+env.ASSETS_R2.writes,after)
})

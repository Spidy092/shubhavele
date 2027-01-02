// Version-pinned static Oxford generation 4 candidate. This is not a pointer
// publication: the actual existing gen3 R2 live row is read-only entitlement
// evidence. No R2 writes, no generic route or authorization, no publisher.
// A later genuine gen4 pointer uses the normal canonical R2 delivery.
import previous from './grant-previous.mjs'
import revised from './grant-revision.mjs'
import {approvedApexResponse,hash,reject} from './delivery-two-generations.mjs'
const origin='https://shubhavele.life',prefix='/i/'+previous.id+'/'
const liveKey='live/'+previous.id+'/index.html'
const exactMeta=g=>({release:g.release,publicId:g.id,generation:String(g.generation),sponsor:g.sponsor,type:g.type,kind:'live'})
function eligible(meta,g){
 const expected=exactMeta(g)
 if(!meta||!Object.entries(expected).every(([k,v])=>meta[k]===v)||Object.keys(meta).some(k=>!Object.hasOwn(expected,k)&&k!=='expiresAt'))return false
 if(meta.expiresAt!==undefined&&(typeof meta.expiresAt!=='string'||!/^\d+$/.test(meta.expiresAt)||!Number.isSafeInteger(Number(meta.expiresAt))||Number(meta.expiresAt)<=Date.now()))return false
 return true
}
export default {async fetch(request,env){
 const url=new URL(request.url)
 if(url.origin!==origin||!url.pathname.startsWith(prefix))return reject(404)
 if(!['GET','HEAD'].includes(request.method))return reject(405)
 const file=url.pathname.slice(prefix.length)||'index.html'
 if(!Object.hasOwn(revised.files,file))return reject(404)
 try{
  const row=await env.PUBLISHED_HTML.get(liveKey),meta=row?.customMetadata
  const selected=eligible(meta,previous)?previous:eligible(meta,revised)?revised:null
  if(!selected||!row.etag)return reject(404)
  // Check the actual live row's approved identity, bytes and expiry even for
  // sidecars. The static release is not a new immutable R2 generation record.
  const liveBytes=await row.arrayBuffer()
  if(await hash(liveBytes)!==selected.files['index.html'].sha)return reject(503)
  let bytes
  if(selected===revised){
   // A real gen4 published row selects its canonical immutable R2 assets;
   // do not delegate to a second route that might reread changed entitlement.
   const obj=file==='index.html'?null:await env.ASSETS_R2.get('builds/'+revised.release+'/'+file)
   if(file!=='index.html'&&!obj)return reject(503)
   bytes=file==='index.html'?liveBytes:await obj.arrayBuffer()
  }else{
   // Always make a new GET for the literal manifest entry. Never propagate
   // incoming cookies, query, conditionals, Range, authorization or body.
   const src=await env.SOURCE.fetch(new Request('https://assets.local/'+file))
   if(src.status!==200||src.redirected)return reject(503)
   bytes=await src.arrayBuffer()
  }
  // Reuse exact MIME/CSP/cache/ETag/HEAD/304/download response contract.
  const response=await approvedApexResponse(request,file,bytes,revised.files[file])
  if(![200,304].includes(response.status))return response
  // Fail closed if the entitlement changed or expired while reading assets,
  // including metadata-only takedowns where the content ETag did not change.
  const final=await env.PUBLISHED_HTML.head(liveKey)
  if(!final||final.etag!==row.etag||!eligible(final.customMetadata,selected)||final.customMetadata.expiresAt!==meta.expiresAt)return reject(404)
  return response
 }catch{return reject(503)}
}}

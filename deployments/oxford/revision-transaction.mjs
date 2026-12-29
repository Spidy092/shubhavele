// Unmounted local candidate. No request handler, scheduled trigger, account credentials or deployment.
import previous from './grant-previous.mjs'
import revised from './grant-revision.mjs'
const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('')
const liveKey='live/'+previous.id+'/index.html'
const meta=(g,kind)=>({release:g.release,publicId:g.id,generation:String(g.generation),sponsor:g.sponsor,type:g.type,kind})
const hist=g=>'history/'+g.id+'/'+g.release+'/index.html'
const asset=(g,f)=>'builds/'+g.release+'/'+f
async function checked(bucket,key,g,kind,file,{live=false}={}){
 const stored=await bucket.get(key)
 if(!stored||!Object.entries(meta(g,kind)).every(([k,v])=>stored.customMetadata?.[k]===v))throw Error('Missing or mismatched approved object')
 const bytes=await stored.arrayBuffer()
 if(await hash(bytes)!==g.files[file].sha)throw Error('Approved object hash mismatch')
 if(live){
  const entries=Object.keys(stored.customMetadata)
  if(entries.some(k=>!Object.hasOwn(meta(g,'live'),k)&&k!=='expiresAt'))throw Error('Unexpected live metadata')
  if(stored.customMetadata.expiresAt!==undefined&&!(Number(stored.customMetadata.expiresAt)>Date.now()))throw Error('Inactive publication')
  if(!stored.etag)throw Error('Missing current etag')
 }
 return {stored,bytes}
}
async function stage(bucket,key,body,g,kind,file){
 if(await hash(body)!==g.files[file].sha)throw Error('Unapproved source')
 if(!await bucket.head(key))await bucket.put(key,body,{onlyIf:{etagDoesNotMatch:'*'},customMetadata:meta(g,kind),httpMetadata:{contentType:g.files[file].mime}})
 await checked(bucket,key,g,kind,file)
}
export async function stageRevision(env,readApprovedFile){
 await checked(env.PUBLISHED_HTML,liveKey,previous,'live','index.html',{live:true});
 await checked(env.PUBLISHED_HTML,hist(previous),previous,'history','index.html');
 for(const f of Object.keys(previous.files))if(f!=='index.html')await checked(env.ASSETS_R2,asset(previous,f),previous,'asset',f);
 for(const file of Object.keys(revised.files)){
  const body=await readApprovedFile(file);
  await stage(file==='index.html'?env.PUBLISHED_HTML:env.ASSETS_R2,file==='index.html'?hist(revised):asset(revised,file),body,revised,file==='index.html'?'history':'asset',file);
 }
 return revised.release;
}
export async function switchRevision(env,direction,expectedEtag){
 if(typeof expectedEtag!=='string'||!expectedEtag)throw Error('Missing observed exact etag')
 const [from,to]=direction==='forward'?[previous,revised]:direction==='rollback'?[revised,previous]:[];
 if(!from||!to)throw Error('Unsupported transition')
 const current=await checked(env.PUBLISHED_HTML,liveKey,from,'live','index.html',{live:true});
 if(current.stored.etag!==expectedEtag)throw Error('Stale active pointer')
 const target=await checked(env.PUBLISHED_HTML,hist(to),to,'history','index.html')
 for(const f of Object.keys(to.files))if(f!=='index.html')await checked(env.ASSETS_R2,asset(to,f),to,'asset',f)
 const next=meta(to,'live')
 if(current.stored.customMetadata.expiresAt!==undefined)next.expiresAt=current.stored.customMetadata.expiresAt
 const updated=await env.PUBLISHED_HTML.put(liveKey,target.bytes,{onlyIf:{etagMatches:expectedEtag},customMetadata:next,httpMetadata:{contentType:to.files['index.html'].mime}})
 if(!updated)throw Error('Concurrent publication change')
 await checked(env.PUBLISHED_HTML,liveKey,to,'live','index.html',{live:true})
 return to.release
}

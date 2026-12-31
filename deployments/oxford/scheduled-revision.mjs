import previous from './grant-previous.mjs'
import revised from './grant-revision.mjs'
import activation from './publisher-activation.mjs'
import {stageRevision,switchRevision} from './revision-transaction.mjs'

const liveKey='live/'+previous.id+'/index.html'
const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('')
const meta=(g,kind)=>({release:g.release,publicId:g.id,generation:String(g.generation),sponsor:g.sponsor,type:g.type,kind})
const history=g=>'history/'+g.id+'/'+g.release+'/index.html'
async function verify(bucket,key,g,kind,file){
 const stored=await bucket.get(key)
 const expected=meta(g,kind)
 if(!stored||!Object.entries(expected).every(([k,v])=>stored.customMetadata?.[k]===v)||await hash(await stored.arrayBuffer())!==g.files[file].sha)throw Error('Unexpected Oxford release state')
 if(kind==='live'){
  if(Object.keys(stored.customMetadata).some(k=>!Object.hasOwn(expected,k)&&k!=='expiresAt')||!stored.etag)throw Error('Unexpected live metadata')
  if(stored.customMetadata.expiresAt!==undefined&&!(Number(stored.customMetadata.expiresAt)>Date.now()))throw Error('Inactive Oxford publication')
 }
 return stored
}
async function verifyComplete(env,g){
 const row=await verify(env.PUBLISHED_HTML,liveKey,g,'live','index.html')
 await verify(env.PUBLISHED_HTML,history(g),g,'history','index.html')
 for(const file of Object.keys(g.files))if(file!=='index.html')await verify(env.ASSETS_R2,'builds/'+g.release+'/'+file,g,'asset',file)
 return row
}
export async function executeApprovedRevision(event,env,approved){
 if(!['forward','rollback'].includes(approved.operation)||!Number.isSafeInteger(approved.scheduledTime)||approved.scheduledTime%60000!==0)return 'inactive'
 // Match the exact provider cron and authorized UTC minute, allowing only sub-minute timestamp jitter.
 const d=new Date(approved.scheduledTime),cron=d.getUTCMinutes()+' '+d.getUTCHours()+' '+d.getUTCDate()+' '+(d.getUTCMonth()+1)+' *'
 if(event?.cron!==cron||!Number.isSafeInteger(event.scheduledTime)||event.scheduledTime<approved.scheduledTime||event.scheduledTime>=approved.scheduledTime+60000)return 'inactive'
 // Late recurring triggers never execute; even a delayed exact event cannot run after the short window.
 if(Date.now()<approved.scheduledTime||Date.now()>=approved.scheduledTime+5*60000)return 'inactive'
 const forward=approved.operation==='forward',from=forward?previous:revised,to=forward?revised:previous
 const current=await env.PUBLISHED_HTML.head(liveKey)
 if(current?.customMetadata?.release===to.release&&current.customMetadata.generation===String(to.generation)){
  await verifyComplete(env,to)
  return 'already complete'
 }
 const before=await verifyComplete(env,from)
 if(forward){
  await stageRevision(env,async file=>{
   const response=await env.SOURCE.fetch(new Request('https://release.invalid/'+file))
   if(!response.ok)throw Error('Missing approved Oxford source')
   return response.arrayBuffer()
  })
 }
 if(Date.now()>=approved.scheduledTime+5*60000)throw Error('Oxford approval window closed before pointer switch')
 await switchRevision(env,approved.operation,before.etag)
 await verifyComplete(env,to)
 return forward?'published generation 4':'restored generation 3'
}

export default {
 async scheduled(event,env){const outcome=await executeApprovedRevision(event,env,activation);console.log({outcome,cron:event.cron,scheduledTime:event.scheduledTime,approvedMinute:activation.scheduledTime})},
 fetch(){return new Response(null,{status:404,headers:{'Cache-Control':'no-store'}})}
}

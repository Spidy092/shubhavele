// Invoked only by the explicit trusted-main environment job. PR validation never calls this file.
import {spawnSync} from 'node:child_process'
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import prior from './grant-previous.mjs'
import next from './grant-revision.mjs'
import './verify-release.mjs'
const scope=['shubhavele-oxford-delivery','shubhavele-oxford-subdomain-delivery','shubhavele-oxford-publisher']
const bases=['https://shubhavele.life/i/oxford-crescendo-2027/','https://oxford-crescendo-2027.shubhavele.life/']
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const e=process.env
const sha=b=>createHash('sha256').update(b).digest('hex')
const pause=ms=>new Promise(r=>setTimeout(r,ms))
const folder=fileURLToPath(new URL('./',import.meta.url))
const root=fileURLToPath(new URL('../../',import.meta.url))
const allowed=['verify','publish','rollback']
const operation=e.OXFORD_OPERATION
if(!allowed.includes(operation)||e.GITHUB_EVENT_NAME!=='workflow_dispatch'||e.GITHUB_REF!=='refs/heads/main'||e.OXFORD_CD_ENABLED!=='true'||e.OXFORD_RELEASE_DIGEST!==next.release)throw Error('Trusted main Oxford dispatch and exact digest required')
if(!/^[a-f0-9]{32}$/.test(e.CLOUDFLARE_ACCOUNT_ID||'')||!e.CLOUDFLARE_API_TOKEN)throw Error('Protected Oxford environment connection missing')
const current=[e.OXFORD_APEX_VERSION,e.OXFORD_SUBDOMAIN_VERSION,e.OXFORD_PUBLISHER_VERSION]
if(!current.every(v=>uuid.test(v||'')))throw Error('All current Worker versions must be operator-specified')
if(e.OXFORD_HTML_BUCKET!=='shubhavele-oxford-published-html'||e.OXFORD_ASSET_BUCKET!=='shubhavele-oxford-assets')throw Error('Expected isolated bucket configuration missing')
async function api(worker,path,method='GET',body){
 if(!scope.includes(worker)||!['deployments','schedules'].includes(path))throw Error('Unexpected Oxford resource')
 const url='https://api.cloudflare.com/client/v4/accounts/'+e.CLOUDFLARE_ACCOUNT_ID+'/workers/scripts/'+worker+'/'+path
 const response=await fetch(url,{method,redirect:'error',headers:{Authorization:'Bearer '+e.CLOUDFLARE_API_TOKEN,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(25000)})
 const j=await response.json();if(!response.ok||j.success!==true||!j.result)throw Error('Cloudflare Oxford '+path+' operation failed: '+response.status)
 return j.result
}
async function active(worker){
 const result=await api(worker,'deployments'),v=result.deployments?.[0]?.versions
 if(!Array.isArray(v)||v.length!==1||v[0].percentage!==100||!uuid.test(v[0].version_id))throw Error('Unexpected deployment distribution on '+worker)
 return v[0].version_id
}
async function exactCurrent(worker,id){if(await active(worker)!==id)throw Error('Worker version changed: '+worker)}
async function schedules(){
 const result=await api(scope[2],'schedules');if(!Array.isArray(result.schedules))throw Error('Unexpected schedule response')
 return result.schedules.map(x=>x.cron)
}
async function setSchedules(expected,next){
 if(JSON.stringify(await schedules())!==JSON.stringify(expected))throw Error('Unexpected publisher schedule')
 await api(scope[2],'schedules','PUT',next.map(cron=>({cron})))
 if(JSON.stringify(await schedules())!==JSON.stringify(next))throw Error('Publisher schedule not confirmed')
}
async function publicGate(grant){
 for(const base of bases)for(const [name,def] of Object.entries(grant.files)){
  const url=base+(name==='index.html'?'':name)
  const r=await fetch(url,{redirect:'error',cache:'no-store',headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(15000)})
  if(r.status!==200||sha(Buffer.from(await r.arrayBuffer()))!==def.sha||!r.headers.get('content-type')?.startsWith(def.mime)||r.headers.get('etag')!=='"'+def.sha+'"')throw Error('Public Oxford hash/header mismatch '+name)
 }
}
async function awaitGate(grant,timeoutMs){
 const until=Date.now()+timeoutMs
 do{try{await publicGate(grant);return}catch{await pause(10000)}}while(Date.now()<until)
 throw Error('Oxford public postflight not confirmed')
}
function uploadConfig(worker,main,publisher=false){
 const c={name:worker,main,compatibility_date:'2025-10-01',workers_dev:false,preview_urls:false,r2_buckets:[{binding:'PUBLISHED_HTML',bucket_name:e.OXFORD_HTML_BUCKET},{binding:'ASSETS_R2',bucket_name:e.OXFORD_ASSET_BUCKET}]}
 // versions upload only: this config intentionally never applies DNS, routes, triggers or other settings.
 if(publisher)c.assets={directory:'./release',binding:'SOURCE',run_worker_first:true,html_handling:'none'}
 const path=folder+'.oxford-'+worker+'.json';writeFileSync(path,JSON.stringify(c),{mode:0o600});return path
}
const tmp=mkdtempSync(tmpdir()+'/oxford-cd-')
function upload(worker,main,publisher=false){
 const config=uploadConfig(worker,main,publisher),output=tmp+'/'+worker+'.ndjson'
 try{
  const child=spawnSync(root+'node_modules/.bin/wrangler',['versions','upload','--config',config],{cwd:folder,env:{...e,WRANGLER_OUTPUT_FILE_PATH:output,WRANGLER_SEND_METRICS:'false',WRANGLER_LOG_SANITIZE:'true'},stdio:'pipe',encoding:'utf8',timeout:180000})
  if(child.status!==0)throw Error('Oxford immutable version upload failed on '+worker)
  const matches=readFileSync(output,'utf8').trim().split('\n').map(JSON.parse).filter(x=>x.type==='version-upload'&&x.worker_name===worker&&uuid.test(x.version_id))
  if(matches.length!==1)throw Error('Oxford version receipt missing or ambiguous')
  console.log('Inactive version uploaded for '+worker+' '+matches[0].version_id)
  return matches[0].version_id
 }finally{rmSync(config,{force:true})}
}
async function activate(worker,expected,id){
 await exactCurrent(worker,expected)
 if(!uuid.test(id))throw Error('Unexpected new version ID')
 await api(worker,'deployments','POST',{strategy:'percentage',versions:[{version_id:id,percentage:100}]})
 await exactCurrent(worker,id)
 console.log('Active version verified on '+worker+' '+id+'; previous '+expected)
}
let exactCron=null,publisherVersion=null,publisherActivated=false
try{
 for(let i=0;i<scope.length;i++)await exactCurrent(scope[i],current[i])
 if((await schedules()).length!==0)throw Error('Existing Oxford publisher schedule is not inactive')
 const from=operation==='rollback'?next:prior,to=operation==='rollback'?prior:next
 await publicGate(from)
 console.log('Prior public bytes verified on both origins; previous Worker version IDs confirmed')
 if(operation==='verify'){console.log('Read-only preflight passed');process.exitCode=0}
 else{
  // Install compatible readers first while immutable prior generation still serves both origins.
  const apex=upload(scope[0],'delivery-two-generations.mjs'),sub=upload(scope[1],'dual-delivery-two-generations.mjs')
  await activate(scope[0],current[0],apex)
  await activate(scope[1],current[1],sub)
  await awaitGate(from,180000)
  await exactCurrent(scope[0],apex);await exactCurrent(scope[1],sub)
  // Fixed single UTC activation; exact publication metadata and history read by scheduled Worker before its CAS.
  const minute=Math.floor((Date.now()+20*60000)/60000)*60000
  const d=new Date(minute)
  exactCron=d.getUTCMinutes()+' '+d.getUTCHours()+' '+d.getUTCDate()+' '+(d.getUTCMonth()+1)+' *'
  writeFileSync(folder+'publisher-activation.mjs','export default Object.freeze('+JSON.stringify({operation:operation==='rollback'?'rollback':'forward',scheduledTime:minute})+')\n',{mode:0o600})
  publisherVersion=upload(scope[2],'scheduled-revision.mjs',true)
  await activate(scope[2],current[2],publisherVersion)
  publisherActivated=true
  await exactCurrent(scope[0],apex);await exactCurrent(scope[1],sub)
  await setSchedules([], [exactCron])
  console.log('Exact one-time Oxford scheduled window armed '+d.toISOString())
  await pause(Math.max(0,minute-Date.now()))
  await awaitGate(to,8*60000)
  await publicGate(to)
  console.log('Both Oxford production origins matched exact release '+to.release)
 }
}finally{
 // Never delete someone else's schedule; never restore an arbitrary version.
 if(exactCron!==null&&publisherVersion!==null&&publisherActivated){
  await exactCurrent(scope[2],publisherVersion)
  const now=await schedules()
  if(JSON.stringify(now)===JSON.stringify([exactCron]))await setSchedules([exactCron],[])
  else if(now.length!==0)throw Error('Unexpected publisher schedule: manual review required')
  await activate(scope[2],publisherVersion,current[2])
  if((await schedules()).length!==0)throw Error('Publisher schedule cleanup unverified')
 }
 rmSync(tmp,{recursive:true,force:true})
}

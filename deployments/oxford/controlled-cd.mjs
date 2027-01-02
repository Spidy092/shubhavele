import {spawnSync} from 'node:child_process'
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import prior from './grant-previous.mjs'
import next from './grant-revision.mjs'
import inactive from './publisher-activation.mjs'
import {gate,workers,fields,versionId,bindings,inventory,stageCore,publicRequestHeaders} from './stage-core.mjs'
import './verify-release.mjs'
import {proveSource} from './source-fence.mjs'
import {staticGuestConfig,staticAssetConfiguration,staticGuestTag,staticGuestMessage} from './static-guest-candidate.mjs'
const e=process.env,current=gate(e,next.release)
if(!/^[a-f0-9]{32}$/.test(e.CLOUDFLARE_ACCOUNT_ID||'')||!/^[a-f0-9]{32}$/.test(e.OXFORD_ZONE_ID||'')||!e.CLOUDFLARE_API_TOKEN||!e.GH_TOKEN)throw Error('Protected Oxford connection missing')
if(e.OXFORD_HTML_BUCKET!=='shubhavele-oxford-published-html'||e.OXFORD_ASSET_BUCKET!=='shubhavele-oxford-assets')throw Error('Isolated bucket identity not confirmed')
const folder=fileURLToPath(new URL('./',import.meta.url)),root=fileURLToPath(new URL('../../',import.meta.url))
async function json(url,token){
 const r=await fetch(url,{redirect:'error',headers:{Authorization:'Bearer '+token,Accept:'application/json'},signal:AbortSignal.timeout(25000)})
 const j=await r.json();if(!r.ok)throw Error('Read-only inventory unavailable '+r.status)
 return j
}
const gh=path=>json('https://api.github.com/repos/Spidy092/shubhavele/'+path,e.GH_TOKEN)
const sourceGate=()=>proveSource(gh,e.GITHUB_SHA)
await sourceGate()
const cf=async path=>{const j=await json('https://api.cloudflare.com/client/v4/'+path,e.CLOUDFLARE_API_TOKEN);if(j.success!==true||!j.result)throw Error('Cloudflare read-only inventory not verified');return j.result}
const scripts='accounts/'+e.CLOUDFLARE_ACCOUNT_ID+'/workers/scripts/'
const sha=b=>createHash('sha256').update(b).digest('hex')
const tmp=mkdtempSync(tmpdir()+'/oxford-stage-')
const provider={
 async inventory(){
  await sourceGate()
  const routes=await cf('zones/'+e.OXFORD_ZONE_ID+'/workers/routes')
  const domains=await cf('accounts/'+e.CLOUDFLARE_ACCOUNT_ID+'/workers/domains?zone_id='+e.OXFORD_ZONE_ID)
  inventory(routes,domains,e.OXFORD_ZONE_ID)
  for(const worker of workers){const sub=await cf(scripts+worker+'/subdomain');if(sub.enabled!==false||sub.previews_enabled!==false)throw Error('Unexpected public workers.dev or preview')}
 },
 async active(i){return versionId(await cf(scripts+workers[i]+'/deployments'))},
 async verifyVersion(i,id){bindings(await cf(scripts+workers[i]+'/versions/'+id),id,i,e.OXFORD_HTML_BUCKET,e.OXFORD_ASSET_BUCKET)},
 async verifyStaticVersion(i,id){
  if(![0,1].includes(i))throw Error('Static publisher upload forbidden')
  bindings(await cf(scripts+workers[i]+'/versions/'+id),id,i,e.OXFORD_HTML_BUCKET,e.OXFORD_ASSET_BUCKET,{staticReader:true})
  // The documented modern exact-version response exposes asset routing
  // configuration. Never infer it from legacy SOURCE binding presence alone.
  const v=await cf('accounts/'+e.CLOUDFLARE_ACCOUNT_ID+'/workers/workers/'+workers[i]+'/versions/'+id)
  staticAssetConfiguration(v,id,e.OXFORD_HTML_BUCKET,e.OXFORD_ASSET_BUCKET,next.release)
 },
 async uploadStaticReader(i){return this.upload(i,undefined,{staticReader:true})},
 async schedules(){
  const r=await cf(scripts+workers[2]+'/schedules');if(!Array.isArray(r.schedules))throw Error('Unexpected schedules inventory')
  return r.schedules.map(x=>x.cron)
 },
 async publicGate(){
  // This Oxford-only staging milestone expects generation 2 still active.
  for(const base of ['https://shubhavele.life/i/oxford-crescendo-2027/','https://oxford-crescendo-2027.shubhavele.life/'])for(const [name,def] of Object.entries(prior.files)){
   const r=await fetch(base+(name==='index.html'?'':name),{redirect:'error',cache:'no-store',headers:publicRequestHeaders,signal:AbortSignal.timeout(15000)})
   if(r.status!==200||sha(Buffer.from(await r.arrayBuffer()))!==def.sha||r.headers.get('etag')!=='"'+def.sha+'"')throw Error('Previous active public Oxford content not confirmed')
  }
 },
 async upload(i,frozen,{staticReader=false}={}){
  if(inactive.operation!=='inactive'||inactive.scheduledTime!==null||Object.keys(inactive).length!==2)throw Error('Expected checked-in inactive publisher source')
  if(staticReader&&(![0,1].includes(i)||frozen))throw Error('Only two existing Oxford static guest readers may be inactive-staged')
  if(frozen&&(i!==2||frozen.operation!=='forward'))throw Error('Only an inactive forward publisher upload is allowed')
  const worker=workers[i],config=folder+'.oxford-'+i+'.json',output=tmp+'/'+i+'.ndjson'
  const c=staticReader?staticGuestConfig(i,e.OXFORD_HTML_BUCKET,e.OXFORD_ASSET_BUCKET):{name:worker,main:fields[i],compatibility_date:'2025-10-01',workers_dev:false,preview_urls:false,r2_buckets:[{binding:'PUBLISHED_HTML',bucket_name:e.OXFORD_HTML_BUCKET},{binding:'ASSETS_R2',bucket_name:e.OXFORD_ASSET_BUCKET}]}
  if(i===2)c.assets={directory:'./release',binding:'SOURCE',run_worker_first:true,html_handling:'none'}
  // Only this temporary source module receives the frozen minute; the upload config never includes cron or routes.
  const activationPath=folder+'publisher-activation.mjs',original=frozen?readFileSync(activationPath):null
  try{
   if(frozen)writeFileSync(activationPath,'export default Object.freeze('+JSON.stringify(frozen)+')\n',{mode:0o600})
   writeFileSync(config,JSON.stringify(c),{mode:0o600})
   await sourceGate()
   const argv=['versions','upload','--config',config]
   if(staticReader)argv.push('--tag',staticGuestTag,'--message',staticGuestMessage(next.release))
   const child=spawnSync(root+'node_modules/.bin/wrangler',argv,{cwd:folder,env:{...e,GH_TOKEN:'',WRANGLER_OUTPUT_FILE_PATH:output,WRANGLER_SEND_METRICS:'false',WRANGLER_LOG_SANITIZE:'true'},stdio:'pipe',encoding:'utf8',timeout:180000})
   if(child.status!==0)throw Error('Inactive upload uncertain or failed; stop, do not retry')
   const matches=readFileSync(output,'utf8').trim().split('\n').map(JSON.parse).filter(x=>x.type==='version-upload'&&x.worker_name===worker)
   if(matches.length!==1)throw Error('Inactive version receipt missing or ambiguous; stop, inspect provider')
   console.log('Inactive version receipt '+worker+' '+matches[0].version_id)
   await sourceGate()
   return matches[0].version_id
  }finally{try{if(original)writeFileSync(activationPath,original)}finally{rmSync(config,{force:true})}}
 }
}
try{
 const staged=await stageCore({operation:e.OXFORD_OPERATION,current,provider,forwardMinute:e.OXFORD_FORWARD_MINUTE})
 console.log(staged.length?'Inactive staging checked; no live activation.':'Read-only Oxford preflight checked.')
 if(e.OXFORD_OPERATION==='stage-static-readers')console.log('Inactive version-pinned static gen4 guest readers only; R2 pointer and active traffic unchanged.')
 if(e.OXFORD_OPERATION==='stage-forward-publisher')console.log('Inactive publisher only '+staged[0]+' for exact UTC minute '+e.OXFORD_FORWARD_MINUTE+'; no schedule or live activation.')
}finally{rmSync(tmp,{recursive:true,force:true})}

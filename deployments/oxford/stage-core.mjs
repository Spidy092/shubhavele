export const workers=Object.freeze(['shubhavele-oxford-delivery','shubhavele-oxford-subdomain-delivery','shubhavele-oxford-publisher'])
export const fields=Object.freeze(['delivery-two-generations.mjs','dual-delivery-two-generations.mjs','scheduled-revision.mjs'])
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
export function freezeActivation(operation,iso,now=Date.now()){
 if(!['forward','rollback'].includes(operation)||!iso||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:00\.000Z$/.test(iso))throw Error('Use forward or rollback and an exact future UTC minute YYYY-MM-DDTHH:mm:00.000Z')
 const scheduledTime=Date.parse(iso)
 if(!Number.isSafeInteger(scheduledTime)||new Date(scheduledTime).toISOString()!==iso||scheduledTime%60000||scheduledTime<now+2*60000||scheduledTime>now+30*60000)throw Error('Choose a UTC minute 2-30 minutes ahead of current time')
 return Object.freeze({operation,scheduledTime})
}
export function gate(e,digest){
 if(e.GITHUB_REPOSITORY!=='Spidy092/shubhavele'||e.GITHUB_EVENT_NAME!=='workflow_dispatch'||e.GITHUB_REF!=='refs/heads/main'||e.GITHUB_REF_PROTECTED!=='true'||e.OXFORD_CD_ENABLED!=='true'||e.OXFORD_RELEASE_DIGEST!==digest)throw Error('Trusted protected main and exact review digest required')
 if(!['verify','stage','stage-forward-publisher','stage-static-readers'].includes(e.OXFORD_OPERATION))throw Error('Active Worker deployment/schedule mutation blocked: provider CAS not verified')
 if(e.OXFORD_OPERATION==='stage-forward-publisher')freezeActivation('forward',e.OXFORD_FORWARD_MINUTE)
 else if(e.OXFORD_FORWARD_MINUTE)throw Error('Forward minute only allowed for inactive forward publisher staging')
 const current=[e.OXFORD_APEX_VERSION,e.OXFORD_SUBDOMAIN_VERSION,e.OXFORD_PUBLISHER_VERSION]
 if(!current.every(v=>uuid.test(v||'')))throw Error('All three current Worker version UUIDs required')
 return current
}
export function trust(branch,environment,policies){
 if(branch?.protected!==true||environment?.name!=='oxford-production')throw Error('Repository/environment protections not verified')
 const p=environment.deployment_branch_policy
 if(p?.protected_branches===true&&p.custom_branch_policies===false)return
 if(p?.custom_branch_policies===true&&policies?.total_count===1&&policies.branch_policies?.length===1&&policies.branch_policies[0]?.name==='main'&&policies.branch_policies[0]?.type==='branch')return
 throw Error('Environment branch policy is not verified')
}
export const publicRequestHeaders=Object.freeze({'Cache-Control':'no-cache','Accept-Encoding':'identity'})
export function versionId(result){
 const rows=result?.deployments
 if(!Array.isArray(rows)||rows.length===0)throw Error('Missing deployment inventory')
 const ordered=rows.map(row=>({row,at:Date.parse(row?.created_on)}))
 if(ordered.some(x=>!Number.isFinite(x.at)))throw Error('Invalid deployment timestamp')
 ordered.sort((a,b)=>b.at-a.at)
 if(ordered.length>1&&ordered[0].at===ordered[1].at)throw Error('Ambiguous latest deployment')
 const v=ordered[0].row.versions
 if(!Array.isArray(v)||v.length!==1||v[0].percentage!==100||!uuid.test(v[0].version_id))throw Error('Unexpected active version distribution')
 return v[0].version_id
}
export function bindings(version,id,index,html,assets,{staticReader=false}={}){
 if(staticReader&&![0,1].includes(index))throw Error('Static reader index not approved')
 if(version?.id!==id||version.resources?.script_runtime?.compatibility_date!=='2025-10-01')throw Error('Version identity/runtime mismatch')
 if((version.resources.script_runtime.compatibility_flags||[]).length!==0)throw Error('Unexpected compatibility flags')
 const rows=version.resources?.bindings
 if(!Array.isArray(rows)||rows.length!==(index===2||staticReader?3:2))throw Error('Unexpected version bindings')
 const expected=[{name:'PUBLISHED_HTML',type:'r2_bucket',bucket_name:html},{name:'ASSETS_R2',type:'r2_bucket',bucket_name:assets}]
 if(index===2||staticReader)expected.push({name:'SOURCE',type:'assets'})
 for(const want of expected)if(rows.filter(row=>Object.entries(want).every(([key,value])=>row[key]===value)).length!==1)throw Error('Unexpected binding configuration')
}
export function inventory(routes,domains,zone){
 if(!Array.isArray(routes)||!Array.isArray(domains))throw Error('Missing route/domain inventory')
 const relevantRoutes=routes.filter(x=>workers.includes(x.script)||String(x.pattern).includes('oxford-crescendo-2027'))
 if(relevantRoutes.length!==1||relevantRoutes[0].script!==workers[0]||relevantRoutes[0].pattern!=='shubhavele.life/i/oxford-crescendo-2027/*')throw Error('Unexpected Oxford route inventory')
 const relevantDomains=domains.filter(x=>workers.includes(x.service)||x.hostname==='oxford-crescendo-2027.shubhavele.life')
 if(relevantDomains.length!==1||relevantDomains[0].service!==workers[1]||relevantDomains[0].hostname!=='oxford-crescendo-2027.shubhavele.life'||relevantDomains[0].zone_id!==zone||relevantDomains[0].environment!=='production'||relevantDomains[0].enabled===false)throw Error('Unexpected Oxford custom domain inventory')
}
export async function stageCore({operation,current,provider,forwardMinute}){
 if(!['verify','stage','stage-forward-publisher','stage-static-readers'].includes(operation))throw Error('Active mutation blocked')
 const frozen=()=>freezeActivation('forward',forwardMinute)
 if(operation==='stage-forward-publisher')frozen()
 else if(forwardMinute)throw Error('Forward minute only allowed for inactive forward publisher staging')
 const prove=async()=>{
   await provider.inventory()
   for(let i=0;i<workers.length;i++){
    if(await provider.active(i)!==current[i])throw Error('Observed active version changed; do not continue')
    await provider.verifyVersion(i,current[i])
   }
   if((await provider.schedules()).length!==0)throw Error('Publisher not inactive')
 }
 await prove();await provider.publicGate()
 if(operation==='verify')return []
 const staged=[],staticReaders=operation==='stage-static-readers'
 if(staticReaders&&(typeof provider.uploadStaticReader!=='function'||typeof provider.verifyStaticVersion!=='function'))throw Error('Static inactive staging and config readback not available')
 for(const i of operation==='stage-forward-publisher'?[2]:staticReaders?[0,1]:[0,1,2]){
   // Inactive upload does not change deployment traffic. No rollback or schedule mutation operation exists here.
   await prove()
   const id=operation==='stage-forward-publisher'?await provider.upload(i,frozen()):staticReaders?await provider.uploadStaticReader(i):await provider.upload(i)
   if(!uuid.test(id)||id===current[i])throw Error('Invalid inactive upload receipt')
   if(staticReaders)await provider.verifyStaticVersion(i,id)
   else await provider.verifyVersion(i,id)
   await prove()
   staged.push(id)
 }
 await provider.publicGate()
 if(operation==='stage-forward-publisher')frozen()
 return staged
}

// All checked source is materialized separately from the repository checkout.
import {trust} from './stage-core.mjs'
const object=/^[a-f0-9]{40}$/
function sha(value){if(!object.test(value||''))throw Error('Invalid Git identity');return value}
async function tree(gh,id){
 const t=await gh('git/trees/'+sha(id))
 if(t?.sha!==id||t.truncated!==false||!Array.isArray(t.tree)||new Set(t.tree.map(x=>x.path)).size!==t.tree.length)throw Error('Incomplete Git tree inventory')
 return t.tree
}
function entry(rows,path,type,mode){
 const e=rows.find(x=>x.path===path)
 if(!e||e.type!==type||e.mode!==mode)throw Error('Missing or invalid release input '+path)
 return sha(e.sha)
}
async function fingerprint(gh,commit){
 const c=await gh('git/commits/'+sha(commit))
 if(c?.sha!==commit)throw Error('Unexpected commit identity')
 const root=await tree(gh,sha(c.tree?.sha))
 const deployments=await tree(gh,entry(root,'deployments','tree','040000'))
 const github=await tree(gh,entry(root,'.github','tree','040000'))
 const workflows=await tree(gh,entry(github,'workflows','tree','040000'))
 return [entry(root,'package.json','blob','100644'),entry(root,'package-lock.json','blob','100644'),entry(deployments,'oxford','tree','040000'),entry(workflows,'oxford-controlled-cd.yml','blob','100644')]
}
export async function proveSource(gh,dispatch){
 sha(dispatch)
 const branch=await gh('branches/main'),env=await gh('environments/oxford-production')
 trust(branch,env,env.deployment_branch_policy?.custom_branch_policies?await gh('environments/oxford-production/deployment-branch-policies'):null)
 if(branch.name!=='main')throw Error('Unexpected protected branch')
 const head=sha(branch.commit?.sha)
 if(head!==dispatch){
  const cmp=await gh('compare/'+dispatch+'...'+head)
  if(cmp.status!=='ahead'||cmp.base_commit?.sha!==dispatch||cmp.merge_base_commit?.sha!==dispatch||!Number.isSafeInteger(cmp.ahead_by)||cmp.ahead_by<1||cmp.behind_by!==0)throw Error('Dispatch is not a proven ancestor of protected main')
 }
 const [a,b]=await Promise.all([fingerprint(gh,dispatch),fingerprint(gh,head)])
 if(a.some((v,i)=>v!==b[i]))throw Error('Oxford release-affecting input changed; redispatch and reverify')
 const end=await gh('branches/main')
 if(end?.name!=='main'||end.protected!==true||end.commit?.sha!==head)throw Error('Protected main moved during source verification')
 return head
}

import test from 'node:test'
import assert from 'node:assert/strict'
import {proveSource} from './source-fence.mjs'
import {parseInputs,checkLock} from './materialize-source.mjs'
const id=n=>n.toString(16).padStart(40,'0')
const dispatch=id(1),head=id(2)
const blob=(path,n)=>({path,type:'blob',mode:'100644',sha:id(n)})
const dir=(path,n)=>({path,type:'tree',mode:'040000',sha:id(n)})
function fixture({change='',race=false,protection=true,ancestor=true,truncated=false,same=false}={}){
 let reads=0
 const branch={name:'main',protected:protection,commit:{sha:same?dispatch:head}}
 const graph={
  [id(10)]:[blob('package.json',30),blob('package-lock.json',31),dir('deployments',11),dir('.github',12),dir('public',80)],
  [id(20)]:[blob('package.json',change==='package'?39:30),blob('package-lock.json',change==='lock'?39:31),dir('deployments',21),dir('.github',22),dir('public',81)],
  [id(11)]:[dir('oxford',40)], [id(21)]:[dir('oxford',change==='oxford'?41:40)],
  [id(12)]:[dir('workflows',13)], [id(22)]:[dir('workflows',23)],
  [id(13)]:[blob('oxford-controlled-cd.yml',50)],
  [id(23)]:change==='missing'?[]:[{...blob('oxford-controlled-cd.yml',change==='workflow'?51:50),mode:change==='mode'?'120000':'100644'}]
 }
 return async path=>{
  if(path==='branches/main')return race&&reads++>0?{...branch,commit:{sha:id(99)}}:branch
  if(path==='environments/oxford-production')return {name:'oxford-production',deployment_branch_policy:{protected_branches:true,custom_branch_policies:false}}
  if(path==='compare/'+dispatch+'...'+head)return {status:'ahead',base_commit:{sha:dispatch},merge_base_commit:{sha:ancestor?dispatch:id(97)},ahead_by:1,behind_by:0}
  if(path==='git/commits/'+dispatch)return {sha:dispatch,tree:{sha:id(10)}}
  if(path==='git/commits/'+head)return {sha:head,tree:{sha:id(20)}}
  if(path.startsWith('git/trees/')){const sha=path.split('/').pop();return {sha,truncated:truncated&&sha===id(20),tree:graph[sha]}}
  throw Error('Unavailable fixture')
 }
}
test('same protected main and descendant with unrelated public changes accepted',async()=>{
 assert.equal(await proveSource(fixture({same:true}),dispatch),dispatch)
 assert.equal(await proveSource(fixture(),dispatch),head)
})
for(const change of ['package','lock','oxford','workflow','mode','missing'])test('fails closed on '+change,async()=>await assert.rejects(proveSource(fixture({change}),dispatch)))
for(const options of [{race:true},{ancestor:false},{truncated:true},{protection:false}])test('fails closed '+JSON.stringify(options),async()=>await assert.rejects(proveSource(fixture(options),dispatch)))
test('API error fails closed',async()=>await assert.rejects(proveSource(async()=>{throw Error('HTTP403')},dispatch)))
const record=(p,mode='100644',type='blob')=>mode+' '+type+' '+id(7)+'\t'+p+'\0'
const inventory=['package.json','package-lock.json','deployments/oxford/controlled-cd.mjs','deployments/oxford/materialize-source.mjs','deployments/oxford/source-fence.mjs'].map(p=>record(p)).join('')
test('sealed regular inputs only',()=>{
 assert.equal(parseInputs(inventory).length,5)
 for(const extra of [record('deployments/oxford/link','120000'),record('deployments/oxford/sub','160000','commit'),record('deployments/oxford/.npmrc'),record('deployments/oxford/.env.local'),record('deployments/oxford/../other'),record('package.json')])assert.throws(()=>parseInputs(inventory+extra))
 assert.throws(()=>parseInputs(inventory.replace('100644','100755')))
 assert.throws(()=>parseInputs(inventory.slice(0,-1)))
})
test('registry lock only',()=>{
 const lock={lockfileVersion:3,packages:{'':{},'node_modules/a':{resolved:'https://registry.npmjs.org/a/-/a-1.tgz',integrity:'sha512-x'}}}
 checkLock({},lock)
 assert.throws(()=>checkLock({workspaces:['x']},lock))
 for(const change of [{link:true},{resolved:'file:../x'},{resolved:'https://other.example/x'},{integrity:''}])assert.throws(()=>checkLock({}, {...lock,packages:{...lock.packages,'node_modules/a':{...lock.packages['node_modules/a'],...change}}}))
})

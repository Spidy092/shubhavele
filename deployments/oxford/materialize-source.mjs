// Build and verify exactly the reviewed tracked release closure outside the checkout.
import {execFileSync} from 'node:child_process'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {dirname,resolve,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
export function parseInputs(raw){
 const rows=raw.split('\0');if(rows.pop()!=='')throw Error('Incomplete Git tree inventory')
 const seen=new Set(),out=[]
 for(const row of rows){
  const m=/^(100644|100755) blob ([a-f0-9]{40})\t(.+)$/.exec(row);if(!m)throw Error('Nonregular or invalid release input')
  const [,mode,id,path]=m
  if(!/^(package\.json|package-lock\.json|deployments\/oxford\/[a-zA-Z0-9._/-]+)$/.test(path)||path.split('/').some(x=>!x||x==='.'||x==='..'||x==='.git'||x==='.npmrc'||x.startsWith('.env'))||seen.has(path))throw Error('Invalid release input path')
  if(!path.startsWith('deployments/')&&mode!=='100644')throw Error('Unexpected root package mode')
  seen.add(path);out.push({mode,id,path})
 }
 for(const p of ['package.json','package-lock.json','deployments/oxford/controlled-cd.mjs','deployments/oxford/materialize-source.mjs','deployments/oxford/source-fence.mjs'])if(!seen.has(p))throw Error('Missing release input '+p)
 return out
}
export function checkLock(pkg,lock){
 if(pkg.workspaces||lock.lockfileVersion!==3||!lock.packages||!lock.packages['']||lock.packages[''].workspaces)throw Error('Unsealed NPM dependency graph')
 for(const [p,v] of Object.entries(lock.packages)){
  if(!p)continue
  if(!p.startsWith('node_modules/')||p.split('/').some(x=>!x||x==='.'||x==='..')||v.link||typeof v.resolved!=='string'||typeof v.integrity!=='string'||!v.integrity||new URL(v.resolved).origin!=='https://registry.npmjs.org')throw Error('Unsealed dependency '+p)
 }
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [sha,destination]=process.argv.slice(2);if(!/^[a-f0-9]{40}$/.test(sha||'')||!destination||!process.env.RUNNER_TEMP)throw Error('Missing exact source')
 const root=resolve(destination);if(!root.startsWith(resolve(process.env.RUNNER_TEMP)+sep))throw Error('Release closure must be in runner temporary directory')
 const git=args=>execFileSync('git',args,{maxBuffer:128*1024*1024})
 if(git(['rev-parse','HEAD']).toString().trim()!==sha)throw Error('Checkout differs from dispatch')
 const records=parseInputs(git(['ls-tree','-rz',sha,'--','package.json','package-lock.json','deployments/oxford']).toString('utf8'))
 mkdirSync(root,{mode:0o700})
 for(const {mode,id,path} of records){const file=resolve(root,path);if(!file.startsWith(root+sep))throw Error('Unsafe output path');mkdirSync(dirname(file),{recursive:true});writeFileSync(file,git(['cat-file','blob',id]),{flag:'wx',mode:mode==='100755'?0o700:0o600})}
 checkLock(JSON.parse(readFileSync(resolve(root,'package.json'))),JSON.parse(readFileSync(resolve(root,'package-lock.json'))))
 console.log('Materialized exact isolated Oxford source '+sha)
}

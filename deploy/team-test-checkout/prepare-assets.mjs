// Package the identical reviewed production Studio build, not a new demo.
// No build/deploy/network here; run the documented exact local build first.
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {resolve,dirname,extname,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
const sha=b=>createHash('sha256').update(b).digest('hex');
const allowedDirs=new Set(['_astro','art','brand','fonts','images','assets','templates','media']);
const allowedExt=new Set(['.js','.css','.woff','.woff2','.ttf','.otf','.png','.webp','.jpg','.jpeg','.svg','.ico','.avif','.gif','.json','.txt']);
export function eligible(relative){
 if(typeof relative!=='string'||relative.startsWith('/')||relative.includes('\\')||relative.split('/').some(x=>!x||x.startsWith('.')))return false;
 if(relative.startsWith('art/'))return /^art\/[a-zA-Z0-9_-]+\.webp$/.test(relative);
 if(relative==='app/index.html')return true;
 if(/^app\/[a-z0-9_.-]+\.(?:js|css)$/.test(relative))return true;
 const first=relative.split('/')[0];
 return allowedDirs.has(first)&&/^[a-zA-Z0-9_./-]+$/.test(relative)&&allowedExt.has(extname(relative));
}
export async function packagePilotAssets({dist,output,manifest,sourceHead,sourceStudio,sourceCheckout}){
 if(!/^[a-f0-9]{40}$/.test(sourceHead)||!Buffer.isBuffer(sourceStudio)||!Buffer.isBuffer(sourceCheckout))throw Error('Source pin required');
 const base=await fs.realpath(dist);
 if(resolve(output)===base||resolve(output).startsWith(base+sep)||resolve(manifest)===resolve(output)||resolve(manifest).startsWith(resolve(output)+sep))throw Error('Separate output and manifest required');
 const required=['app/index.html','app/studio.js','app/studio.css','app/razorpay-test-checkout.js'];
 for(const item of required)if(!(await fs.lstat(resolve(base,item))).isFile())throw Error('Production Studio build missing');
 const studio=await fs.readFile(resolve(base,'app/studio.js')),checkout=await fs.readFile(resolve(base,'app/razorpay-test-checkout.js'));
 if(!studio.equals(sourceStudio)){
  const {verifyCustomerWorkspaceArtifact}=await import('../../src/lib/customer-workspace-static-build.mjs');
  const evidence=await verifyCustomerWorkspaceArtifact(pathToFileURL(base)).catch(()=>null);
  if(evidence?.sourceSha256!==sha(sourceStudio)||evidence.servedSha256!==sha(studio))throw Error('Build does not match exact reviewed app sources');
 }
 if(!checkout.equals(sourceCheckout))throw Error('Build does not match exact reviewed app sources');
 const html=await fs.readFile(resolve(base,'app/index.html'),'utf8');
 if(!html.includes('noindex')||!html.includes('/app/studio.js'))throw Error('Expected reviewed Studio page missing');
 const files=[];
 async function walk(relative){
  const dir=resolve(base,relative);
  for(const entry of (await fs.readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name,'en'))){
   const rel=relative?relative+'/'+entry.name:entry.name;
   if(entry.name.startsWith('.'))continue;
   if(entry.isSymbolicLink())throw Error('Symlink in packaged asset scope');
   if(entry.isDirectory()){
    if(relative===''&&(entry.name==='app'||allowedDirs.has(entry.name))||relative!==''&&allowedDirs.has(rel.split('/')[0]))await walk(rel);
   }else if(entry.isFile()&&eligible(rel)){
    const bytes=await fs.readFile(resolve(base,rel));
    files.push({path:rel,sha256:sha(bytes),bytes:bytes.length});
   }
  }
 }
 await walk('');
 if(files.find(f=>f.path==='app/studio.js')?.sha256!==sha(studio)||
    files.find(f=>f.path==='app/razorpay-test-checkout.js')?.sha256!==sha(checkout))throw Error('Source changed while packaging');
 if(required.some(p=>!files.some(f=>f.path===p)))throw Error('Required Studio bytes missing');
 files.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 // Refuse existing output; never overwrite another build.
 await fs.mkdir(output,{mode:0o700});
 for(const file of files){
  const data=await fs.readFile(resolve(base,file.path));
  if(sha(data)!==file.sha256)throw Error('Source changed while packaging');
  const dest=resolve(output,file.path);await fs.mkdir(dirname(dest),{recursive:true});
  await fs.writeFile(dest,data,{flag:'wx'});
 }
 const record={schema:1,sourceHead,studioSha256:sha(studio),checkoutSha256:sha(checkout),files};
 await fs.writeFile(manifest,JSON.stringify(record,null,2)+'\n',{flag:'wx',mode:0o600});
 return record;
}
async function cli(args){
 if(args.length!==2||args[0]!=='--expected-head')throw Error('Exact reviewed source head required');
 const current=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
 if(current!==args[1]||execFileSync('git',['status','--porcelain','-uno'],{cwd:root,encoding:'utf8'}).trim())throw Error('Checkout not clean or pinned');
 const record=await packagePilotAssets({dist:resolve(root,'dist'),output:resolve(root,'.team-test-dist'),manifest:resolve(root,'.team-test-dist.manifest.json'),sourceHead:current,
  sourceStudio:await fs.readFile(resolve(root,'public/app/studio.js')),sourceCheckout:await fs.readFile(resolve(root,'public/app/razorpay-test-checkout.js'))});
 console.log('Packaged reviewed Studio assets: '+record.files.length+' files; manifest written locally.');
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{await cli(process.argv.slice(2))}catch{console.error('Pilot assets unavailable. Check clean source pin, reviewed current build and new output paths.');process.exitCode=1}
}

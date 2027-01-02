// App-only inactive version adapter. No deploy, schedule, DNS, storage, or payment mutations.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const targetName='shubhavele-live-application';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const hex32=/^[a-f0-9]{32}$/;const sha40=/^[a-f0-9]{40}$/;
const check=(v,m)=>{if(!v)throw Error(m)};
const sha=b=>createHash('sha256').update(b).digest('hex');
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const ser=x=>JSON.stringify(canonical(x));
const equal=(a,b)=>ser(a)===ser(b);
const sort=rows=>{check(Array.isArray(rows),'Provider inventory missing');return [...rows].sort((a,b)=>ser(a).localeCompare(ser(b)))};
const version=meta=>{check(uuid.test(meta?.id||'')&&Array.isArray(meta?.resources?.bindings)&&meta.resources.bindings.length===22&&meta.resources.script_runtime,'Invalid application version metadata');const b=meta.resources.bindings;check(b.filter(x=>x.type==='secret_text').every(x=>Object.keys(x).length===2),'Unexpected secret metadata');return {...meta.resources,bindings:sort(b)}};
// Do not include version-specific script code or timestamps in configuration digest.
export function inventoryDigest({metadata,routes,domains,schedules,subdomain}){
 const {bindings,script_runtime}=version(metadata);
 check(subdomain?.enabled===false&&subdomain.previews_enabled===false,'Public preview/worker subdomain unexpectedly enabled');
 return sha(ser({bindings,script_runtime,routes:sort(routes),domains:sort(domains),schedules:sort(schedules),subdomain}));
}
function activeReceipt(result){
 const rows=result?.deployments;check(Array.isArray(rows)&&rows.length,'Missing deployment history');
 const order=[...rows].sort((a,b)=>Date.parse(b.created_on)-Date.parse(a.created_on));
 check(order.every(r=>Number.isFinite(Date.parse(r.created_on)))&&!(order.length>1&&Date.parse(order[0].created_on)===Date.parse(order[1].created_on)),'Ambiguous active deployment');
 const row=order[0];check(uuid.test(row.id||'')&&Array.isArray(row.versions)&&row.versions.length===1&&row.versions[0].percentage===100&&uuid.test(row.versions[0].version_id||''),'Expected exact 100% active application deployment');
 return {deployment:row.id,version:row.versions[0].version_id,percentage:100};
}
function completeList(response,{paginated=false}={}){
 const rows=response.result,info=response.result_info;check(Array.isArray(rows),'Provider list missing');
 // Routes API documents an unpaginated result; Domains API documents pagination.
 // If a provider sends paging metadata, accept only an explicitly complete first page.
 if(!paginated&&info===undefined)return rows;
 check(info&&info.page===1&&Number.isInteger(info.per_page)&&info.per_page>0&&info.per_page>=rows.length&&info.count===rows.length&&info.total_count===rows.length&&(info.total_pages===1||(rows.length===0&&info.total_pages===0)),'Provider route/domain inventory is incomplete; stop before upload');
 return rows;
}
const noMigrations=m=>m===undefined||(m&&typeof m==='object'&&!Array.isArray(m)&&Object.keys(m).length===1&&Array.isArray(m.steps)&&m.steps.length===0);
const codeHash=(modern,id)=>{
 check(modern?.id===id&&modern.main_module==='index.js'&&Array.isArray(modern.modules)&&modern.modules.length===1&&!modern.assets&&noMigrations(modern.migrations),'Unexpected uploaded module inventory');
 const m=modern.modules[0];check(m.name==='index.js'&&m.content_type==='application/javascript+module'&&typeof m.content_base64==='string','Exact uploaded module unavailable');
 const bytes=Buffer.from(m.content_base64,'base64');check(bytes.length&&bytes.toString('base64')===m.content_base64,'Invalid uploaded code bytes');return sha(bytes);
};
// Real transport uses only fixed Cloudflare GET URLs. Token must be explicitly supplied by
// separate approved runtime; imports and tests do not obtain credentials or invoke the network.
export function createApplicationCloudflareProvider({accountId,zoneId,token,reviewed,target,source,expectedDeployment,fetchImpl=fetch,spawn=spawnSync}){
 check(hex32.test(accountId||'')&&hex32.test(zoneId||'')&&typeof token==='string'&&token.length&&token.trim()===token,'Explicit approved provider connection required');
 check(target?.account_id===accountId&&uuid.test(target?.active_version_id||'')&&reviewed?.id===target.active_version_id&&uuid.test(expectedDeployment||''),'Exact reviewed private predecessor required');
 const base=`accounts/${accountId}/workers/scripts/${targetName}`;
 const modern=`accounts/${accountId}/workers/workers/${targetName}/versions/`;
 const temp=mkdtempSync(path.join(tmpdir(),'app-stage-'));
 const home=path.join(temp,'home');mkdirSync(home,{mode:0o700});
 let attempted=false,receipt=null,reviewedDigest=null;
 const env={PATH:process.env.PATH,HOME:home,WRANGLER_SEND_METRICS:'false',WRANGLER_LOG_SANITIZE:'true'};
 const cfEnvelope=async route=>{
  const response=await fetchImpl('https://api.cloudflare.com/client/v4/'+route,{method:'GET',redirect:'error',cache:'no-store',headers:{Authorization:'Bearer '+token,Accept:'application/json'},signal:AbortSignal.timeout(25000)});
  check(response.ok,'Provider inventory unavailable');const value=await response.json();check(value?.success===true&&value.result!=null,'Provider inventory unverified');return value;
 };
 const cf=async route=>(await cfEnvelope(route)).result;
 const getVersion=id=>{check(uuid.test(id||''),'Invalid version identifier');return cf(base+'/versions/'+id)};
 const observe=async()=>{
  const start=activeReceipt(await cf(base+'/deployments'));
  const metadata=await getVersion(start.version);check(metadata.id===start.version,'Active metadata ID mismatch');
  const routes=completeList(await cfEnvelope(`zones/${zoneId}/workers/routes`)),domains=completeList(await cfEnvelope(`accounts/${accountId}/workers/domains?zone_id=${zoneId}`),{paginated:true}),schedules=(await cf(base+'/schedules')).schedules,subdomain=await cf(base+'/subdomain');
  const end=activeReceipt(await cf(base+'/deployments'));check(equal(start,end),'Active deployment changed during inventory');
  check(start.version===target.active_version_id&&start.deployment===expectedDeployment,'Reviewed deployment changed');
  const snapshot={metadata,routes,domains,schedules,subdomain};const digest=inventoryDigest(snapshot);
  const old=version(reviewed),now=version(metadata);check(equal(old.bindings,now.bindings)&&equal(old.script_runtime,now.script_runtime),'Reviewed application configuration changed');
  return {snapshot,digest,active:start};
 };
 const run=(cmd,args,extra={})=>{const r=spawn(cmd,args,{cwd:source,env:{...env,...extra},stdio:'pipe',encoding:'utf8',timeout:180000});check(r.status===0,'Local verification or inactive upload failed/uncertain; do not retry');return r.stdout||''};
 const sourceGate=commit=>{
  check(sha40.test(commit||'')&&run('git',['rev-parse','HEAD']).trim()===commit,'Exact reviewed source commit missing');
  check(run('git',['status','--porcelain','--untracked-files=all']).trim()==='','Source checkout is not clean');
  check(JSON.parse(readFileSync(path.join(source,'node_modules/wrangler/package.json'))).version==='4.173.1','Pinned Wrangler required');
  check(!existsSync(path.join(source,'.env'))&&!existsSync(path.join(source,'.dev.vars')),'Unexpected source env file');
 };
 const checkTarget=t=>check(t===targetName,'Only application staging supported');
 const api={
  async readActive(t){checkTarget(t);const v=await observe();reviewedDigest=v.digest;return {target:t,version:v.active.version,percentage:100,inventoryDigest:v.digest}},
  async verifyRollback(t,id,digest){checkTarget(t);const v=await observe();return v.active.version===id&&v.digest===digest},
  async stageInactive(t,bytes,commit){
   checkTarget(t);check(!attempted&&reviewedDigest&&Buffer.isBuffer(bytes)&&bytes.length,'Single reviewed inactive attempt required');
   sourceGate(commit);const fresh=await observe();check(fresh.digest===reviewedDigest,'Inventory changed before staging');
   for(const [name,data] of Object.entries({fresh:fresh.snapshot.metadata,reviewed,target}))writeFileSync(path.join(temp,name+'.json'),ser(data),{mode:0o600,flag:'wx'});
   const config=path.join(temp,'candidate.json'),generator=path.join(source,'ops/cloudflare/native-admin/generate-admin-refresh.mjs');
   run(process.execPath,[generator,path.join(temp,'fresh.json'),path.join(temp,'reviewed.json'),path.join(temp,'target.json'),source,config]);
   const c=JSON.parse(readFileSync(config));check(c.name===targetName&&c.workers_dev===false&&c.preview_urls===false&&c.keep_vars===true&&!c.routes&&!c.triggers&&!c.migrations&&!c.assets,'Unsafe generated config');
   // Upload exact reviewed, independently built code bytes; the original generator supplies only the retained config.
   const bundle=path.join(temp,'index.js');writeFileSync(bundle,bytes,{mode:0o600,flag:'wx'});c.main=bundle;writeFileSync(config,JSON.stringify(c),{mode:0o600});
   const message='app code-only '+commit+' '+sha(bytes),tag='app-'+commit,output=path.join(temp,'upload.ndjson');
   const final=await observe();check(final.digest===reviewedDigest,'Inventory changed immediately before inactive upload');sourceGate(commit);
   attempted=true;
   run(path.join(source,'node_modules/.bin/wrangler'),['versions','upload','--strict','--keep-vars','--no-bundle','--upload-source-maps=false','--config',config,'--tag',tag,'--message',message],{CLOUDFLARE_API_TOKEN:token,CLOUDFLARE_ACCOUNT_ID:accountId,WRANGLER_OUTPUT_FILE_PATH:output});
   const rows=readFileSync(output,'utf8').trim().split('\n').map(JSON.parse).filter(x=>x.type==='version-upload'&&x.worker_name===targetName);
   check(rows.length===1&&uuid.test(rows[0].version_id||'')&&rows[0].version_id!==target.active_version_id,'Uncertain inactive upload receipt; reconcile, do not retry');
   receipt={id:rows[0].version_id,commit,digest:sha(bytes),tag,message};return receipt.id;
  },
  async readInactive(t,id){
   checkTarget(t);check(receipt?.id===id,'Unknown inactive candidate');
   const v=await observe(),candidate=await getVersion(id),raw=await cf(modern+id+'?include=modules');
   const old=version(reviewed),next=version(candidate);check(candidate.id===id&&equal(old.bindings,next.bindings)&&equal(old.script_runtime,next.script_runtime),'Inactive configuration changed');
   check(raw.annotations?.['workers/tag']===receipt.tag&&raw.annotations?.['workers/message']===receipt.message,'Inactive source annotation changed');
   check(codeHash(raw,id)===receipt.digest,'Uploaded code digest mismatch');
   const after=await observe();check(v.digest===after.digest&&after.digest===reviewedDigest,'Active provider inventory changed during readback');
   return {target:t,version:id,active:false,commit:receipt.commit,artifactDigest:receipt.digest,inventoryDigest:after.digest};
  },
  close(){rmSync(temp,{recursive:true,force:true})}
 };
 return Object.freeze(api);
}

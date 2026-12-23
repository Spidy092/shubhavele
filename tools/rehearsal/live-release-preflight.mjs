import {readFile,readdir,realpath,lstat,mkdtemp,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createReadStream} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

export const ORIGIN='https://shubhavele.life';
export const LIVE_ALIAS='https://live.shubhavele.life';
export const MIGRATIONS=Object.freeze({
 '0001_auth.sql':'b69a7c33ee9887330fd5752b1ebf75fdb2a492b991a4d33bbb39246b6d0ddb57',
 '0002_invitations.sql':'ccb50813ebcbcccb4a9a115df61d9160256fd846b0b553156b7fff70ececc213',
 '0003_payments.sql':'7678964f28fab804b094206acb993dae5cb5b90c9e4a4b8e7b911667014e6d70',
 '0004_publication.sql':'b6310d6598637f16d0b5ddbdf7db7a03a6f4475cfb9e9e189b489f69f9df7530'
});
const fail=key=>{throw new Error(key);};
const hexpart=v=>typeof v==='string'&&!/^(.)\1*$/.test(v);
const hex=(v,n)=>hexpart(v)&&new RegExp('^[0-9a-f]{'+n+'}$').test(v);
const isUUID=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v)&&!/^00000000/.test(v);
const name=v=>typeof v==='string'&&/^shubhavele-live-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v)&&v.length<=63&&!/(?:^|-)(?:dev|test|staging|pilot|demo|example|placeholder)(?:-|$)/.test(v);
const ref=v=>typeof v==='string'&&v.trim()===v&&v.length>=4&&v.length<=180&&!/[\x00-\x1f\x7f]/.test(v)&&!/\b(?:todo|tbd|placeholder)\b/i.test(v);
const obj=(v,keys)=>v!=null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const sha=b=>createHash('sha256').update(b).digest('hex');
const resourceKeys=['appWorker','deliveryWorker','databaseName','draftBucket','publishedBucket','assetBucket'];
const evidence=['ownerOriginApproval','pagesDomainActiveAndProxied','accountAndZoneInventory','newResourceReceipt','migrationReview','assetBuildReview','rollbackPlan','apexRouteCollisionReview','aliasContinuityReview'];
const googleEvidence=['ownerGoogleEnable','domainOwnership','publicPoliciesChecked','oauthClientAndRedirect','appAuthAndLimits','approvedScopeReview'];
export function validateRelease(m) {
 const keys=['schema','origin','stage','revision','assetDigest','accountId','zoneId','databaseId','resources','otherInventory','evidence'];
 if(!obj(m,keys))fail('unexpected-or-missing-fields');
 if(m.schema!==1||![ORIGIN,LIVE_ALIAS].includes(m.origin)||!['locked','google-only'].includes(m.stage)||(m.stage==='google-only'&&m.origin!==ORIGIN))fail('wrong-origin-stage-or-schema');
 if(!hex(m.revision,40)||!hex(m.assetDigest,64)||!hex(m.accountId,32)||!hex(m.zoneId,32)||m.zoneId===m.accountId||!isUUID(m.databaseId))fail('invalid-revision-digest-or-identifier');
 if(!obj(m.resources,resourceKeys)||!Object.values(m.resources).every(name)||new Set(Object.values(m.resources)).size!==6)fail('invalid-or-shared-resource-names');
 if(!obj(m.otherInventory,['databaseIds','resourceNames'])||!Array.isArray(m.otherInventory.databaseIds)||
  !Array.isArray(m.otherInventory.resourceNames)||!m.otherInventory.databaseIds.every(isUUID)||
  !m.otherInventory.resourceNames.every(v=>typeof v==='string'&&v.length>0&&v.length<=120))fail('invalid-conflict-inventory');
 if(m.otherInventory.databaseIds.includes(m.databaseId)||Object.values(m.resources).some(n=>m.otherInventory.resourceNames.includes(n)))fail('resource-collision');
 const refs=m.stage==='google-only'?[...evidence,...googleEvidence]:evidence;
 if(!obj(m.evidence,refs)||!Object.values(m.evidence).every(ref))fail('missing-or-invalid-evidence');
 // Readiness attestations are supplied by the operator; names alone cannot
 // establish account ownership, exclusive access, control of DNS, or empty data.
 return m;
}
const git=(repo,args)=>execFileSync('git',['-C',repo,...args],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
async function realFile(path){if(!(await lstat(path)).isFile()||await realpath(path)!==path)fail('missing-regular-source');}
export async function inspectBuild(repo) {
 const root=await realpath(repo),dist=join(root,'dist'),migrations=join(root,'workers/application/migrations');
 if(await realpath(dist)!==dist||await realpath(migrations)!==migrations)fail('nonlocal-build-path');
 const revision=git(root,['rev-parse','HEAD']);
 if(git(root,['status','--porcelain=v1','--untracked-files=all']))fail('dirty-release-checkout');
 for(const f of ['workers/application/index.mjs','workers/delivery/index.mjs']){await realFile(join(root,f));git(root,['ls-files','--error-unmatch','--',f]);}
 const names=(await readdir(migrations)).sort();
 if(JSON.stringify(names)!==JSON.stringify(Object.keys(MIGRATIONS)))fail('unreviewed-migration-set');
 for(const f of names){
  const path=join(migrations,f);await realFile(path);
  if(sha(await readFile(path))!==MIGRATIONS[f])fail('migration-content-drift');
  git(root,['ls-files','--error-unmatch','--','workers/application/migrations/'+f]);
 }
 const files=[];
 async function walk(dir,prefix=''){
  for(const d of (await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)){
   const f=prefix+d.name;if(d.name.startsWith('.')&&d.name!=='.well-known'||/\\|[\x00-\x1f\x7f]/.test(d.name))fail('unexpected-static-file');
   if(d.isDirectory())await walk(join(dir,d.name),f+'/');
   else if(d.isFile()){
    const hash=createHash('sha256');for await(const chunk of createReadStream(join(dir,d.name)))hash.update(chunk);
    files.push([f,hash.digest('hex')]);
   }else fail('nonregular-static-file');
  }
 }
 await walk(dist);
 if(!files.some(([n])=>n==='index.html')||!files.some(([n])=>n==='app/index.html'))fail('missing-home-or-editor');
 return {root,dist,migrations,revision,assetDigest:sha(JSON.stringify(files)),files};
}
export async function buildRelease(m,repo) {
 validateRelease(m);const b=await inspectBuild(repo);
 if(b.revision!==m.revision||b.assetDigest!==m.assetDigest)fail('approved-build-mismatch');
 if(!(await readFile(join(b.dist,'index.html'),'utf8')).includes('rel="canonical" href="'+m.origin+'/"'))fail('selected-origin-artifact-mismatch');
 if(m.stage==='google-only'&&!['privacy/index.html','terms/index.html','contact/index.html'].every(n=>b.files.some(([f])=>f===n)))fail('missing-static-policy-files');
 const selected=m.origin===ORIGIN?'apex-primary':'live', hosts=[m.origin,m.origin===ORIGIN?LIVE_ALIAS:ORIGIN];
 const n=m.resources, base={compatibility_date:'2026-12-01',account_id:m.accountId,workers_dev:false,preview_urls:false};
 const app={...base,name:n.appWorker,main:join(b.root,'workers/application/index.mjs'),compatibility_flags:['nodejs_compat'],
  routes:hosts.flatMap(origin=>['/api/*','/preview/*','/share-preview/*'].map(path=>({pattern:origin+path,zone_id:m.zoneId}))),
  vars:{APP_ENV:'production',APP_ORIGIN:m.origin,APP_PRIMARY_HOST_TARGET:selected,AUTH_PRODUCTION_APPROVED:m.stage==='google-only'?'true':'false'},
  d1_databases:[{binding:'DB',database_name:n.databaseName,database_id:m.databaseId,migrations_dir:b.migrations}],
  r2_buckets:[{binding:'DRAFTS',bucket_name:n.draftBucket},{binding:'PUBLISHED_HTML',bucket_name:n.publishedBucket},{binding:'PUBLIC_ASSETS',bucket_name:n.assetBucket}],
  triggers:{crons:[]}};
 const delivery={...base,name:n.deliveryWorker,main:join(b.root,'workers/delivery/index.mjs'),
  routes:hosts.map(origin=>({pattern:origin+'/i/*',zone_id:m.zoneId})),
  r2_buckets:[{binding:'PUBLISHED_HTML',bucket_name:n.publishedBucket}]};
 return {app,delivery,receipt:{status:'local-review-only',origin:m.origin,alternate:hosts[1],stage:m.stage,revision:b.revision,assetDigest:b.assetDigest,
  migrationFiles:MIGRATIONS,appSecretNames:m.stage==='google-only'?['BETTER_AUTH_SECRET','GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET']:[],
  googleCallback:m.origin+'/api/auth/callback/google',deliverySecretNames:[],frontend:'existing-pages-project',pagesBuildDirectory:b.dist,remoteStateVerified:false,
  cashfree:'not-configured',biometrics:'no-service-or-binding',mediaHosting:'no-public-asset-origin',emailPassword:'not-configured',publicLaunchAuthorized:false}};
}
async function cli(args){
 if(args[0]==='inspect'&&args.length===2){const b=await inspectBuild(args[1]);console.log(JSON.stringify({status:'local-source-only',revision:b.revision,assetDigest:b.assetDigest,staticFiles:b.files.length,migrationFiles:MIGRATIONS}));return;}
 if(args[0]!=='render'||args.length!==3)fail('usage: inspect <clean checkout> OR render <approved manifest.json> <clean checkout>');
 const {app,delivery,receipt}=await buildRelease(JSON.parse(await readFile(args[1],'utf8')),args[2]);
 const dir=await mkdtemp(join(tmpdir(),'shubhavele-live-config-review-'));
 for(const [file,data] of Object.entries({'app.review.json':app,'delivery.review.json':delivery,'receipt.json':receipt}))
  await writeFile(join(dir,file),JSON.stringify(data,null,2)+'\n',{mode:0o600,flag:'wx'});
 console.log(JSON.stringify({status:'local-review-only',directory:dir}));}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{await cli(process.argv.slice(2));}catch(e){const safe=/^[a-z][a-z0-9-]+$/.test(e.message)?e.message:'unreadable-input-or-checkout';console.error(safe);process.exitCode=2;}
}

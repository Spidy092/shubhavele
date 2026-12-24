import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const script=fileURLToPath(new URL('./evaluation-release-config.mjs',import.meta.url));
const id=n=>'11111111-2222-4333-8444-'+String(n).padStart(12,'0');
const origin='https://shubhavele.life',paid='shubhavele-live-studio',founder='fixture-founder',proofs='shubhavele-live-studio-proofs',trial='shubhavele-owner-evaluation';
async function fixture(t){
 const d=await mkdtemp(join(tmpdir(),'studio-config-fixture-'));t.after(()=>rm(d,{recursive:true,force:true}));
 const config={name:paid,main:'../../../studio-source/service/production-entry.mjs',account_id:'fixture',workers_dev:false,preview_urls:false,
  vars:{STUDIO_ENV:'production',AUTH_ORIGIN:origin,STUDIO_FOUNDER_QA:'enabled',STUDIO_FOUNDER_SUBJECT:'synthetic-founder',STUDIO_AUTH_UI:'enabled',STUDIO_PROOF_ALLOWANCE:'enabled'},
  d1_databases:[{binding:'DB',database_name:paid,database_id:id(1),migrations_dir:'./migrations'},{binding:'FOUNDER_STUDIO_DB',database_name:founder,database_id:id(2),migrations_dir:'./founder'}],
  r2_buckets:[{binding:'PROOFS',bucket_name:proofs}],services:[{binding:'IDENTITY',service:'shubhavele-live-application'}],
  routes:[{pattern:origin+'/desk/*',zone_id:'fixture-zone'},{pattern:origin+'/api/studios/*',zone_id:'fixture-zone'}]};
 const beforeD=[{name:paid,uuid:id(1)},{name:founder,uuid:id(2)}],afterD=[...beforeD,{name:trial,uuid:id(3)}];
 const beforeR=[{name:proofs,storageClass:'Standard'}],afterR=[...beforeR,{name:trial+'-proofs',storageClass:'Standard'}];
 const data={config,beforeD,afterD,beforeR,afterR};
 const write=async(key,obj)=>writeFile(join(d,key+'.json'),JSON.stringify(obj));
 async function run(mode='on',owner='synthetic-immutable-owner'){
  for(const [k,v] of Object.entries(data))await write(k,v);
  const output=join(d,'.evaluation-'+mode+'.wrangler.local.json');
  const r=spawnSync(process.execPath,[script,...Object.keys(data).map(k=>join(d,k+'.json')),output,mode],{encoding:'utf8',env:{...process.env,SHUBHAVELE_VERIFIED_OWNER_SUBJECT:owner}});
  return {r,output};
 }
 return {data,run};
}
test('strict before/after config preserves paid/founder and gates private assets/review',async t=>{
 const f=await fixture(t);
 const {r:off,output:o}=await f.run('off');assert.equal(off.status,0,off.stderr);const c=JSON.parse(await readFile(o,'utf8'));
 assert.equal(c.vars.STUDIO_OWNER_EVALUATION,'disabled');assert.deepEqual(c.routes,f.data.config.routes);
 assert.equal(c.vars.STUDIO_EVALUATION_SHARED_ALBUM_QUOTA,'disabled');assert.equal(c.vars.STUDIO_EVALUATION_HOSTED_ALBUM_LAYOUT,'disabled');assert.equal(c.assets.run_worker_first,true);assert.equal(c.assets.binding,'ALBUM_UI');
 const {r:on,output:p}=await f.run();assert.equal(on.status,0,on.stderr);assert.doesNotMatch(on.stdout,/synthetic-immutable-owner/);
 const z=JSON.parse(await readFile(p,'utf8'));assert.equal(z.vars.STUDIO_EVALUATION_SUBJECT,'synthetic-immutable-owner');
 assert.equal(z.vars.STUDIO_SHARED_ALBUM_QUOTA,'disabled');assert.equal(z.vars.STUDIO_HOSTED_ALBUM_LAYOUT,'disabled');assert.equal(z.vars.STUDIO_ALBUM_PILOT,'disabled');
 assert.equal(z.vars.STUDIO_EVALUATION_SHARED_ALBUM_QUOTA,'enabled');assert.equal(z.vars.STUDIO_EVALUATION_HOSTED_ALBUM_LAYOUT,'enabled');assert.equal(z.vars.STUDIO_EVALUATION_REVIEW_ONLY,'enabled');
 assert.deepEqual(z.d1_databases.slice(0,2),f.data.config.d1_databases);assert.deepEqual(z.r2_buckets.slice(0,1),f.data.config.r2_buckets);
 assert.equal(z.d1_databases.at(-1).binding,'EVALUATION_STUDIO_DB');assert.equal(z.r2_buckets.at(-1).binding,'EVALUATION_STUDIO_PROOFS');
 assert.deepEqual(z.routes.slice(0,2),f.data.config.routes);assert.equal(z.routes.length,f.data.config.routes.length+2);
 // Official CF matching considers the full request URL including query.
 const added=z.routes.slice(2).map(x=>x.pattern),matches=u=>added.some(p=>p.endsWith('*')?u.startsWith(p.slice(0,-1)):u===p);
 assert.ok(matches(origin+'/review/?evaluation=1'));assert.ok(matches(origin+'/api/review/?evaluation=1'));
 assert.ok(matches(origin+'/api/review/picks?evaluation=1'));assert.ok(matches(origin+'/review/client.js'));
 assert.equal(matches(origin+'/api/review?evaluation=1'),false);assert.equal(matches(origin+'/api/reviewer?evaluation=1'),false);
 assert.equal(matches(origin+'/api/review-other/'),false);

});
for(const [name,change,owner] of [
 ['wrong owner email',()=>{},'owner@example.invalid'],
 ['duplicate R2',d=>d.afterR.push(d.afterR[1])],
 ['wrong R2 class',d=>d.afterR[1].storageClass='InfrequentAccess'],
 ['D1 reused identifier',d=>d.afterD[2].uuid=d.beforeD[0].uuid],
 ['prior paid route overlap',d=>d.config.routes.push({pattern:origin+'/api/review/*',zone_id:'fixture-zone'})],
 ['paid shared schema already enabled',d=>d.config.vars.STUDIO_SHARED_ALBUM_QUOTA='enabled'],
 ['paid hosted layout already enabled',d=>d.config.vars.STUDIO_HOSTED_ALBUM_LAYOUT='enabled'],
 ['founder binding absent',d=>d.config.d1_databases.pop()],
 ['Free D1 limit exceeded',d=>{for(let i=10;i<20;i++)d.beforeD.push({name:'more-'+i,uuid:id(i)})}]
])test('refuse '+name,async t=>{const f=await fixture(t);change(f.data);const {r}=await f.run('on',owner);assert.notEqual(r.status,0)});

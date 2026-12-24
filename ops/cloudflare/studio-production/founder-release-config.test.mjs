import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,cpSync,rmSync,statSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const source=fileURLToPath(new URL('.',import.meta.url)),root=join(source,'../../..');
const fixtureId='455b24f0-caf3-4d64-abcd-f00000000000';
const paths=['ops/cloudflare/studio-production/wrangler.json','ops/cloudflare/apex-primary-locked/wrangler.app.json','deploy/customer-staging/wrangler.jsonc'];
function setup(t){
 const dir=mkdtempSync(join(tmpdir(),'shv-founder-config-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const before=paths.flatMap(p=>{const f=join(dir,p);mkdirSync(dirname(f),{recursive:true});cpSync(join(root,p),f);return JSON.parse(readFileSync(f)).d1_databases.map(d=>({name:d.database_name,uuid:d.database_id}));});
 const after=[...before,{name:'shubhavele-founder-qa',uuid:fixtureId}];
 const b=join(dir,'before.json'),a=join(dir,'after.json');
 const generated=mode=>join(dir,'ops/cloudflare/studio-production/.founder-'+mode+'.wrangler.local.json');
 const run=(mode,owner='',old=before,current=after)=>{
  writeFileSync(a,JSON.stringify(current));writeFileSync(b,JSON.stringify(old));
  return spawnSync(process.execPath,[join(source,'founder-release-config.mjs'),dir,b,a,mode],{encoding:'utf8',env:{...process.env,SHUBHAVELE_VERIFIED_OWNER_SUBJECT:owner}});
 };
 return {dir,before,after,generated,run};
}
test('disabled and explicitly enabled configs preserve reviewed routes and bindings, with private output',t=>{
 const x=setup(t);
 for(const mode of ['off','on']){
  const r=x.run(mode,'fixture-subject-123');assert.equal(r.status,0,r.stderr);
  const file=x.generated(mode);assert.equal(statSync(file).mode&0o777,0o600);assert.doesNotMatch(r.stdout,/fixture-subject-123/);
  const cfg=JSON.parse(readFileSync(file));const base=JSON.parse(readFileSync(join(root,paths[0])));
  assert.deepEqual(cfg.d1_databases.pop(),{binding:'FOUNDER_STUDIO_DB',database_name:'shubhavele-founder-qa',database_id:fixtureId,migrations_dir:'../../../studio-source/service/optional/founder-qa'});
  assert.equal(cfg.vars.STUDIO_FOUNDER_QA,mode==='off'?'disabled':'enabled');assert.equal(cfg.vars.STUDIO_FOUNDER_SUBJECT,mode==='off'?undefined:'fixture-subject-123');
  delete cfg.vars.STUDIO_FOUNDER_QA;delete cfg.vars.STUDIO_FOUNDER_SUBJECT;assert.deepEqual(cfg,base);
  assert.notEqual(x.run(mode,'fixture-subject-123').status,0); // refuses overwrite
 }
});
test('requires a separate new database with no other inventory changes; no email-based activation',t=>{
 const x=setup(t);
 assert.notEqual(x.run('on','').status,0);
 assert.notEqual(x.run('on','owner@example.invalid').status,0);
 assert.notEqual(x.run('off','',x.before,x.before).status,0);
 assert.notEqual(x.run('off','',x.before,[...x.after,{name:'other',uuid:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'}]).status,0);
 assert.notEqual(x.run('off','',x.before,x.after.map(r=>r.name==='shubhavele-founder-qa'?{...r,uuid:x.before[0].uuid}:r)).status,0);
 assert.notEqual(x.run('off','',x.before,x.after.map((r,i)=>i===0?{...r,name:'different-existing-name'}:r)).status,0);
});
test('refuses to generate from a changed Studio baseline',t=>{
 const x=setup(t);const f=join(x.dir,paths[0]);writeFileSync(f,readFileSync(f,'utf8')+'\n');
 assert.notEqual(x.run('off').status,0);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
const generator=new URL('./generate-workbench-release.mjs',import.meta.url);
const account='a'.repeat(32), database='00000000-0000-4000-8000-000000000001', version='00000000-0000-4000-8000-000000000002';
function fixture(){
 const vars={APP_ENV:'production',APP_ORIGIN:'https://shubhavele.life',APP_PRIMARY_HOST_TARGET:'apex-primary',AUTH_PRODUCTION_APPROVED:'true',OPERATOR_TOTP_ENABLED:'true',OPERATOR_MFA_MODE:'native-owner',SUPER_ADMIN_ENABLED:'false',OPERATOR_TOTP_OWNER_ID:'fixture-owner',GOOGLE_CLIENT_ID:'example-google-client',AUTH_FROM:'fixture@example.invalid'};
 const b=Object.entries(vars).map(([name,text])=>({name,type:'plain_text',text}));
 b.push(...['GOOGLE_CLIENT_SECRET','AUTH_EMAIL_OUTBOX_KEY','BETTER_AUTH_SECRET','RESEND_API_KEY'].map(name=>({name,type:'secret_text'})),{name:'OPERATOR_ACCESS',type:'service',service:'shubhavele-live-operator-access'},{name:'DB',type:'d1',database_id:database},...['DRAFTS','PUBLIC_ASSETS','PUBLISHED_HTML'].map(name=>({name,type:'r2_bucket',bucket_name:'fixture-'+name.toLowerCase()})));
 return {metadata:{id:version,resources:{bindings:b,script_runtime:{compatibility_date:'2026-12-10',compatibility_flags:['nodejs_compat']}}},target:{account_id:account,active_version_id:version,app_database_id:database,app_database_name:'shubhavele-live-app'}};
}
function run(mutator=()=>{}){
 const dir=mkdtempSync(join(tmpdir(),'native-admin-release-test-'));
 const f=fixture();mutator(f);
 mkdirSync(join(dir,'workers','application'),{recursive:true});writeFileSync(join(dir,'workers','application','index.mjs'),'export default {}');
 writeFileSync(join(dir,'meta.json'),JSON.stringify(f.metadata));writeFileSync(join(dir,'target.json'),JSON.stringify(f.target));
 const out=join(dir,'output'); const result=spawnSync(process.execPath,[generator.pathname,join(dir,'meta.json'),join(dir,'target.json'),dir,out],{encoding:'utf8'});
 return {f,out,result,cleanup:()=>rmSync(dir,{recursive:true,force:true})};
}
test('preserve verified auth/resource bindings and isolate intentional flags',()=>{const x=run();try{assert.equal(x.result.status,0,x.result.stderr);const a=JSON.parse(readFileSync(join(x.out,'native-controls-locked.json'))),b=JSON.parse(readFileSync(join(x.out,'native-controls-no-grants.json')));assert.equal(a.vars.GOOGLE_CLIENT_ID,b.vars.GOOGLE_CLIENT_ID);assert.equal(a.vars.AUTH_FROM,b.vars.AUTH_FROM);assert.equal(a.vars.OPERATOR_TOTP_OWNER_ID,b.vars.OPERATOR_TOTP_OWNER_ID);assert.equal(a.vars.SUPER_ADMIN_ENABLED,'false');assert.equal(b.vars.SUPER_ADMIN_ENABLED,'true');for(const k of ['OPERATOR_PRICING_UI_ENABLED','NATIVE_SUPPORT_CASE_ENABLED','NATIVE_TEMPLATE_REVIEW_ENABLED']){assert.equal(a.vars[k],'false');assert.equal(b.vars[k],'true')}assert.deepEqual(a.d1_databases,b.d1_databases);assert.deepEqual(a.r2_buckets,b.r2_buckets);assert.deepEqual(a.services,b.services);assert.equal(a.routes,undefined);assert.equal(a.workers_dev,false);assert.equal(a.preview_urls,false);assert.ok(!x.result.stdout.includes('fixture-owner'));}finally{x.cleanup()}});
for(const [name,change] of [['wrong target',x=>x.target.app_database_id=version],['missing Google Client ID',x=>x.metadata.resources.bindings.find(b=>b.name==='GOOGLE_CLIENT_ID').text=''],['unexpected extra permission flag',x=>x.metadata.resources.bindings.push({name:'NATIVE_SUPPORT_CASE_ENABLED',type:'plain_text',text:'true'})],['mismatched active version',x=>x.target.active_version_id=database],['missing owner',x=>x.metadata.resources.bindings.find(b=>b.name==='OPERATOR_TOTP_OWNER_ID').text='']]){
 test('fails closed: '+name,()=>{const x=run(change);try{assert.notEqual(x.result.status,0);assert.equal(existsSync(x.out),false)}finally{x.cleanup()}});
}

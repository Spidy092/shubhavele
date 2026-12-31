import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {customerSettingsPage} from '../workers/application/admin-customer-settings.mjs';
import {CUSTOMER_PLANNING_SETTING_KEYS} from '../workers/application/customer-planning.mjs';
import {ASSISTED_SUGGESTION_KEYS} from '../src/studio/assisted-suggestion-review.mjs';
import admin from '../workers/operator-access/settings/customer-admin.mjs';

const owner='fictional-policy-reference-owner',origin='https://fiction.invalid',path='/admin/customer-settings/';
const flags={CUSTOMER_POLICY_PUBLICATION:'enabled',NATIVE_POLICY_SAVE:'enabled',OPERATOR_TOTP_OWNER_ID:owner,OPERATOR_NATIVE_OWNER_ID:owner};
const groups=['planning','suggestions','registrationDraft'];
const unavailable=()=>Response.json({error:'settings_unavailable'},{status:503});
async function ddl(db,file){let buf='',trigger=false;for(const line of (await readFile(file,'utf8')).split(/\r?\n/)){
 const v=line.trim();if(!v||v.startsWith('--'))continue;buf+=line+'\n';if(/\bBEGIN\b/i.test(v))trigger=true;
 if(trigger&&/\bEND\s*;$/i.test(v)||!trigger&&v.endsWith(';')){await db.prepare(buf.trim()).run();buf='';trigger=false;}
 }if(buf.trim())await db.prepare(buf.trim()).run();}
async function fixture(t){
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'policy-group-fault',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));
 t.after(()=>mf.dispose());const DB=await mf.getD1Database('DB','policy-group-fault');
 for(const name of ['0001_operator_access.sql','0002_native_dashboard.sql','0004_business_settings.sql'])await ddl(DB,'workers/operator-access/migrations/'+name);
 await ddl(DB,'workers/operator-access/optional-migrations/customer-publication/0001.sql');
 const seededAt=Date.now()-60000;
 await DB.prepare("INSERT INTO operator_subjects(subject,role,active,mfa_enrolled_at,enrolled_by,created_at) VALUES(?,'super_admin',1,?,'fixture',?)").bind(owner,seededAt,seededAt).run();
 await DB.prepare("INSERT INTO operator_settings_scopes(subject,action,granted_by,granted_at) VALUES(?,'settings.read','fixture',?)").bind(owner,seededAt).run();
 const planning=CUSTOMER_PLANNING_SETTING_KEYS.map(key=>({key,value:key.endsWith('_enabled')?true:key.endsWith('_currency')?'INR':key.endsWith('_minor_unit_precision')?2:key.endsWith('_amount_limit_minor')?12345:key.endsWith('_entry_limit')?17:42,revision:1,recordedAt:seededAt}));
 const suggestions=ASSISTED_SUGGESTION_KEYS.map(key=>({key,value:true,revision:1,recordedAt:seededAt}));
 const payloads=[planning,suggestions,{enabled:false,revision:1,recordedAt:seededAt}];
 for(let i=0;i<groups.length;i++)await DB.prepare('INSERT INTO customer_policy_publications(kind,revision,payload,actor,operation,recorded_at) VALUES(?,1,?,?,?,?)').bind(groups[i],JSON.stringify(payloads[i]),owner,'fictional-seed-'+i,seededAt).run();
 const opEnv={...flags,APP_ENV:'production',OPERATOR_BUSINESS_SETTINGS_ENABLED:'true',DB};
 const reads=[];
 async function snapshot(){
  const tables=['operator_subjects','operator_settings_scopes','operator_business_settings_versions','customer_policy_publications'];
  const rows={};for(const name of tables)rows[name]=(await DB.prepare('SELECT * FROM '+name).all()).results;
  return JSON.stringify(rows);
 }
 async function render({faults={},correctOwner=true,finalProof='same'}={}){
  const now=Date.now(),proof={subject:owner,sessionId:'fictional-local-assurance',issuedAt:now-100,expiresAt:now+10000};
  let assuranceReads=0;
  const response=await customerSettingsPage(new Request(origin+path),{...flags,CUSTOMER_POLICY_ADMIN:{async fetch(req){
   const input=await req.clone().json();reads.push(input);
   assert.equal(input.action,'readCustomerPolicy');assert.equal(input.subject,owner);assert.ok(groups.includes(input.group));
   if(Object.hasOwn(faults,input.group))return faults[input.group](()=>admin.fetch(req,opEnv));
   return admin.fetch(req,opEnv);
  }}},()=>({id:correctOwner?owner:'fictional-unrelated-user',emailVerified:true}),()=>{
   if(++assuranceReads===1||finalProof==='same')return proof;
   if(finalProof==='changed')return {...proof,sessionId:'fictional-replaced-session'};
   if(finalProof==='expired')return {...proof,expiresAt:Date.now()-1};
   return null;
  });
  return {response,assuranceReads};
 }
 return {DB,reads,snapshot,render};
}
const forms=html=>[...html.matchAll(/<form method="post" data-policy="([^"]+)"/g)].map(m=>m[1]);
const labels={planning:'Planning modules',suggestions:'Optional AI suggestions',registrationDraft:'Registration drafts'};
async function assertDenied(f,options={}){
 const result=await f.render(options);assert.equal(result.response.status,403);
 const html=await result.response.text();assert.equal(html,'Settings unavailable.');assert.equal(forms(html).length,0);
 return result;
}
test('native D1 scoped settings preserve independently authorized siblings only for exact known unavailable group',{timeout:90000},async t=>{
 const f=await fixture(t),before=await f.snapshot();
 await assertDenied(f,{correctOwner:false});assert.equal(f.reads.length,0);
 const control=await f.render();assert.equal(control.response.status,200);assert.equal(control.assuranceReads,2);
 assert.deepEqual(forms(await control.response.text()),groups);
 for(const failed of [['suggestions'],['planning'],['registrationDraft'],['suggestions','registrationDraft']]){
  const faults=Object.fromEntries(failed.map(group=>[group,unavailable]));
  const result=await f.render({faults});
  assert.equal(result.response.status,200,'known scoped 503 preserves successful siblings');
  assert.equal(result.assuranceReads,2,'final fresh assurance still required');
  assert.equal(result.response.headers.get('cache-control'),'private, no-store');
  const html=await result.response.text();
  assert.deepEqual(forms(html),groups.filter(g=>!failed.includes(g)));
  for(const group of failed){
   assert.ok(html.includes('<section aria-label="'+labels[group]+' unavailable"><h2>'+labels[group]+'</h2>'));
   assert.ok(!forms(html).includes(group));
  }
 }
 const failures=[
  {suggestions:()=>Response.json({error:'settings_scope_required'},{status:403})},
  {suggestions:()=>Response.json({error:'unknown'},{status:503})},
  {suggestions:()=>Response.json({error:'settings_unavailable',value:'fictional-private-marker'},{status:503})},
  {suggestions:()=>new Response(null,{status:503})},
  {suggestions:()=>new Response('{',{status:503,headers:{'content-type':'application/json'}})},
  {suggestions:()=>new Response(null,{status:502})},
  {suggestions:()=>{throw Error('fictional unknown transport outcome')}},
  {suggestions:()=>Response.json({group:'planning',revision:0,publication:null})},
  {suggestions:()=>Response.json({group:'suggestions',revision:1,publication:[]})},
  {suggestions:()=>Response.json({group:'suggestions',revision:0,publication:null,unexpected:true})},
  {suggestions:()=>new Response('{',{status:200,headers:{'content-type':'application/json'}})},
  Object.fromEntries(groups.map(g=>[g,unavailable]))
 ];
 for(const faults of failures)await assertDenied(f,{faults});
 for(const finalProof of ['changed','expired','missing']){
  const result=await assertDenied(f,{faults:{suggestions:unavailable},finalProof});
  assert.equal(result.assuranceReads,2);
 }
 assert.equal(await f.snapshot(),before,'no settings/grants/publication mutations');
 // Actual D1 scope revocation, not a synthetic response, denies every group.
 await f.DB.prepare("UPDATE operator_settings_scopes SET revoked_at=? WHERE subject=? AND action='settings.read'").bind(Date.now(),owner).run();
 const revoked=await f.snapshot();await assertDenied(f,{faults:{suggestions:unavailable}});
 assert.equal(await f.snapshot(),revoked);
 assert.ok(f.reads.every(x=>x.action==='readCustomerPolicy'));
 console.log('Known 503 siblings only; control, four partial cases, 12 malformed/denied/all-unavailable, three stale final proofs, real revoked D1 scope; no policy mutation');
});
test('native D1 Admin settings render only values accepted by existing published policy readers',{timeout:90000},async t=>{
 const f=await fixture(t),before=await f.snapshot();
 // Each damaged response starts with the actual authorized native D1 read;
 // the projection changes only after receipt, not in the policy or ledger.
 const changed=(group,modify)=>({[group]:async readActual=>{
  const real=await readActual();assert.equal(real.status,200);const data=await real.json();
  return Response.json({...data,publication:modify(data.publication)});
 }});
 const update=(rows,key,value)=>rows.map(row=>row.key===key?{...row,value}:row);
 const enabledRegistration=prior=>({enabled:true,revision:prior.revision,recordedAt:prior.recordedAt,
  currency:'INR',precision:2,minTicketMinor:100,maxTicketMinor:1000,maxCapacity:10,quantityLimit:2,feeMinor:0,
  feePayer:'organizer',feeBasis:'per_registration',reservationTtlMs:60000,maxDeadlineHorizonMs:600000,
  nameLimit:30,maxEvents:2,allowDuplicateNames:false});
 const validNull=await f.render({faults:changed('planning',rows=>update(rows,'planning.tasks_entry_limit',null))});
 assert.equal(validNull.response.status,200);
 const validNullHtml=await validNull.response.text();
 assert.ok(validNullHtml.includes('name="planning.tasks_entry_limit" value=""'));
 assert.ok(validNullHtml.includes('data-policy="registrationDraft" data-revision="1"'));
 assert.ok(validNullHtml.includes('value="false" selected'));
 const validEnabled=await f.render({faults:changed('registrationDraft',enabledRegistration)});
 assert.equal(validEnabled.response.status,200);
 assert.match(await validEnabled.response.text(),/name="maxCapacity" value="10"/);
 const invalid=[
  ['planning null toggle','planning',rows=>update(rows,'planning.tasks_enabled',null)],
  ['planning negative limit','planning',rows=>update(rows,'planning.tasks_entry_limit',-1)],
  ['planning fractional limit','planning',rows=>update(rows,'planning.tasks_entry_limit',1.5)],
  ['planning malformed currency','planning',rows=>update(rows,'planning.budgets_currency','not-a-currency')],
  ['planning out-of-range precision','planning',rows=>update(rows,'planning.budgets_minor_unit_precision',10)],
  ['planning future recorded time','planning',rows=>rows.map((row,index)=>index?row:{...row,recordedAt:Date.now()+600000})],
  ['suggestions null toggle','suggestions',rows=>update(rows,ASSISTED_SUGGESTION_KEYS[0],null)],
  ['suggestions future recorded time','suggestions',rows=>rows.map((row,index)=>index?row:{...row,recordedAt:Date.now()+600000})],
  ['registration disabled future recorded time','registrationDraft',prior=>({...prior,recordedAt:Date.now()+600000})],
  ['registration enabled null flag','registrationDraft',prior=>({...enabledRegistration(prior),enabled:null})],
  ['registration enabled invalid limit order','registrationDraft',prior=>({...enabledRegistration(prior),minTicketMinor:2000})],
  ['registration enabled null duplicate policy','registrationDraft',prior=>({...enabledRegistration(prior),allowDuplicateNames:null})],
  ['registration enabled invalid precision','registrationDraft',prior=>({...enabledRegistration(prior),precision:3})]
 ];
 const observed=[];
 for(const [label,group,modify] of invalid){
  const result=await f.render({faults:changed(group,modify)});
  const html=await result.response.text();
  observed.push({label,status:result.response.status,unavailable:html==='Settings unavailable.',forms:forms(html).length});
 }
 console.log('Current read semantic checks',JSON.stringify(observed));
 assert.equal(await f.snapshot(),before,'all read checks preserve settings/publications/grants');
 assert.ok(f.reads.every(x=>x.action==='readCustomerPolicy'),'no save or other operation');
 assert.ok(observed.every(x=>x.status===403&&x.unavailable&&x.forms===0),JSON.stringify(observed));
});
test('mounted Admin settings group outage has usable sibling forms and inert guidance at mobile and desktop',{timeout:90000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Exact local browser executable required');
 const f=await fixture(t),before=await f.snapshot(),unexpected=[],errors=[];
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});t.after(()=>browser.close());
 const cases=[[390,true,'control'],[1440,true,'control'],[390,true,'fault'],[1440,true,'fault'],[390,false,'fault'],[390,true,'stale'],[1440,true,'stale']];
 for(const [width,javaScriptEnabled,mode] of cases){
  const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',javaScriptEnabled});
  try{
   await ctx.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.origin!==origin||req.method()!=='GET'){unexpected.push(req.method()+' '+u.href);return route.abort();}
    if(['/admin-policy-save.mjs','/admin-policy-dirty-status.mjs'].includes(u.pathname))return route.fulfill({contentType:'text/javascript',body:await readFile('public'+u.pathname,'utf8')});
    if(u.pathname!==path)return route.abort();
    const {response}=await f.render({faults:mode==='control'?{}:{suggestions:unavailable},finalProof:mode==='stale'?'changed':'same'});
    return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
   });
   const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
   const response=await page.goto(origin+path);
   if(mode==='stale'){
    assert.equal(response.status(),403);await expect(page.locator('form[data-policy]')).toHaveCount(0);
    await expect(page.locator('body')).toHaveText('Settings unavailable.');
   }else{
    assert.equal(response.status(),200);
    const expected=mode==='control'?groups:['planning','registrationDraft'];
    assert.deepEqual(await page.locator('form[data-policy]').evaluateAll(fs=>fs.map(form=>form.dataset.policy)),expected);
    if(mode==='fault'){
     const region=page.getByRole('region',{name:'Optional AI suggestions unavailable',exact:true});
     await expect(region).toBeVisible();
     await expect(region.getByText('These settings could not be loaded. No changes can be made in this section right now. If you have unsaved changes in other available sections, save them before reloading this page to retry.',{exact:true})).toBeVisible();
     await expect(region.locator('button,input,select,textarea,form,a,[role=button]')).toHaveCount(0);
     await expect(page.locator('form[data-policy="suggestions"]')).toHaveCount(0);
     await expect(page.locator('[name^="ai."]')).toHaveCount(0);
    }
    const planning=page.locator('form[data-policy="planning"]'),registration=page.locator('form[data-policy="registrationDraft"]');
    await expect(planning.locator('[name="planning.tasks_entry_limit"]')).toHaveValue('17');
    await expect(registration.locator('[name="enabled"]')).toHaveValue('false');
    if(javaScriptEnabled){
     await expect(planning.locator('button')).toBeEnabled();await expect(registration.locator('button')).toBeEnabled();
     await planning.locator('[name="planning.tasks_entry_limit"]').fill('18');
     await expect(planning.locator('output')).toHaveText('Unsaved changes.');
    }else for(const button of await page.locator('form[data-policy] button').all())await expect(button).toBeDisabled();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   }
   console.log('SA22 mounted',width,javaScriptEnabled?'JS':'scriptless',mode,response.status(),'forms',await page.locator('form[data-policy]').count());
  }finally{await ctx.close();}
 }
 assert.equal(await f.snapshot(),before);
 assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.ok(f.reads.every(x=>x.action==='readCustomerPolicy'));
});

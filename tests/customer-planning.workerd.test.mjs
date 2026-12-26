import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {CUSTOMER_PLANNING_SETTING_KEYS,normalizeCustomerPlanningPolicy,customerPlanningLocalEnabled,readCustomerPlanningCapabilities,readCustomerPlanning,writeCustomerPlanning} from '../workers/application/customer-planning.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';
const base=['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'];
const ordinary=s=>s.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean);
const optional=s=>s.split(/^-- @statement\s*$/m).slice(1).map(x=>x.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean);
const problem=(status,code)=>e=>e?.status===status&&e.code===code;
const fixtureValues={
 'planning.tasks_enabled':true,'planning.tasks_entry_limit':3,'planning.tasks_label_limit':40,
 'planning.seating_enabled':false,'planning.seating_entry_limit':2,'planning.seating_label_limit':30,
 'planning.accommodation_enabled':false,'planning.accommodation_entry_limit':2,'planning.accommodation_label_limit':30,
 'planning.budgets_enabled':true,'planning.budgets_entry_limit':3,'planning.budgets_label_limit':40,
 'planning.budgets_currency':null,'planning.budgets_minor_unit_precision':null,'planning.budgets_amount_limit_minor':null,
};
const fixtureRows=()=>CUSTOMER_PLANNING_SETTING_KEYS.map((key,i)=>({key,revision:i+1,value:fixtureValues[key],recordedAt:1}));
const snapshot=(rows=fixtureRows(),observedAt=100)=>({observedAt,rows});
const bounds={requestReceivedAt:90,now:110};

test('proposed trusted planning projection is complete, fresh and independently configurable; no guessed caps or currency',async()=>{
 const a=await normalizeCustomerPlanningPolicy(snapshot(),bounds);assert.equal(a.ok,true);
 assert.deepEqual(Object.fromEntries(Object.entries(a.modules).map(([m,v])=>[m,v.state])),{tasks:'configured',seating:'disabled',accommodation:'disabled',budgets:'incomplete'});
 assert.deepEqual(a.modules.tasks.limits,{entryLimit:3,labelLimit:40});
 assert.equal(Object.hasOwn(a.modules.budgets,'limits'),false);
 const rows=fixtureRows().reverse();const b=await normalizeCustomerPlanningPolicy(snapshot(rows,101),bounds);assert.equal(b.modules.tasks.configRef,a.modules.tasks.configRef);
 const enabled=rows.map(x=>x.key==='planning.seating_enabled'?{...x,revision:x.revision+1,value:true}:x);
 const c=await normalizeCustomerPlanningPolicy(snapshot(enabled),bounds);assert.equal(c.modules.seating.state,'configured');assert.equal(c.modules.tasks.configRef,a.modules.tasks.configRef);
 for(const bad of [undefined,snapshot(rows.slice(1)),snapshot([...rows.slice(1),rows[1]]),snapshot(rows.map((r,i)=>i===0?{...r,key:'unapproved.extra'}:r)),snapshot(rows.map((r,i)=>i===0?{...r,recordedAt:200}:r)),snapshot(rows.map((r,i)=>i===0?{...r,revision:0}:r)),snapshot(rows,89),snapshot(rows,111),snapshot(rows.map(r=>r.key==='planning.tasks_label_limit'?{...r,value:0}:r)),snapshot(rows.map(r=>r.key==='planning.tasks_enabled'?{...r,value:1}:r)),snapshot(rows.map(r=>r.key==='planning.budgets_minor_unit_precision'?{...r,value:100}:r))])assert.deepEqual(await normalizeCustomerPlanningPolicy(bad,bounds),{ok:false,error:'planning_configuration_unavailable'});
 const changed=rows.map(r=>r.key==='planning.tasks_label_limit'?{...r,revision:r.revision+1,value:null}:r);
 const d=await normalizeCustomerPlanningPolicy(snapshot(changed),bounds);assert.equal(d.modules.tasks.state,'incomplete');assert.equal(d.modules.seating.state,'disabled');
});

test('actual native owner-local selectable manual planning keeps separate task/group/budget rows and preserves source on disable', {timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),CUSTOMER_PLANNING_LOCAL:'true'};
 const {outputFiles}=await build({entryPoints:[resolve(root,'workers/application/index.mjs')],bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[],runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'planning-app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'app.mjs',contents:outputFiles[0].text}],bindings,
   d1Databases:['DB'],r2Buckets:{DRAFTS:'planning-empty-drafts',PUBLISHED_HTML:'planning-empty-live',PUBLIC_ASSETS:'planning-empty-assets'},outboundService:'planning-deny'},
  {name:'planning-deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(req,env){return env.RECORD.fetch(req)}}',serviceBindings:{RECORD(req){outgoing.push(new URL(req.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 t.after(async()=>{await runtime.dispose();assert.deepEqual(outgoing,[]);});
 const db=await runtime.getD1Database('DB','planning-app'),app=await runtime.getWorker('planning-app');
 for(const f of base)await db.batch(ordinary(await readFile(resolve(root,'workers/application/migrations',f),'utf8')).map(x=>db.prepare(x)));
 let cookie;
 const send=(path,method='GET',data)=>app.fetch(origin+path,{method,redirect:'manual',headers:{origin,...(cookie?{cookie}:{}),...(data===undefined?{}:{'content-type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)})});
 const json=async(r,status)=>{const res=await r;assert.equal(res.status,status,await res.clone().text());return res.json();};
 const email='fictional-manual-planning@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(send('/api/auth/sign-up/email','POST',{name:'Fictional planning owner',email,password}),200);
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
 assert.equal(mail.email,email);assert.equal(new URL(mail.url).origin,origin);
 const verified=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const signin=await send('/api/auth/sign-in/email','POST',{email,password});cookie=signin.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await json(signin,200);
 const session=await json(send('/api/auth/get-session?disableCookieCache=true'),200);assert.equal(session.user.emailVerified,true);assert.equal(session.session.userId,session.user.id);
 const ownerId=session.user.id,sessionId=session.session.id,env={...bindings,DB:db};
 const a=await json(send('/api/invitations','POST',{templateId:'naadu'}),201),b=await json(send('/api/invitations','POST',{templateId:'classic-ivory'}),201);
 const one=async(q,...args)=>db.prepare(q).bind(...args).first(),count=async table=>(await one('SELECT count(*) n FROM '+table)).n;
 const inviteRow=id=>one('SELECT * FROM invitations WHERE id=? AND owner_id=?',id,ownerId);
 const originalA=await inviteRow(a.id),originalB=await inviteRow(b.id);
 const request=new Request(origin+'/api/invitations/'+a.id+'/planning');
 assert.equal(customerPlanningLocalEnabled(env,request),true);assert.equal(customerPlanningLocalEnabled({...env,CUSTOMER_PLANNING_LOCAL:'false'},request),false);assert.equal(customerPlanningLocalEnabled({...env,APP_ENV:'production'},request),false);assert.equal(customerPlanningLocalEnabled(env,new Request('https://localhost:8790/')),false);
 let rows=fixtureRows(),calls=0,mode='fresh';
 const set=(key,value)=>{rows=rows.map(r=>r.key===key?{...r,value,revision:r.revision+1}:r);};
 // Fictional coherent settings read only (no private settings DB or actual
 // currency/limits/producer). Interface receives only server request time.
 const readPolicy=async args=>{assert.deepEqual(Object.keys(args),['requestReceivedAt']);calls++;return snapshot(structuredClone(rows),mode==='stale'?args.requestReceivedAt-1:Date.now());};
 const scope={request,ownerId,sessionId,invitationId:a.id,readPolicy};
 const beforeSchema=await readCustomerPlanningCapabilities(env,scope);assert.deepEqual(beforeSchema.modules.tasks,{available:false,state:'unavailable'});
 const ddl=await readFile(resolve(root,'workers/application/optional-migrations/customer-planning/0001.sql'),'utf8');await db.batch(optional(ddl).map(x=>db.prepare(x)));
 let caps=(await readCustomerPlanningCapabilities(env,scope)).modules;assert.equal(caps.tasks.available,true);assert.equal(caps.seating.state,'disabled');assert.equal(caps.accommodation.state,'disabled');assert.equal(caps.budgets.state,'incomplete');
 const tasksRef=caps.tasks.configRef,taskScope={...scope,module:'tasks'};
 const empty=await readCustomerPlanning(env,taskScope);assert.equal(empty.version,0);assert.equal(empty.selected,false);assert.deepEqual(empty.items,[]);assert.equal(await count('customer_planning_modules'),0);
 await assert.rejects(writeCustomerPlanning(env,{...taskScope,version:0,configRef:tasksRef,action:'save',items:[]}),problem(409,'planning_module_not_selected'));
 const selected=await writeCustomerPlanning(env,{...taskScope,version:0,configRef:tasksRef,action:'select',selected:true});assert.equal(selected.version,1);assert.equal(selected.selected,true);
 const taskItems=[{id:randomUUID(),label:'Fictional task one',done:false},{id:randomUUID(),label:'Fictional task two',done:true}];
 const saved=await writeCustomerPlanning(env,{...taskScope,version:1,configRef:tasksRef,action:'save',items:taskItems});assert.equal(saved.version,2);assert.deepEqual(saved.items,taskItems);
 const storedTask=await one('SELECT * FROM customer_planning_modules WHERE invitation_id=? AND owner_id=? AND module=?',a.id,ownerId,'tasks');
 await assert.rejects(writeCustomerPlanning(env,{...taskScope,version:1,configRef:tasksRef,action:'save',items:[]}),problem(409,'planning_version_changed'));
 assert.deepEqual(await one('SELECT * FROM customer_planning_modules WHERE invitation_id=? AND owner_id=? AND module=?',a.id,ownerId,'tasks'),storedTask);
 assert.equal((await readCustomerPlanning(env,{...taskScope,invitationId:b.id})).version,0);
 // Deliberately deselect, not delete underlying items; explicit reselect restores.
 const optedOut=await writeCustomerPlanning(env,{...taskScope,version:2,configRef:tasksRef,action:'select',selected:false});assert.equal(optedOut.version,3);assert.equal(optedOut.selected,false);assert.equal(optedOut.hasSavedItems,true);assert.deepEqual(optedOut.items,[]);
 const restored=await writeCustomerPlanning(env,{...taskScope,version:3,configRef:tasksRef,action:'select',selected:true});assert.equal(restored.version,4);assert.deepEqual(restored.items,taskItems);
 const preserved=await one('SELECT * FROM customer_planning_modules WHERE invitation_id=? AND owner_id=? AND module=?',a.id,ownerId,'tasks');
 // Independent modules become configured without changing tasks configRef.
 set('planning.seating_enabled',true);set('planning.accommodation_enabled',true);
 set('planning.budgets_currency','XTS');set('planning.budgets_minor_unit_precision',2);set('planning.budgets_amount_limit_minor',10000); // explicitly synthetic currency/limits only
 caps=(await readCustomerPlanningCapabilities(env,scope)).modules;assert.equal(caps.tasks.configRef,tasksRef);
 for(const [module,label] of [['seating','Fictional table A'],['accommodation','Fictional stay block']]){
  assert.equal(caps[module].available,true);const m={...scope,module},ref=caps[module].configRef;
  assert.equal((await readCustomerPlanning(env,m)).selected,false);
  await writeCustomerPlanning(env,{...m,version:0,configRef:ref,action:'select',selected:true});
  const item={id:randomUUID(),label};const result=await writeCustomerPlanning(env,{...m,version:1,configRef:ref,action:'save',items:[item]});
  assert.deepEqual(result.items,[item]);assert.equal(result.version,2);
  await assert.rejects(writeCustomerPlanning(env,{...m,version:2,configRef:ref,action:'save',items:[{...item,guestId:randomUUID()}]}),problem(400,'invalid_planning_items'));
 }
 const budgetScope={...scope,module:'budgets'},budgetRef=caps.budgets.configRef;
 await writeCustomerPlanning(env,{...budgetScope,version:0,configRef:budgetRef,action:'select',selected:true});
 const budgetItems=[{id:randomUUID(),label:'Fictional estimate',amountMinor:2500},{id:randomUUID(),label:'Fictional reserve',amountMinor:100}];
 const budget=await writeCustomerPlanning(env,{...budgetScope,version:1,configRef:budgetRef,action:'save',items:budgetItems});assert.equal(budget.version,2);assert.equal(budget.totalAmountMinor,2600);assert.equal(budget.limits.currency,'XTS');assert.equal(budget.limits.minorUnitPrecision,2);
 await assert.rejects(writeCustomerPlanning(env,{...budgetScope,version:2,configRef:budgetRef,action:'save',items:[{...budgetItems[0],amountMinor:10001}]}),problem(400,'invalid_planning_items'));
 const storedBudget=await one('SELECT * FROM customer_planning_modules WHERE invitation_id=? AND owner_id=? AND module=?',a.id,ownerId,'budgets');
 set('planning.budgets_minor_unit_precision',3);assert.deepEqual(await readCustomerPlanning(env,budgetScope),{available:false,state:'configuration_changed'});
 const changedBudget=(await readCustomerPlanningCapabilities(env,scope)).modules.budgets.configRef;
 await assert.rejects(writeCustomerPlanning(env,{...budgetScope,version:2,configRef:changedBudget,action:'save',items:budgetItems}),problem(409,'planning_configuration_changed'));
 assert.deepEqual(await one('SELECT * FROM customer_planning_modules WHERE invitation_id=? AND owner_id=? AND module=?',a.id,ownerId,'budgets'),storedBudget);
 set('planning.budgets_minor_unit_precision',2);assert.deepEqual((await readCustomerPlanning(env,budgetScope)).items,budgetItems);
 // Admin disables one module, no loss, independent other modules available.
 set('planning.tasks_enabled',false);assert.deepEqual(await readCustomerPlanning(env,taskScope),{available:false,state:'disabled'});
 await assert.rejects(writeCustomerPlanning(env,{...taskScope,version:4,configRef:tasksRef,action:'save',items:[]}),problem(409,'planning_module_unavailable'));
 assert.equal((await readCustomerPlanning(env,{...scope,module:'seating'})).available,true);
 assert.deepEqual(await one('SELECT * FROM customer_planning_modules WHERE invitation_id=? AND owner_id=? AND module=?',a.id,ownerId,'tasks'),preserved);
 set('planning.tasks_enabled',true);const reopened=await readCustomerPlanning(env,taskScope);assert.deepEqual(reopened.items,taskItems);assert.notEqual(reopened.configRef,tasksRef);
 await assert.rejects(writeCustomerPlanning(env,{...taskScope,version:4,configRef:tasksRef,action:'save',items:[]}),problem(409,'planning_configuration_changed'));
 mode='stale';assert.deepEqual(await readCustomerPlanning(env,taskScope),{available:false,state:'unavailable'});mode='fresh';
 // Config change during fresh action recheck denies before mutation.
 let reads=0;const changing=async q=>{if(++reads===2)set('planning.tasks_entry_limit',2);return readPolicy(q);};
 await assert.rejects(writeCustomerPlanning(env,{...taskScope,readPolicy:changing,version:4,configRef:reopened.configRef,action:'save',items:[taskItems[0]]}),problem(409,'planning_configuration_changed'));
 assert.deepEqual(await one('SELECT * FROM customer_planning_modules WHERE invitation_id=? AND owner_id=? AND module=?',a.id,ownerId,'tasks'),preserved);
 assert.equal(await count('customer_planning_modules'),4);assert.deepEqual(await inviteRow(a.id),originalA);assert.deepEqual(await inviteRow(b.id),originalB);
 for(const table of ['revisions','media','payment_orders','payment_captures','entitlements','preview_grants','publication_jobs','publication_live'])assert.equal(await count(table),0,table);
 assert.ok(calls>0);assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);assert.deepEqual(outgoing,[]);
 t.diagnostic('Actual verified fictional owner, independent explicit opt-in manual tasks, seating/accommodation labels and pinned minor-unit budget, stale/disabled/config-change denial, preserved rows/source, no guest/RSVP/import/payment/provider.');
});

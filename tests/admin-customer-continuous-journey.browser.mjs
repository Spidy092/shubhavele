import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {default as admin} from '../workers/operator-access/settings/customer-admin.mjs';
import {readFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,sep} from 'node:path';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {CUSTOMER_PLANNING_SETTING_KEYS} from '../workers/application/customer-planning.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';
const dist=resolve(process.env.CUSTOMER_NATIVE_DIST||resolve(root,'dist'));
const modulePath=(id,m)=>'/api/invitations/'+id+'/planning/'+m;
const api=id=>'/api/invitations/'+id;
const excluded=['revisions','payment_orders','payment_captures','entitlements','publication_jobs','publication_live','preview_grants','media'];

test('continuous fictional Admin Save publication reaches actual Customer planning UI',{timeout:240000},async t=>{
 const base={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex')};

 const bundler=async entry=>(await build({entryPoints:[resolve(root,entry)],bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']})).outputFiles[0].text;
 const appCode=await bundler('workers/application/index.mjs'),serviceCode=await bundler('workers/operator-access/settings/customer-service.mjs'),adminCode=await bundler('workers/operator-access/settings/customer-admin.mjs');
 const fictional='fictional-published-settings-owner',operatorEnv={APP_ENV:'development',CUSTOMER_POLICY_PUBLICATION:'enabled',OPERATOR_BUSINESS_SETTINGS_ENABLED:'true',OPERATOR_NATIVE_OWNER_ID:fictional};
 const egress=[],appSpec=(name,flags,hasBinding=true)=>({name,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'app.mjs',contents:appCode}],bindings:{...base,...flags},d1Databases:{DB:'customer-disposable'},r2Buckets:{DRAFTS:'local-drafts',PUBLISHED_HTML:'local-live',PUBLIC_ASSETS:'local-assets'},...(hasBinding?{serviceBindings:{CUSTOMER_POLICY_SERVICE:'publication'}}:{}),outboundService:'deny'});
 const flags={CUSTOMER_POLICY_PUBLICATION:'enabled',CUSTOMER_PLANNING_LOCAL:'true',EVENT_REGISTRATION_DRAFT_LOCAL:'false'};
 const dir='workers/operator-access/settings/',adminBase={compatibilityDate:'2026-12-10'};
 const modules=paths=>Promise.all(paths.map(async path=>({type:'ESModule',path,contents:await readFile(resolve(root,path),'utf8')})));
 const owner={...operatorEnv,APP_ENV:'production',NATIVE_POLICY_SAVE:'enabled',OPERATOR_TOTP_OWNER_ID:fictional,
 OPERATOR_MFA_MODE:'native-owner',APP_ORIGIN:'https://shubhavele.life'};
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[appSpec('on',flags),{...adminBase,name:'admin-browser',bindings:owner,serviceBindings:{CUSTOMER_POLICY_ADMIN:'admin-writer'},modules:[{type:'ESModule',path:'fixture.mjs',contents:`
 import {customerSettingsPage} from './workers/application/admin-customer-settings.mjs';
 import {handlePolicySave} from './workers/application/admin-policy-save.mjs';
 // Existing explicitly simulated assurance fixture, not a native enrollment.
 export default {async fetch(req,env){
   const now=Date.now(),user=()=>({id:'fictional-published-settings-owner',emailVerified:true}),
   proof=()=>({subject:'fictional-published-settings-owner',sessionId:'fake',issuedAt:now-100,expiresAt:now+10000});
   if(req.method==='GET')return customerSettingsPage(req,env,user,proof);
   return handlePolicySave(new Request(env.APP_ORIGIN+'/api/super-admin/customer-policy',{
     method:'POST',headers:{origin:env.APP_ORIGIN,'content-type':'application/json',
       'sec-fetch-site':'same-origin','x-policy-action':'save'},body:await req.text()}),env,user,proof);
 }};`},...await modules([dir+'customer-submission.mjs','workers/application/admin-policy-save.mjs',
      'workers/application/admin-customer-settings.mjs','src/lib/admin-setting-form-state.mjs',
      'src/lib/admin-registration-presentation.mjs','workers/application/customer-planning.mjs',
      'workers/application/customer-policy-readers.mjs','src/studio/assisted-suggestion-review.mjs'])],outboundService:'deny'},
 {...adminBase,name:'admin-writer',bindings:{...owner,OPERATOR_BUSINESS_SETTINGS_ENABLED:'true'},d1Databases:{DB:'operator-disposable'},modules:[{type:'ESModule',path:'writer.mjs',contents:adminCode}],outboundService:'deny'},{name:'publication',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'publication.mjs',contents:serviceCode}],bindings:operatorEnv,d1Databases:{DB:'operator-disposable'},outboundService:'deny'},{name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(req,env){return env.DENY.fetch(req)}}',serviceBindings:{DENY(req){egress.push(new URL(req.url).hostname);return new Response(null,{status:502})}}}]}));
 t.after(async()=>{await runtime.dispose();assert.deepEqual(egress,[])});
 const on=await runtime.getWorker('on'),adminBrowser=await runtime.getWorker('admin-browser'),publication=await runtime.getWorker('publication'),db=await runtime.getD1Database('DB','on'),op=await runtime.getD1Database('DB','publication');
 // Existing controller native fixture only: the browser never receives this
 // disposable server-trusted envelope, operator D1 or private service entry.
 async function ddl(target,file){const sql=await readFile(resolve(root,file),'utf8');let buf='',tr=false;for(const line of sql.split(/\r?\n/)){const v=line.trim();if(!v||v.startsWith('--'))continue;buf+=line+'\n';if(/\bBEGIN\b/i.test(v))tr=true;if(tr&&/\bEND\s*;$/i.test(v)||!tr&&v.endsWith(';')){await target.prepare(buf.trim()).run();buf='';tr=false;}}if(buf.trim())await target.prepare(buf.trim()).run();}
 for(const n of ['0001_operator_access.sql','0002_native_dashboard.sql','0004_business_settings.sql'])await ddl(op,'workers/operator-access/migrations/'+n);
 await ddl(op,'workers/operator-access/optional-migrations/customer-publication/0001.sql');
 const now=Date.now();
 await op.prepare("INSERT INTO operator_subjects (subject,role,active,mfa_enrolled_at,enrolled_by,created_at) VALUES (?, 'super_admin',1,?,'cli',?)").bind(fictional,now-60000,now-60000).run();
 await op.prepare("INSERT INTO operator_settings_scopes(subject,action,granted_by,granted_at) VALUES (?,'settings.read','cli',?),(?,'settings.edit','cli',?)").bind(fictional,now-60000,fictional,now-60000).run();
 const publish=async(group,value,expectedRevision)=>{const r=await admin.fetch(new Request('https://operator.internal/business-settings',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({subject:fictional,issuedAt:Date.now()-100,expiresAt:Date.now()+10000,action:'publishCustomerPolicy',group,operation:randomUUID(),expectedRevision,value})}),{...operatorEnv,DB:op});assert.equal(r.status,201,await r.clone().text());assert.deepEqual(await r.json(),{group,revision:expectedRevision+1});};
 const values=Object.fromEntries(CUSTOMER_PLANNING_SETTING_KEYS.map(k=>[k,k.endsWith('_enabled')?false:k.endsWith('_currency')?'INR':k.endsWith('_label_limit')?80:k.endsWith('_entry_limit')?3:k.endsWith('_precision')?2:10000]));
 for(const n of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){const sql=await readFile(resolve(root,'workers/application/migrations',n),'utf8');await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));}
 for(const file of ['customer-planning/0001.sql']){const sql=await readFile(resolve(root,'workers/application/optional-migrations',file),'utf8');await db.batch(sql.split(/^-- @statement\s*$/m).slice(1).map(x=>x.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean).map(x=>db.prepare(x)));}
 const json=async(res,status)=>{assert.equal(res.status,status,await res.clone().text());return res.json()};
 const one=(q,...a)=>db.prepare(q).bind(...a).first(),all=async(q,...a)=>(await db.prepare(q).bind(...a).all()).results;
 const send=(worker,cookie,path,method='GET',body)=>worker.fetch(origin+path,{method,redirect:'manual',headers:{origin,...(cookie?{cookie}:{}),...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 async function account(label){const email='published-config-'+label+'@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');await json(await send(on,null,'/api/auth/sign-up/email','POST',{name:'Fictional config '+label,email,password}),200);const mail=await readAuthEmail(base,await one("SELECT * FROM auth_email_outbox WHERE purpose='verify' ORDER BY created_at DESC LIMIT 1"));assert.equal(mail.email,email);assert.equal(new URL(mail.url).origin,origin);const verified=await on.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();const auth=await send(on,null,'/api/auth/sign-in/email','POST',{email,password});const cookie=auth.headers.getSetCookie().find(x=>x.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await json(auth,200);return {cookie,owner:(await json(await send(on,cookie,'/api/auth/get-session?disableCookieCache=true'),200)).user};}
 const a=await account('one');assert.equal(a.owner.emailVerified,true);
 const inv=await json(await send(on,a.cookie,'/api/invitations','POST',{templateId:'naadu'}),201);
 const task=modulePath(inv.id,'tasks');
 const readPublication=async()=>json(await publication.fetch('https://publication.internal/planning'),200);
 const current=async()=> (await readPublication()).rows.find(r=>r.key==='planning.tasks_enabled');
 const readDetail=async()=>json(await send(on,a.cookie,api(inv.id)),200);
 const snapshot=()=>all('SELECT * FROM invitations ORDER BY id'),original=await snapshot();
 const baseline=await Promise.all(excluded.map(table=>one('SELECT count(*) n FROM '+table)));
 assert.equal((await readDetail()).planning,undefined);
 await publish('planning',values,0);
 assert.equal((await current()).revision,1);
 const before=(await readDetail()).planning?.modules?.tasks;
 assert.notEqual(before?.available,true);
 const browser=await chromium.launch({headless:true,executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 t.after(()=>browser.close());
 const adminOrigin='https://fiction.invalid',adminCtx=await browser.newContext({serviceWorkers:'block'});
 t.after(()=>adminCtx.close());
 const unexpected=[],pageErrors=[];let browserWrites=0;
 await adminCtx.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin!==adminOrigin){unexpected.push('outside admin '+url.origin);return route.abort();}
   if(['/admin-policy-save.mjs','/admin-policy-dirty-status.mjs'].includes(url.pathname))return route.fulfill({
      contentType:'text/javascript',body:await readFile(resolve(root,'public'+url.pathname),'utf8')});
   if(!['/admin/customer-settings/','/api/super-admin/customer-policy'].includes(url.pathname)){return route.abort();}
   if(url.pathname==='/api/super-admin/customer-policy'&&req.method()==='POST')browserWrites++;
   const res=await adminBrowser.fetch('https://localhost'+url.pathname,{method:req.method(),body:req.postData()??undefined});
   return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:await res.text()});
 });
 const adminPage=await adminCtx.newPage();adminPage.on('pageerror',e=>pageErrors.push(e.message));adminPage.setDefaultTimeout(20000);
 await adminPage.goto(adminOrigin+'/admin/customer-settings/');
 const form=adminPage.locator('[data-policy=planning]'),limit=form.locator('[name="planning.tasks_enabled"]'),save=form.getByRole('button',{name:'Save planning modules'});
 await expect(limit).toHaveValue('false');
 await limit.selectOption('true');await save.click();
 await expect(form.locator('output')).toHaveText('Saved revision 2.');
 await expect(form.locator('legend + p')).toHaveText('Current revision 2.');
 assert.equal(browserWrites,1);
 const persisted=await current();assert.equal(persisted.value,true);assert.equal(persisted.revision,2);
 const committed=(await readDetail()).planning.modules.tasks;
 assert.equal(committed.limits.labelLimit,80);assert.equal(committed.available,true);
 await limit.selectOption('false');await expect(form.locator('output')).toHaveText('Unsaved changes.');
 await expect(form.locator('legend + p')).toHaveText('Current revision 2.');
 assert.equal(browserWrites,1);assert.deepEqual(await current(),persisted);

 // Fresh separate ordinary Customer context, actual application Worker + private read binding.
 const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
 t.after(()=>ctx.close());const i=a.cookie.indexOf('=');await ctx.addCookies([{name:a.cookie.slice(0,i),value:a.cookie.slice(i+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 const reads=[];
 await ctx.route('**/*',async route=>{const req=route.request(),u=new URL(req.url()),method=req.method();
   if(u.origin!==origin){unexpected.push('outside '+u.origin);return route.abort();}
   if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(u.pathname)||u.pathname.startsWith('/api/save-date/scene-assets/'))return route.abort();
   if(method!=='GET'){unexpected.push(method+' '+u.pathname);return route.abort();}
   if(u.pathname.startsWith('/api/')){const h=await req.allHeaders();delete h['content-length'];const res=await on.fetch(req.url(),{method,headers:h,redirect:'manual'});
     const body=Buffer.from(await res.arrayBuffer());if(u.pathname===task)reads.push({status:res.status,result:JSON.parse(body)});
     const headers=Object.fromEntries(res.headers);delete headers['content-length'];delete headers['content-encoding'];return route.fulfill({status:res.status,headers,body});}
   try{let file=resolve(dist,'.'+decodeURIComponent(u.pathname));assert.ok(file.startsWith(dist+sep));if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}catch{return route.fulfill({status:404,body:''});}
 });
 const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(e.message));page.setDefaultTimeout(20000);
 await page.goto(origin+'/app/?invitation='+inv.id,{waitUntil:'domcontentloaded'});
 await expect(page.locator('#draft-form')).toBeVisible();
 await expect(page.locator('#customer-planning-panel')).toBeVisible();
 await page.locator('#customer-planning-modules [data-planning-module="tasks"]').click();
 await expect(page.locator('#customer-planning-detail')).toBeVisible();
 await expect(page.locator('#customer-planning-select')).toBeEnabled();
 assert.equal(reads.at(-1).status,200);
 assert.equal(reads.at(-1).result.limits.labelLimit,80);
 assert.equal(reads.at(-1).result.configRef,committed.configRef);
 // Existing fixture's second trusted writer emulates concurrent ordinary Admin edit.
 await publish('planning',{...values,'planning.tasks_enabled':true,'planning.tasks_label_limit':70},2);
 await save.click();await expect(form.locator('output')).toContainText('Settings changed');
 assert.equal(await limit.inputValue(),'false');
 const afterConflict=browserWrites;assert.equal(afterConflict,2);
 await limit.selectOption('true');await expect(form.locator('output')).toContainText('Settings changed');
 await expect(save).toBeDisabled();assert.equal(browserWrites,afterConflict);
 assert.deepEqual(await current(),persisted);
 const later=(await readPublication()).rows.find(r=>r.key==='planning.tasks_label_limit');
 assert.equal(later.value,70);assert.equal(later.revision,3);
 assert.deepEqual(await snapshot(),original);
 assert.deepEqual(await Promise.all(excluded.map(table=>one('SELECT count(*) n FROM '+table))),baseline);
 assert.deepEqual(unexpected,[]);assert.deepEqual(pageErrors,[]);assert.deepEqual(egress,[]);
 t.diagnostic('Continuous fictional Admin browser save (simulated assurance), same native operator D1 publication, actual ordinary Customer Worker and fresh Customer browser UI; no hosted activation.');
});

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
import {ASSISTED_SUGGESTION_KEYS} from '../src/studio/assisted-suggestion-review.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';
const dist=resolve(process.env.CUSTOMER_NATIVE_DIST||resolve(root,'dist'));
const api=id=>'/api/invitations/'+id;
const excluded=['revisions','payment_orders','payment_captures','entitlements','publication_jobs','publication_live','preview_grants','media'];

test('continuous fictional Admin Save publication reaches actual Customer read-only suggestion status',{timeout:240000},async t=>{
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
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[appSpec('on',flags),appSpec('off',{...flags,CUSTOMER_POLICY_PUBLICATION:'disabled'},false),{...adminBase,name:'admin-browser',bindings:owner,serviceBindings:{CUSTOMER_POLICY_ADMIN:'admin-writer'},modules:[{type:'ESModule',path:'fixture.mjs',contents:`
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
 const on=await runtime.getWorker('on'),off=await runtime.getWorker('off'),adminBrowser=await runtime.getWorker('admin-browser'),publication=await runtime.getWorker('publication'),db=await runtime.getD1Database('DB','on'),op=await runtime.getD1Database('DB','publication');
 // Existing controller native fixture only: the browser never receives this
 // disposable server-trusted envelope, operator D1 or private service entry.
 async function ddl(target,file){const sql=await readFile(resolve(root,file),'utf8');let buf='',tr=false;for(const line of sql.split(/\r?\n/)){const v=line.trim();if(!v||v.startsWith('--'))continue;buf+=line+'\n';if(/\bBEGIN\b/i.test(v))tr=true;if(tr&&/\bEND\s*;$/i.test(v)||!tr&&v.endsWith(';')){await target.prepare(buf.trim()).run();buf='';tr=false;}}if(buf.trim())await target.prepare(buf.trim()).run();}
 for(const n of ['0001_operator_access.sql','0002_native_dashboard.sql','0004_business_settings.sql'])await ddl(op,'workers/operator-access/migrations/'+n);
 await ddl(op,'workers/operator-access/optional-migrations/customer-publication/0001.sql');
 const now=Date.now();
 await op.prepare("INSERT INTO operator_subjects (subject,role,active,mfa_enrolled_at,enrolled_by,created_at) VALUES (?, 'super_admin',1,?,'cli',?)").bind(fictional,now-60000,now-60000).run();
 await op.prepare("INSERT INTO operator_settings_scopes(subject,action,granted_by,granted_at) VALUES (?,'settings.read','cli',?),(?,'settings.edit','cli',?)").bind(fictional,now-60000,fictional,now-60000).run();
 const publish=async(group,value,expectedRevision)=>{const r=await admin.fetch(new Request('https://operator.internal/business-settings',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({subject:fictional,issuedAt:Date.now()-100,expiresAt:Date.now()+10000,action:'publishCustomerPolicy',group,operation:randomUUID(),expectedRevision,value})}),{...operatorEnv,DB:op});assert.equal(r.status,201,await r.clone().text());assert.deepEqual(await r.json(),{group,revision:expectedRevision+1});};
 const values=enabled=>Object.fromEntries(ASSISTED_SUGGESTION_KEYS.map(k=>[k,enabled.includes(k.slice(3,-8))]));
 for(const n of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){const sql=await readFile(resolve(root,'workers/application/migrations',n),'utf8');await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));}
 for(const file of ['customer-planning/0001.sql']){const sql=await readFile(resolve(root,'workers/application/optional-migrations',file),'utf8');await db.batch(sql.split(/^-- @statement\s*$/m).slice(1).map(x=>x.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean).map(x=>db.prepare(x)));}
 const json=async(res,status)=>{assert.equal(res.status,status,await res.clone().text());return res.json()};
 const one=(q,...a)=>db.prepare(q).bind(...a).first(),all=async(q,...a)=>(await db.prepare(q).bind(...a).all()).results;
 const send=(worker,cookie,path,method='GET',body)=>worker.fetch(origin+path,{method,redirect:'manual',headers:{origin,...(cookie?{cookie}:{}),...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 async function account(label){const email='published-config-'+label+'@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');await json(await send(on,null,'/api/auth/sign-up/email','POST',{name:'Fictional config '+label,email,password}),200);const mail=await readAuthEmail(base,await one("SELECT * FROM auth_email_outbox WHERE purpose='verify' ORDER BY created_at DESC LIMIT 1"));assert.equal(mail.email,email);assert.equal(new URL(mail.url).origin,origin);const verified=await on.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();const auth=await send(on,null,'/api/auth/sign-in/email','POST',{email,password});const cookie=auth.headers.getSetCookie().find(x=>x.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await json(auth,200);return {cookie,owner:(await json(await send(on,cookie,'/api/auth/get-session?disableCookieCache=true'),200)).user};}

 const a=await account('one');assert.equal(a.owner.emailVerified,true);
 const inv=await json(await send(on,a.cookie,'/api/invitations','POST',{templateId:'naadu'}),201);
 const readPublication=async()=>json(await publication.fetch('https://publication.internal/suggestions'),200);
 const readDetail=async(worker=on)=>json(await send(worker,a.cookie,api(inv.id)),200);
 const snapshot=()=>all('SELECT * FROM invitations ORDER BY id'),original=await snapshot();
 const baseline=await Promise.all(excluded.map(table=>one('SELECT count(*) n FROM '+table)));
 const purposes=['wording','translation','design'],reasons=active=>Object.fromEntries(purposes.map(k=>[k,{available:false,reason:active.includes(k)?'policy-unavailable':'disabled'}]));
 const unavailable=Object.fromEntries(purposes.map(k=>[k,{available:false,reason:'settings-unavailable'}]));
 const marker=async(active,missing=false)=>{const d=await readDetail();assert.deepEqual(d.suggestionStatus,{draftVersion:inv.version,purposes:missing?unavailable:reasons(active)});assert.deepEqual(d.draft,inv.draft);};

 const history=async()=>(await op.prepare("SELECT revision,payload FROM customer_policy_publications WHERE kind='suggestions' ORDER BY revision").all()).results.map(r=>({revision:r.revision,rows:JSON.parse(r.payload)}));
 const expectedHistory=[];
 const assertSettings=async(revision,active)=>{
   const p=await readPublication();assert.equal(p.rows.length,3);
   assert.deepEqual(Object.fromEntries(p.rows.map(r=>[r.key,r.value])),values(active));
   const previous=expectedHistory.at(-1)?.rows||[];
   for(const row of p.rows){
     const prior=previous.find(r=>r.key===row.key);
     if(prior&&prior.value===row.value)assert.deepEqual(row,prior);
     else{assert.equal(row.revision,revision);assert.ok(Number.isSafeInteger(row.recordedAt)&&row.recordedAt>0);}
   }
   expectedHistory.push({revision,rows:p.rows});
   assert.deepEqual(await history(),expectedHistory);
   assert.equal(expectedHistory.length,revision);
   return p;
 };

 await marker([],true);
 assert.equal((await readDetail(off)).suggestionStatus,undefined);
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

 const form=adminPage.locator('[data-policy=suggestions]'),field=key=>form.locator('[name="ai.'+key+'_enabled"]'),save=form.getByRole('button',{name:'Save optional ai suggestions'});
 const status=form.locator('output');
 const stage=async enabled=>{for(const k of purposes)await field(k).selectOption(String(enabled.includes(k)));};
 const confirm=async(rev,enabled)=>{await save.click();await expect(status).toHaveText('Saved revision '+rev+'.');await expect(form.locator('legend + p')).toHaveText('Current revision '+rev+'.');await assertSettings(rev,enabled);await marker(enabled);};
 // Fresh separate ordinary Customer context, actual Worker/private published D1.
 const newCustomer=async worker=>{
 const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
 t.after(()=>ctx.close());const i=a.cookie.indexOf('=');await ctx.addCookies([{name:a.cookie.slice(0,i),value:a.cookie.slice(i+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 const reads=[];
 await ctx.route('**/*',async route=>{const req=route.request(),u=new URL(req.url()),method=req.method();
   if(u.origin!==origin){unexpected.push('outside '+u.origin);return route.abort();}
   if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(u.pathname)||u.pathname.startsWith('/api/save-date/scene-assets/'))return route.abort();
   if(method!=='GET'){unexpected.push(method+' '+u.pathname);return route.abort();}
   if(u.pathname.startsWith('/api/')){const h=await req.allHeaders();delete h['content-length'];const res=await worker.fetch(req.url(),{method,headers:h,redirect:'manual'});
     const body=Buffer.from(await res.arrayBuffer());if(u.pathname===api(inv.id))reads.push({status:res.status,result:JSON.parse(body)});
     const headers=Object.fromEntries(res.headers);delete headers['content-length'];delete headers['content-encoding'];return route.fulfill({status:res.status,headers,body});}
   try{let file=resolve(dist,'.'+decodeURIComponent(u.pathname));assert.ok(file.startsWith(dist+sep));if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}catch{return route.fulfill({status:404,body:''});}
 });
 const page=await ctx.newPage();page.on('pageerror',e=>pageErrors.push(e.message));page.setDefaultTimeout(20000);

   const open=async()=>{await page.goto(origin+'/app/?invitation='+inv.id,{waitUntil:'domcontentloaded'});await expect(page.locator('#draft-form')).toBeVisible();};
   const panel=page.locator('#customer-suggestion-status-panel'),manual=page.locator('#draft-form textarea[name=description]');
   const check=async(active,missing=false)=>{
     await open();await expect(panel).toBeVisible();
     const expected=purposes.map(k=>k[0].toUpperCase()+k.slice(1)+': '+(missing?'Availability couldn’t be checked':active.includes(k)?'Not available':'Turned off'));
     await expect(panel.locator('li')).toHaveText(expected);
     await expect(panel.locator('button,a,input,select,textarea,[tabindex]')).toHaveCount(0);
     await expect(manual).toBeEditable();await expect(manual).toHaveValue(inv.draft.description||'');
     assert.equal(reads.at(-1).status,200);
     assert.deepEqual(reads.at(-1).result.suggestionStatus,{draftVersion:inv.version,purposes:missing?unavailable:reasons(active)});
   };
   return {page,open,check,panel,manual,reads};
 };
 const customer=await newCustomer(on);
 await customer.check([],true);
 for(const k of purposes)await expect(field(k)).toHaveValue('');
 await stage([]);await expect(status).toHaveText('');assert.equal(browserWrites,0);
 for(const k of purposes)await expect(field(k)).toHaveValue('false');
 assert.deepEqual(await history(),[]);
 await customer.check([],true);
 await confirm(1,[]);assert.equal(browserWrites,1);await customer.check([]);
 for(const [index,key] of purposes.entries()){
   const prior=index===0?[]:[purposes[index-1]];
   const before=await readPublication();
   await stage([key]);await expect(status).toHaveText('Unsaved changes.');
   assert.equal(browserWrites,index+1);assert.deepEqual((await readPublication()).rows,before.rows);
   await customer.check(prior);
   await confirm(index+2,[key]);assert.equal(browserWrites,index+2);
   await customer.check([key]);
 }
 // A second existing trusted writer advances the fictional revision. The stale
 // mounted editor must preserve its staged value, not overwrite the committed settings.
 await stage(['wording','design']);
 await publish('suggestions',values(['translation']),4);
 await save.click();await expect(status).toContainText('Settings changed');
 assert.equal(browserWrites,5);await expect(field('wording')).toHaveValue('true');
 await expect(field('design')).toHaveValue('true');await expect(field('translation')).toHaveValue('false');
 await expect(save).toBeDisabled();await assertSettings(5,['translation']);await marker(['translation']);
 await customer.check(['translation']);
 // Gate absent is not a cached marker; manual editing stays available.
 const gatedOff=await newCustomer(off);await gatedOff.open();await expect(gatedOff.panel).toBeHidden();
 await expect(gatedOff.panel.locator('li')).toHaveCount(0);await expect(gatedOff.manual).toBeEditable();
 assert.equal(gatedOff.reads.at(-1).result.suggestionStatus,undefined);
 // Dirty status is hidden immediately. Close the disposable page before the
 // ordinary debounce; route rejects every unexpected write regardless.
 await customer.manual.fill('Fictional pending manual edit');
 await expect(customer.panel).toBeHidden();await expect(customer.panel.locator('li')).toHaveCount(0);
 await expect(customer.manual).toHaveValue('Fictional pending manual edit');await customer.page.close();
 assert.deepEqual(await snapshot(),original);
 assert.deepEqual(await Promise.all(excluded.map(table=>one('SELECT count(*) n FROM '+table))),baseline);
 assert.deepEqual(unexpected,[]);assert.deepEqual(pageErrors,[]);assert.deepEqual(egress,[]);
 t.diagnostic('Actual local Admin Save with simulated assurance; all three independent native settings and actual Customer status, stale/dirty/off; no generation/provider/activation.');
});

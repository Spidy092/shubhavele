import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomBytes} from 'node:crypto';
import {readFile,stat,readdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

// Real compiled ordinary Customer UI and native local Better Auth/D1.
// Only fictional account/text. Successful empty catalogue supplied by a single
// controlled GET response adapter after actual local native catalogue read.
const root=fileURLToPath(new URL('../',import.meta.url)),dist=resolve(root,'dist');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.woff2':'font/woff2','.woff':'font/woff','.svg':'image/svg+xml'};
const ext=p=>p.slice(p.lastIndexOf('.'));
test('Ordinary successful empty catalogue preserves actual saved draft reopen and private preview',{timeout:150000},async t=>{
 const server=createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex')};
 const compiled=await build({stdin:{contents:"import app from './workers/application/index.mjs';export default app;",resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const egress=[],outside=[],unexpected=[],pageErrors=[],writes=[],catalogueObservations=[];let runtime,browser,context;
 t.after(async()=>{
  try{if(context){await Promise.all(context.pages().map(p=>p.close()));await context.unrouteAll({behavior:'wait'});await context.close();}}
  finally{try{await browser?.close();}finally{await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});await runtime?.dispose();assert.deepEqual(egress,[]);}}
 });
 runtime=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:'owner',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:compiled.outputFiles[0].text}],bindings,d1Databases:['DB'],r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'public',PUBLIC_ASSETS:'assets'},outboundService:'deny'},
  {name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(r,e){return e.RECORD.fetch(r)}}',serviceBindings:{RECORD(r){egress.push(new URL(r.url).hostname);return new Response(null,{status:502})}}}
 ]}));
 const app=await runtime.getWorker('owner'),db=await runtime.getD1Database('DB','owner');
 for(const name of (await readdir(resolve(root,'workers/application/migrations'))).filter(f=>f.endsWith('.sql')).sort()){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;(?=\s*(?:CREATE|INSERT|ALTER|$))/).map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 server.on('request',async(req,res)=>{
  try{
   const u=new URL(req.url,origin);
   if(req.headers.host!==new URL(origin).host||u.origin!==origin)return res.writeHead(404).end();
   if(u.pathname.startsWith('/api/')||u.pathname.startsWith('/preview/')){
    if(!['GET','HEAD'].includes(req.method)){
     writes.push(req.method+' '+u.pathname);
     if(req.method!=='POST'||u.pathname!=='/api/auth/sign-in/email'){
      unexpected.push(req.method+' '+u.pathname);return res.writeHead(404).end();
     }
    }
    const data=[];for await(const chunk of req)data.push(chunk);
    const result=await app.fetch(u.href,{method:req.method,headers:req.headers,redirect:'manual',...(data.length?{body:Buffer.concat(data)}:{})});
    if(req.method==='GET'&&u.pathname==='/api/templates'){
     assert.equal(result.status,200);const offered=await result.json();assert.ok(Array.isArray(offered.templates)&&offered.templates.some(x=>x.id==='naadu'));
     catalogueObservations.push({original:offered.templates.length,returned:0});
     return res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'}).end(JSON.stringify({...offered,templates:[]}));
    }
    const headers=Object.fromEntries(result.headers),cookies=result.headers.getSetCookie();
    if(cookies.length)headers['set-cookie']=cookies;
    return res.writeHead(result.status,headers).end(Buffer.from(await result.arrayBuffer()));
   }
   if(req.method!=='GET'||u.pathname.startsWith('/i/')||u.pathname.startsWith('/share-preview/')){unexpected.push(req.method+' '+u.pathname);return res.writeHead(404).end();}
   let file=resolve(dist,'.'+decodeURIComponent(u.pathname));if(!file.startsWith(dist+sep))return res.writeHead(404).end();
   if((await stat(file)).isDirectory())file=resolve(file,'index.html');
   return res.writeHead(200,{'content-type':types[ext(file)]||'application/octet-stream'}).end(await readFile(file));
  }catch(e){if(e.code!=='ENOENT')unexpected.push(String(e));return res.writeHead(e.code==='ENOENT'?404:500).end();}
 });
 const email='fictional-ready-empty@example.invalid',password='Fictional-'+randomBytes(20).toString('hex'),titleText='Fictional saved invitation',venueText='Fictional saved courtyard';
 const post=(path,data,cookie)=>app.fetch(origin+path,{method:'POST',redirect:'manual',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)});
 const json=async(resp,status)=>{assert.equal(resp.status,status,await resp.clone().text());return resp.json()};
 const signup=await json(await post('/api/auth/sign-up/email',{name:'Fictional ready-empty owner',email,password}),200),owner=signup.user.id;
 const {results}=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").all();let mail;
 for(const row of results){const m=await readAuthEmail(bindings,row);if(m?.email===email){mail=m;break;}}
 assert.ok(mail);const verified=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 // Seed a genuine existing saved draft through actual ordinary native API
 // before the controlled empty-catalogue browser begins. No browser mutation.
 const signed=await post('/api/auth/sign-in/email',{email,password});
 const cookie=signed.headers.getSetCookie().find(x=>/^(?:__Secure-)?better-auth.session_token=/.test(x)).split(';')[0];await json(signed,200);
 const owned=(await json(await app.fetch(origin+'/api/auth/get-session',{headers:{cookie}}),200)).user;assert.equal(owned.id,owner);assert.equal(owned.emailVerified,true);
 const created=await json(await post('/api/invitations',{templateId:'naadu'},cookie),201),api='/api/invitations/'+created.id;
 const saved=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify({version:created.version,draft:{...created.draft,title:titleText,venue:venueText}})}),200);
 const record=()=>db.prepare('SELECT id,owner_id,draft,draft_version FROM invitations WHERE id=?').bind(created.id).first();
 const initial=await record();assert.equal(initial.owner_id,owner);assert.equal(initial.draft_version,saved.version);assert.equal(JSON.parse(initial.draft).title,titleText);
 browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--blink-settings=defaultFontSize=32']});
 for(const width of [320,390]){
  context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
  await context.route('**/*',route=>{
   const u=new URL(route.request().url());if(u.origin!==origin){outside.push(u.origin);return route.abort();}
   if(['image','media'].includes(route.request().resourceType())||/\.(?:mp3|wav|ogg|m4a)$/i.test(u.pathname))return route.abort();
   return route.continue();
  });
  const page=await context.newPage();page.on('pageerror',e=>pageErrors.push(e.message));
  await page.goto('about:blank');assert.equal(await page.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).fontSize)),32);
  await page.goto(origin+'/app/');
  await expect(page.getByRole('heading',{name:'Sign in',exact:true})).toBeVisible();
  const tabTo=async locator=>{
   await expect(locator).toBeVisible({timeout:10000});await expect(locator).toBeEnabled();
   for(let i=0;i<150;i++){if(await locator.evaluate(el=>document.activeElement===el))return;await page.keyboard.press('Tab');}
   assert.fail('Keyboard focus could not reach '+await locator.evaluate(el=>el.getAttribute('aria-label')||el.id||el.textContent));
  };
  const activate=async locator=>{await tabTo(locator);await expect(locator).toBeFocused();await page.keyboard.press('Enter');};
  const fill=async(locator,value)=>{await tabTo(locator);await page.keyboard.press('Control+A');await page.keyboard.insertText(value);};
  await fill(page.getByLabel('Email',{exact:true}),email);await fill(page.getByLabel('Password',{exact:true}),password);
  await activate(page.getByRole('button',{name:'Sign in',exact:true}));
  const rows=page.locator('#invite-list button[data-id]'),workspace=page.locator('#workspace'),chooser=page.locator('#templates'),native=page.locator('#template-select'),create=page.locator('#create-submit'),editor=page.locator('#editor');
  const newInvitation=page.getByRole('link',{name:'New invitation',exact:true}),back=page.getByRole('link',{name:'Back to saved drafts',exact:true}),savedHeading=page.locator('#invite-list-title'),chooserHeading=page.locator('#template-title'),retry=page.locator('#catalogue-retry'),shelf=page.locator('#customer-designs');
  const preserved=async()=>{await expect(rows).toHaveCount(1);assert.deepEqual(await rows.evaluateAll(nodes=>nodes.map(n=>n.dataset.id)),[created.id]);await expect(rows.first()).toHaveAccessibleName(titleText);await expect(editor).toBeHidden();assert.deepEqual(await record(),initial);assert.equal(await page.evaluate(()=>Object.keys(sessionStorage).some(k=>k.startsWith('shv:invitation-create-intent:v1:'))),false);};
  await expect(workspace).toBeVisible();await preserved();await activate(newInvitation);
  await expect(page).toHaveURL(origin+'/app/#template-title');await expect(chooserHeading).toBeFocused();await expect(chooser).toBeVisible();
  await expect(native).toBeVisible();await expect(native).toHaveAccessibleName('Selected design');await expect(native).toHaveValue('');
  await expect(native.locator('option')).toHaveCount(1);await expect(native.locator('option')).toHaveText('No designs available');
  await expect(create).toBeDisabled();await expect(retry).toBeHidden();await expect(shelf).toBeHidden();await expect(back).toBeVisible();
  const geometry=await page.evaluate(()=>{const el=document.querySelector('#template-select'),r=el.getBoundingClientRect();return {root:parseFloat(getComputedStyle(document.documentElement).fontSize),viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,left:r.left,right:r.right};});
  assert.equal(geometry.root,32);assert.equal(geometry.viewport,width);assert.ok(geometry.documentWidth<=width+1&&geometry.left>=-1&&geometry.right<=width+1);
  await expect(chooserHeading).toBeFocused();await page.keyboard.press('Tab');
  if(await native.isEnabled()){await expect(native).toBeFocused();await page.keyboard.press('Tab');}
  await expect(back).toBeFocused();await page.keyboard.press('Enter');
  await expect(page).toHaveURL(origin+'/app/#invite-list-title');await expect(savedHeading).toBeFocused();await preserved();
  const final=await savedHeading.evaluate(el=>{const r=el.getBoundingClientRect();return {top:r.top,bottom:r.bottom,viewport:innerHeight};});assert.ok(final.top>=-1&&final.bottom<=final.viewport+1);
  // Unlike the historical static-only #559, reopen through actual scoped
  // native owned detail and actual private renderer, still no write.
  await activate(rows.first());await expect(page.getByLabel('Invitation title')).toHaveValue(titleText);await expect(page.locator('#draft-form [name="venue"]')).toHaveValue(venueText);
  const preview=page.getByRole('link',{name:'Open private preview',exact:true});await tabTo(preview);
  const popupPromise=context.waitForEvent('page');await page.keyboard.press('Enter');const popup=await popupPromise;popup.on('pageerror',e=>pageErrors.push(e.message));
  await expect(popup.getByRole('heading',{name:titleText,exact:true})).toBeVisible({timeout:15000});await expect(popup.getByText(venueText,{exact:true})).toBeVisible();assert.ok(new URL(popup.url()).pathname.startsWith('/preview/'));
  await popup.close();assert.deepEqual(await record(),initial);
  t.diagnostic(JSON.stringify({width,geometry,final,unchanged:true,catalogueObservations:catalogueObservations.length}));
  await context.close();context=null;
 }
 assert.ok(catalogueObservations.length>=2);assert.ok(catalogueObservations.every(x=>x.original>0&&x.returned===0));
 assert.equal((await db.prepare('SELECT COUNT(*) n FROM invitations').first()).n,1);
 for(const table of ['preview_grants','payment_orders','publication_jobs','media'])assert.equal((await db.prepare('SELECT COUNT(*) n FROM '+table).first()).n,0);
 assert.deepEqual(writes,['POST /api/auth/sign-in/email','POST /api/auth/sign-in/email']);
 assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(pageErrors,[]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
const origin='https://127.0.0.1:48747';
const path='/api/project-association-requests';
const tuple={studioId:'fictional-studio',clientId:'fictional-client',projectId:'fictional-project',intentKey:'fictional-intent-one'};
async function bundle(entry){
 const {outputFiles}=await build({entryPoints:[root+entry],bundle:true,write:false,platform:'browser',
  format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 return outputFiles[0].text;
}
async function apply(db,path){
 const sql=await readFile(new URL('../'+path,import.meta.url),'utf8');
 let statement='',trigger=false;
 for(const line of sql.split(/\r?\n/)){
  const s=line.trim();if(!s||s.startsWith('--'))continue;
  statement+=line+'\n';if(/^CREATE TRIGGER\b/i.test(s))trigger=true;
  if(s.endsWith(';')&&(!trigger||/\bEND;$/i.test(s))){await db.prepare(statement).run();statement='';trigger=false;}
 }
 assert.equal(statement,'');
}
async function fixture(t,{studioEnabled=true,appEnabled=true,binding=true,associationSchema=true,directoryEnabled=true}={}){
 const appVars={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),
  ...(appEnabled?{APP_PROJECT_ASSOCIATION_LOCAL:'enabled'}:{})};
 const [appBundle,studioBundle]=await Promise.all([bundle('workers/application/project-association-local-entry.mjs'),bundle('studio-source/service/project-association-local-entry.mjs')]);
 const outbound=[];
 const m=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',workers:[
  {name:'app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'index.mjs',contents:appBundle}],
   bindings:appVars,d1Databases:['DB'],r2Buckets:['DRAFTS'],outboundService:'offline'},
  {name:'studio',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'index.mjs',contents:studioBundle}],
   d1Databases:['DB'],outboundService:'offline',
   bindings:{AUTH_ORIGIN:origin,AUTH_LOCAL_DEV:'true',STUDIO_ENV:'isolated-local',...(directoryEnabled?{STUDIO_DIRECTORY:'enabled'}:{}),...(studioEnabled?{STUDIO_PROJECT_ASSOCIATION_LOCAL:'enabled'}:{})},
   serviceBindings:{IDENTITY:'app',...(binding?{PROJECT_ASSOCIATION:{name:'app',entrypoint:'StudioProjectAssociationEntrypoint'}}:{})}},
  {name:'offline',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(request,env){return env.RECORD.fetch(request)}}',
   serviceBindings:{RECORD(req){outbound.push(new URL(req.url).hostname);return new Response(null,{status:503});}}}
 ]}));
 t.after(async()=>{await m.dispose();assert.deepEqual(outbound,[]);});
 const appDB=await m.getD1Database('DB','app'),studioDB=await m.getD1Database('DB','studio');
 const app=await m.getWorker('app'),studio=await m.getWorker('studio');
 for(const file of ['migrations/0001_auth.sql','migrations/0002_invitations.sql',...(associationSchema?['optional-migrations/project-invitation-associations/0001.sql']:[])])
  await apply(appDB,'workers/application/'+file);
 // Actual inert core metadata only; no activation/role operation.
 const core=await readFile(new URL('../studio-source/service/migrations/0001_photo_studio.sql',import.meta.url),'utf8');
 for(const table of ['photo_studios','photo_studio_memberships','photo_clients','photo_projects']){
  const defs=[...core.matchAll(new RegExp('^CREATE TABLE '+table+' \\([\\s\\S]*?^\\);','gm'))];
  assert.equal(defs.length,1);await studioDB.prepare(defs[0][0]).run();
 }
 const review=await readFile(new URL('../studio-source/service/migrations/0002_private_review.sql',import.meta.url),'utf8');
 await apply(studioDB,'studio-source/service/proposed/0010_directory.sql');
 const operator=review.match(/^CREATE TABLE photo_team_operators \([^\n]+\);$/m);
 assert.ok(operator);await studioDB.prepare(operator[0]).run();
 function call(worker,url,{cookie,method='GET',data,headers={}}={}){
  const u=new URL(url,origin);assert.equal(u.origin,origin);
  return worker.fetch(u,{method,redirect:'manual',headers:{...(cookie?{cookie}:{}),...(['GET','HEAD'].includes(method)?{}:{origin}),
   ...(data?{'content-type':'application/json'}:{}),...headers},...(data?{body:JSON.stringify(data)}:{})});
 }
 const appCall=(url,opts)=>call(app,url,opts),studioCall=(url,opts)=>call(studio,url,opts);
 const json=async(response,status)=>{const value=await response.json();assert.equal(response.status,status,JSON.stringify(value));return value;};
 async function verifiedAccount(label){
  const email=label+'@example.invalid',password='Fictional passphrase '+randomBytes(12).toString('hex');
  const registered=await json(await appCall('/api/auth/sign-up/email',{method:'POST',data:{name:'Fictional '+label,email,password}}),200);
  const captured=await appDB.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify' AND ciphertext IS NOT NULL").all();
  const mail=(await Promise.all(captured.results.map(row=>readAuthEmail(appVars,row)))).find(row=>row.email===email);
  assert.ok(mail);assert.ok([302,303].includes((await appCall(mail.url)).status));
  const login=await appCall('/api/auth/sign-in/email',{method:'POST',data:{email,password}});
  const session=login.headers.getSetCookie().find(row=>/^(?:__Secure-)?better-auth\.session_token=/.test(row));
  assert.ok(session);await json(login,200);return {id:registered.user.id,cookie:session.split(';')[0]};
 }
 async function seed(owner){
  const stamp='2000-01-01T00:00:00Z',put=(sql,...args)=>studioDB.prepare(sql).bind(...args).run();
  await put('INSERT INTO photo_studios VALUES(?,?,?,?,?,?)',tuple.studioId,'Fictional Studio','inert-fixture-reference',owner,'fixture',stamp);
  await put('INSERT INTO photo_studio_memberships VALUES(?,?,?,?,?)',tuple.studioId,owner,1,'fixture',stamp);
  await put('INSERT INTO photo_clients VALUES(?,?,?,?)',tuple.clientId,tuple.studioId,'Fictional client',stamp);
  await put('INSERT INTO photo_clients VALUES(?,?,?,?)','fictional-other-client',tuple.studioId,'Fictional other',stamp);
  await put('INSERT INTO photo_projects VALUES(?,?,?,?,?)',tuple.projectId,tuple.studioId,tuple.clientId,'Fictional project',stamp);
  await put('INSERT INTO photo_projects VALUES(?,?,?,?,?)','fictional-other-project',tuple.studioId,'fictional-other-client','Fictional other project',stamp);
 }
 const rows=async(db,table)=>(await db.prepare('SELECT * FROM '+table+' ORDER BY 1').all()).results;
 const requests=()=>rows(appDB,'project_invitation_requests'),events=()=>rows(appDB,'project_invitation_events');
 const studioRecords=()=>Promise.all(['photo_studios','photo_studio_memberships','photo_clients','photo_projects'].map(table=>rows(studioDB,table)));
 const request=(cookie,data=tuple,headers={})=>studioCall(path,{method:'POST',cookie,data,headers});
 return {appDB,appCall,studioCall,studio,json,verifiedAccount,seed,requests,events,studioRecords,request};
}
// The original fictional row is recorded once through the existing native
// verified request route before browser lookup. The actual browser calls
// the local Worker only for GETs; all other method/host traffic is blocked.
async function browserFixture(t,f,account){
 assert.ok(process.env.LOCAL_CHROMIUM);
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',ignoreHTTPSErrors:true});
 t.after(()=>context.close());
 const at=account.cookie.indexOf('=');
 await context.addCookies([{name:account.cookie.slice(0,at),value:account.cookie.slice(at+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 const reads=[],unexpected=[],errors=[];
 await context.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url()),method=req.method();
  if(url.origin!==origin||method!=='GET'){unexpected.push(method+' '+url.pathname);return route.abort();}
  const headers=await req.allHeaders();
  const response=await f.studio.fetch(url,{method,headers,redirect:'manual'});
  if(url.pathname===path+'/receipt')reads.push({query:Object.fromEntries(url.searchParams),context:headers['x-studio-context'],status:response.status,cache:response.headers.get('cache-control')});
  const output=Object.fromEntries(response.headers);delete output['content-length'];delete output['content-encoding'];
  return route.fulfill({status:response.status,headers:output,body:Buffer.from(await response.arrayBuffer())});
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 const settled=()=>page.waitForFunction(()=>!document.querySelector('#directory').inert&&!document.querySelector('#directory-retry').disabled);
 const open=async()=>{
  const response=await page.goto(origin+'/desk/directory/');assert.equal(response.status(),200);
  await page.getByRole('button',{name:'Fictional project',exact:true}).waitFor();await settled();
 };
 return {page,reads,unexpected,errors,open,settled};
}
const capture=process.env.ASSOCIATION_RECEIPT_CAPTURE;
const historical='Original request recorded as unlinked.';
const disclaimer='This historical receipt does not confirm a current connection or invitation delivery.';
const unavailable='Original receipt unavailable. Check the reference and your access.';
test('actual local Directory known reference recovers original historical receipt only and clears on scope change',{timeout:180000},async t=>{
 const f=await fixture(t),owner=await f.verifiedAccount('known-receipt-browser-owner');
 await f.seed(owner.id);
 const original=await f.json(await f.request(owner.cookie,{...tuple,intentKey:'fixture-known-original'}),201);
 assert.equal(original.state,'unlinked');
 const before=await f.requests(),beforeEvents=await f.events(),beforeStudio=await f.studioRecords();
 assert.equal(before.length,1);
 const ui=await browserFixture(t,f,owner),p=ui.page;await ui.open();
 const entry=p.getByRole('button',{name:'Fictional project',exact:true});
 await entry.focus();await p.keyboard.press('Enter');
 await p.getByRole('button',{name:'Request invitation connection',exact:true}).waitFor();await ui.settled();
 const disclosure=p.locator('summary').getByText('Recover original request receipt',{exact:true});
 assert.equal(await disclosure.count(),1,'Missing deliberate known receipt recovery control');
 await disclosure.focus();await p.keyboard.press('Enter');
 const field=p.getByLabel('Original request reference',{exact:true}),lookup=p.getByRole('button',{name:'Recover receipt',exact:true});
 await field.waitFor();assert.equal(await field.getAttribute('maxlength'),'128');assert.equal(ui.reads.length,0);
 await field.fill('invalid/ref');await p.keyboard.press('Enter');await ui.settled();
 assert.equal(ui.reads.length,0);assert.equal(await field.getAttribute('aria-invalid'),'true');
 await field.fill(original.requestId);assert.equal(ui.reads.length,0);assert.equal(await field.getAttribute('aria-invalid'),null);
 for(const width of [320,360,390,768,1440]){
  await p.setViewportSize({width,height:844});await lookup.scrollIntoViewIfNeeded();
  assert.ok(await lookup.evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1&&r.height>=44;}));
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  if(capture){await mkdir(capture,{recursive:true});await p.screenshot({path:resolve(capture,'known-receipt-field-'+width+'.png')});}
 }
 await p.setViewportSize({width:390,height:844});await field.focus();await p.keyboard.press('Enter');
 const result=p.locator('#association-known-receipt-result');
 await result.getByText(historical,{exact:true}).waitFor();await ui.settled();
 assert.equal(ui.reads.length,1);assert.deepEqual(ui.reads[0].query,{studioId:tuple.studioId,clientId:tuple.clientId,projectId:tuple.projectId,requestId:original.requestId});
 assert.equal(ui.reads[0].context,encodeURIComponent(owner.id));assert.equal(ui.reads[0].status,200);assert.match(ui.reads[0].cache||'',/no-store/);
 assert.equal(await result.getByText('Request reference: '+original.requestId,{exact:true}).count(),1);
 assert.equal(await result.getByText('Recorded (UTC): '+new Date(original.createdAt).toISOString(),{exact:true}).count(),1);
 assert.equal(await result.getByText(disclaimer,{exact:true}).count(),1);
 const receiptHeading=result.getByRole('heading',{name:'Original request receipt',exact:true});
 await p.waitForFunction(()=>document.activeElement===document.querySelector('#association-known-receipt-result h4'));
 assert.ok(await receiptHeading.evaluate(e=>{const r=e.getBoundingClientRect();return e.matches(':focus-visible')&&r.top>=0&&r.bottom<=innerHeight;}));
 assert.equal(await p.getByRole('button',{name:'Request invitation connection',exact:true}).count(),1);
 assert.equal(await p.getByRole('button',{name:'Retry same request',exact:true}).count(),0);
 if(capture){await p.screenshot({path:resolve(capture,'known-historical-receipt-390.png')});}
 await field.fill('fictional-unknown-receipt');assert.equal(await result.getByText(historical,{exact:true}).count(),0);assert.equal(ui.reads.length,1);
 await lookup.click();await p.locator('#association-known-receipt-note').getByText(unavailable,{exact:true}).waitFor();await ui.settled();
 assert.equal(ui.reads.length,2);assert.equal(ui.reads[1].status,404);assert.equal(await result.getByText(historical,{exact:true}).count(),0);
 assert.equal(await field.inputValue(),'fictional-unknown-receipt');
 await p.getByRole('button',{name:'Fictional other project',exact:true}).click();await ui.settled();
 assert.equal(await result.getByText(historical,{exact:true}).count(),0);
 await disclosure.click();await field.fill(original.requestId);await lookup.click();
 await p.locator('#association-known-receipt-note').getByText(unavailable,{exact:true}).waitFor();await ui.settled();
 assert.equal(ui.reads.length,3);assert.equal(ui.reads[2].status,404);
 assert.equal(ui.reads[2].query.projectId,'fictional-other-project');assert.equal(ui.reads[2].query.clientId,'fictional-other-client');
 await entry.click();await ui.settled();await disclosure.click();await field.fill(original.requestId);await lookup.click();
 await result.getByText(historical,{exact:true}).waitFor();await ui.settled();assert.equal(ui.reads.length,4);
 await p.getByRole('button',{name:'Refresh access',exact:true}).click();
 await p.locator('.directory-editor h2').getByText('Fictional project',{exact:true}).waitFor();await ui.settled();
 assert.equal(await result.getByText(historical,{exact:true}).count(),0);assert.equal(ui.reads.length,4);
 await disclosure.click();assert.equal(await field.inputValue(),'');assert.equal(ui.reads.length,4);
 assert.deepEqual(await f.requests(),before);assert.deepEqual(await f.events(),beforeEvents);assert.deepEqual(await f.studioRecords(),beforeStudio);
 assert.equal((await f.appDB.prepare('SELECT count(*) AS n FROM invitations').first()).n,0);
 assert.deepEqual(ui.unexpected,[]);assert.deepEqual(ui.errors,[]);
});
test('known receipt controls stay absent without genuine project capability',{timeout:120000},async t=>{
 const f=await fixture(t,{appEnabled:false}),owner=await f.verifiedAccount('known-receipt-unavailable');
 await f.seed(owner.id);
 const ui=await browserFixture(t,f,owner),p=ui.page;await ui.open();
 await p.getByRole('button',{name:'Fictional project',exact:true}).click();
 await p.getByText('Invitation connection request unavailable for this project.',{exact:true}).waitFor();await ui.settled();
 assert.equal(await p.locator('summary').getByText('Recover original request receipt',{exact:true}).count(),0);
 assert.equal(await p.getByLabel('Original request reference',{exact:true}).count(),0);
 assert.equal(ui.reads.length,0);assert.deepEqual(await f.requests(),[]);assert.deepEqual(await f.events(),[]);
 assert.deepEqual(ui.unexpected,[]);assert.deepEqual(ui.errors,[]);
});

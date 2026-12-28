import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {chromium,expect} from '@playwright/test';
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
 return {appDB,studioDB,appCall,studioCall,studio,json,verifiedAccount,seed,requests,events,studioRecords};
}

// Existing same-origin local route is forwarded to the real isolated Studio
// Worker. The only held read is the actual next session GET for Refresh.
async function mounted(t,f,account){
 assert.ok(process.env.LOCAL_CHROMIUM);
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',ignoreHTTPSErrors:true,serviceWorkers:'block'});
 t.after(()=>context.close());
 const at=account.cookie.indexOf('=');
 await context.addCookies([{name:account.cookie.slice(0,at),value:account.cookie.slice(at+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 const unexpected=[],errors=[],receiptReads=[],reads=[];let hold=null;
 const holdSession=()=>{assert.equal(hold,null);let entered,release;
  const started=new Promise(r=>entered=r),wait=new Promise(r=>release=r);
  hold={entered,wait};t.after(()=>release());
  return {started,release};
 };
 await context.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url()),method=req.method();
  if(url.origin!==origin||method!=='GET'){unexpected.push(method+' '+url.origin+url.pathname);return route.abort();}
  const headers=await req.allHeaders();
  if(hold&&url.pathname==='/api/session'){
   const h=hold;hold=null;h.entered();await h.wait;
  }
  const response=await f.studio.fetch(url,{method,headers,redirect:'manual'});
  reads.push([url.pathname,response.status]);
  if(url.pathname===path+'/receipt')receiptReads.push({params:Object.fromEntries(url.searchParams),keys:[...url.searchParams.keys()].length,context:headers['x-studio-context'],status:response.status});
  const output=Object.fromEntries(response.headers);delete output['content-length'];delete output['content-encoding'];
  return route.fulfill({status:response.status,headers:output,body:Buffer.from(await response.arrayBuffer())});
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(20000);
 const settled=()=>page.waitForFunction(()=>!document.querySelector('#directory').inert&&!document.querySelector('#directory-retry').disabled);
 const open=async()=>{assert.equal((await page.goto(origin+'/desk/directory/')).status(),200);await settled();};
 return {page,open,settled,holdSession,receiptReads,reads,unexpected,errors};
}

test('actual ordinary engineering Directory conceals withdrawn workspace under same verified personal session and retains scoped records',{timeout:180000},async t=>{
 const f=await fixture(t),a=await f.verifiedAccount('directory-withdrawn-owner');
 await f.seed(a.id);
 // Independent second fictional existing owner scope. These rows are inert
 // disposable fixture metadata, not provisioned accounts or live grants.
 const second={studioId:'fictional-second-studio',clientId:'fictional-second-client',projectId:'fictional-second-project'};
 const stamp='2000-01-01T00:00:00Z',put=(sql,...args)=>f.studioDB.prepare(sql).bind(...args).run();
 await put('INSERT INTO photo_studios VALUES(?,?,?,?,?,?)',second.studioId,'Fictional Second Studio','inert-second-fixture',a.id,'fixture',stamp);
 await put('INSERT INTO photo_studio_memberships VALUES(?,?,?,?,?)',second.studioId,a.id,1,'fixture',stamp);
 await put('INSERT INTO photo_clients VALUES(?,?,?,?)',second.clientId,second.studioId,'Fictional second client',stamp);
 await put('INSERT INTO photo_projects VALUES(?,?,?,?,?)',second.projectId,second.studioId,second.clientId,'Fictional second project',stamp);
 const known='fictional-original-before-withdrawal',createdAt=Date.now()-1000;
 await f.appDB.prepare('INSERT INTO project_invitation_requests(id,studio_id,client_id,project_id,intent_key,requested_by,scope_observed_at,created_at) VALUES(?,?,?,?,?,?,?,?)').bind(known,tuple.studioId,tuple.clientId,tuple.projectId,'fixture-historical-intent',a.id,createdAt-1,createdAt).run();
 const before={requests:await f.requests(),events:await f.events(),studio:await f.studioRecords()};
 const ctx={'x-studio-context':encodeURIComponent(a.id)};
 const priorIdentity=await f.json(await f.appCall('/api/auth/get-session',{cookie:a.cookie}),200);
 assert.equal(priorIdentity.user.id,a.id);assert.equal(priorIdentity.user.emailVerified,true);
 const ui=await mounted(t,f,a),p=ui.page;
 const workspace=p.getByRole('combobox',{name:'Workspace',exact:true}),oldProject=p.getByRole('button',{name:'Fictional project',exact:true}),newProject=p.getByRole('button',{name:'Fictional second project',exact:true});
 const lookup=p.getByRole('button',{name:'Look up original receipt',exact:true}),reference=p.getByLabel('Known request reference',{exact:true});
 const editor=p.locator('.directory-editor'),historical=editor.getByText(/Original request recorded as unlinked\. Reference:/);
 const unavailable=editor.getByText('Original receipt unavailable for this project and reference.',{exact:true});
 await ui.open();await expect(workspace).toHaveValue('');
 await workspace.selectOption(tuple.studioId);await expect(oldProject).toBeVisible();await ui.settled();
 await oldProject.click();await expect(lookup).toBeVisible();await ui.settled();assert.equal(ui.receiptReads.length,0);
 await reference.fill(known);await lookup.click();await expect(historical).toBeVisible();await ui.settled();
 assert.match(await historical.textContent(),/historical acknowledgement only/);assert.ok((await historical.textContent()).includes(known));
 assert.deepEqual(ui.receiptReads,[{params:{studioId:tuple.studioId,clientId:tuple.clientId,projectId:tuple.projectId,requestId:known},keys:4,context:encodeURIComponent(a.id),status:200}]);
 // A synthetic membership bit changes in the disposable DB. No role API or
 // revoke action is mounted/called by the test, no new access is granted.
 const withdrawn=await put('UPDATE photo_studio_memberships SET active=0 WHERE studio_id=? AND subject=? AND active=1',tuple.studioId,a.id);
 assert.equal(withdrawn.meta.changes,1);
 const currentIdentity=await f.json(await f.appCall('/api/auth/get-session',{cookie:a.cookie}),200);
 assert.equal(currentIdentity.user.id,priorIdentity.user.id);assert.equal(currentIdentity.user.emailVerified,true);
 const held=ui.holdSession();await p.getByRole('button',{name:'Refresh access',exact:true}).click();await held.started;
 try{
  await expect(p.locator('#directory')).toBeEmpty();assert.equal(await historical.count(),0);assert.equal(await oldProject.count(),0);assert.equal(ui.receiptReads.length,1);
 }finally{held.release();}
 await ui.settled();await expect(p.locator('#directory-status')).toContainText('previous workspace is no longer available');
 await expect(workspace).toHaveValue('');assert.deepEqual(await workspace.locator('option').evaluateAll(nodes=>nodes.map(el=>el.value)),['',second.studioId]);
 assert.equal(await oldProject.count(),0);assert.equal(await newProject.count(),0);assert.equal(await lookup.count(),0);assert.equal(await historical.count(),0);assert.equal(ui.receiptReads.length,1);
 const oldDetail='/api/directory/'+tuple.studioId+'/project/'+tuple.projectId;
 const oldReceipt=path+'/receipt?'+new URLSearchParams({studioId:tuple.studioId,clientId:tuple.clientId,projectId:tuple.projectId,requestId:known});
 for(const target of [oldDetail,oldReceipt]){
  const denied=await f.studioCall(target,{cookie:a.cookie,headers:ctx});assert.equal(denied.status,404);
 }
 // Only an explicit new current scope may show a different project. The
 // original reference does not authorize receipt read from this tuple.
 await workspace.selectOption(second.studioId);await expect(newProject).toBeVisible();await ui.settled();
 assert.equal(await oldProject.count(),0);await newProject.click();await expect(lookup).toBeVisible();await ui.settled();
 await expect(reference).toHaveValue('');assert.equal(await historical.count(),0);assert.equal(ui.receiptReads.length,1);
 await reference.fill(known);await lookup.click();await expect(unavailable).toBeVisible();await ui.settled();
 assert.equal(await historical.count(),0);assert.deepEqual(ui.receiptReads[1],{params:{...second,requestId:known},keys:4,context:encodeURIComponent(a.id),status:404});
 assert.deepEqual(await f.requests(),before.requests);assert.deepEqual(await f.events(),before.events);
 const expectedStudio=before.studio.map((rows,index)=>index===1?rows.map(row=>row.studio_id===tuple.studioId&&row.subject===a.id?{...row,active:0}:row):rows);
 assert.deepEqual(await f.studioRecords(),expectedStudio);
 assert.equal((await f.appDB.prepare('SELECT count(*) n FROM invitations').first()).n,0);
 assert.deepEqual(ui.unexpected,[]);assert.deepEqual(ui.errors,[]);
 t.diagnostic('Actual local Directory + same verified personal identity, synthetic withdrawn workspace bit only, prior receipt conceal and denied scoped read, no record or authority mutating API.');
});

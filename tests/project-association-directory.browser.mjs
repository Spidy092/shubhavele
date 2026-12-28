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
// Same genuine local session and named RPC fixture as #267. The browser
// intercepts only the loopback origin and forwards actual headers/body to
// the actual isolated Studio Worker, never to production or external hosts.
const contextHeader=account=>({'x-studio-context':encodeURIComponent(account.id)});
async function browserFixture(t,f,account,{loseAck=false}={}){
 assert.ok(process.env.LOCAL_CHROMIUM);
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',ignoreHTTPSErrors:true});
 t.after(()=>context.close());
 async function setAccount(current){
  await context.clearCookies();
  if(current){
   const at=current.cookie.indexOf('=');
   await context.addCookies([{name:current.cookie.slice(0,at),value:current.cookie.slice(at+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
  }
 }
 await setAccount(account);
 const posts=[],unexpected=[],errors=[],seen=[],receiptReads=[];let discarded,temporarySessionFailure=false;
 await context.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url()),method=req.method();
  if(url.origin!==origin||!['GET','POST'].includes(method)||(method==='POST'&&url.pathname!==path)){
   unexpected.push(method+' '+url.pathname);return route.abort();
  }
  if(temporarySessionFailure&&method==='GET'&&url.pathname==='/api/session'){
   temporarySessionFailure=false;seen.push([method,url.pathname,503]);
   return route.fulfill({status:503,contentType:'application/json',body:'{"error":"Unavailable"}'});
  }
  const headers=await req.allHeaders();
  const response=await f.studio.fetch(url,{method,headers,redirect:'manual',...(method==='POST'?{body:req.postDataBuffer()}:{})});
  seen.push([method,url.pathname,response.status]);
  if(method==='GET'&&url.pathname===path+'/receipt')receiptReads.push({params:Object.fromEntries(url.searchParams),keyCount:[...url.searchParams.keys()].length,context:headers['x-studio-context'],status:response.status});
  if(method==='POST'){
   const body=JSON.parse(req.postData());const receipt=await response.clone().json();
   posts.push({body,status:response.status,receipt,origin:headers.origin});
   if(loseAck&&posts.length===1&&response.status===201){discarded=receipt;return route.abort();}
  }
  const output=Object.fromEntries(response.headers);delete output['content-length'];delete output['content-encoding'];
  return route.fulfill({status:response.status,headers:output,body:Buffer.from(await response.arrayBuffer())});
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 const open=async()=>{
  const response=await page.goto(origin+'/desk/directory/');assert.equal(response.status(),200);
  await page.waitForFunction(()=>!document.querySelector('#directory')?.inert&&document.querySelector('#directory-status')?.textContent!=='Checking access…');
 };
 const settled=()=>page.waitForFunction(()=>!document.querySelector('#directory').inert&&!document.querySelector('#directory-retry').disabled);
 return {page,open,settled,posts,unexpected,errors,seen,receiptReads,discarded:()=>discarded,
  setAccount,failSessionOnce:()=>{temporarySessionFailure=true;} };
}
const capture=process.env.ASSOCIATION_DIRECTORY_CAPTURE;
const receiptText='Request recorded as unlinked. This request did not send an invitation.';
test('actual local Directory entry exposes only verified request action and recovers one unlinked receipt with same intent',{timeout:180000},async t=>{
 const f=await fixture(t),owner=await f.verifiedAccount('directory-request-owner'),other=await f.verifiedAccount('directory-request-other');
 await f.seed(owner.id);const before=await f.studioRecords();
 const ui=await browserFixture(t,f,owner,{loseAck:true}),p=ui.page;
 await ui.open();
 const entry=p.getByRole('button',{name:'Fictional project',exact:true});
 await entry.waitFor();await ui.settled();await entry.focus();await p.keyboard.press('Enter');
 const action=p.getByRole('button',{name:'Request invitation connection',exact:true});
 await action.waitFor();await ui.settled();
 assert.equal(await p.getByRole('button',{name:'Save record'}).count(),0);
 assert.equal(await p.getByLabel('Project stage').isDisabled(),true);
 assert.equal(await p.getByRole('link',{name:'Open gallery desk'}).count(),0);
 assert.equal(await p.getByRole('link',{name:'My Shubhavele account'}).count(),0);
 const detail='/api/directory/'+tuple.studioId+'/project/'+tuple.projectId;
 const data=await f.json(await f.studioCall(detail,{cookie:owner.cookie,headers:contextHeader(owner)}),200);
 assert.equal(data.clientId,tuple.clientId);
 assert.equal(await f.requests().then(r=>r.length),0);
 for(const width of [320,360,390,768,1440]){
  await p.setViewportSize({width,height:844});
  await action.scrollIntoViewIfNeeded();
  assert.ok(await action.evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1&&r.height>=44;}));
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  if(capture){await mkdir(capture,{recursive:true});await p.screenshot({path:resolve(capture,'request-action-'+width+'.png')});}
 }
 await p.setViewportSize({width:390,height:844});
 const cancel=p.waitForEvent('dialog').then(d=>{assert.match(d.message(),/will not link or send an invitation/);return d.dismiss();});
 await action.focus();await p.keyboard.press('Enter');await cancel;await ui.settled();
 assert.equal(ui.posts.length,0);
 const accept=p.waitForEvent('dialog').then(d=>d.accept());
 await action.focus();await p.keyboard.press('Enter');await accept;
 const retry=p.getByRole('button',{name:'Retry same request',exact:true});await retry.waitFor();await ui.settled();
 await p.waitForFunction(()=>document.activeElement?.textContent==='Retry same request');
 assert.equal(await retry.evaluate(e=>e.matches(':focus-visible')),true);
 assert.equal(ui.posts.length,1);assert.equal(ui.posts[0].status,201);assert.equal(ui.posts[0].origin,origin);
 assert.equal((await f.requests()).length,1);assert.deepEqual(Object.keys(ui.posts[0].body).sort(),['clientId','intentKey','projectId','studioId']);
 assert.equal(ui.posts[0].body.clientId,tuple.clientId);assert.equal(ui.posts[0].body.studioId,tuple.studioId);assert.equal(ui.posts[0].body.projectId,tuple.projectId);
 // Same-page Refresh access must revalidate the same owner/tuple and keep
 // unknown-outcome intent without automatically posting or creating a new key.
 ui.failSessionOnce();
 await p.getByRole('button',{name:'Refresh access',exact:true}).click();await ui.settled();
 assert.equal(await p.locator('.directory-editor').count(),0);assert.equal(await action.count(),0);assert.equal(await retry.count(),0);
 assert.equal(ui.posts.length,1);
 await p.getByRole('button',{name:'Refresh access',exact:true}).click();
 await p.locator('.directory-editor h2').getByText('Fictional project',{exact:true}).waitFor();await ui.settled();
 assert.equal(await retry.count(),1,'Same verified account and tuple after Refresh access must retain ambiguous request intent');
 assert.equal(await action.count(),0);assert.equal(ui.posts.length,1);
 // Same current verified page/tuple, including reselect; no automatic replay.
 await p.getByRole('button',{name:'Fictional other project',exact:true}).click();
 await action.waitFor();await ui.settled();assert.equal(ui.posts.length,1);
 await entry.click();await retry.waitFor();await ui.settled();
 const retryConfirm=p.waitForEvent('dialog').then(d=>{assert.match(d.message(),/same invitation connection request/);return d.accept();});
 await retry.focus();await p.keyboard.press('Enter');await retryConfirm;
 await p.locator('.directory-editor').getByText(receiptText,{exact:true}).waitFor();await ui.settled();
 await p.waitForFunction(()=>document.activeElement===document.querySelector('.directory-editor section h3'));
 const receiptHeading=p.locator('.directory-editor section h3');
 assert.ok(await receiptHeading.evaluate(e=>{const r=e.getBoundingClientRect();return e.matches(':focus-visible')&&r.top>=0&&r.bottom<=innerHeight;}));
 assert.equal(ui.posts.length,2);assert.deepEqual(ui.posts[1].body,ui.posts[0].body);assert.equal(ui.posts[1].status,200);
 assert.deepEqual(ui.posts[1].receipt,{...ui.discarded(),replayed:true});
 assert.equal(await p.locator('.directory-editor').getByText('Request reference: '+ui.discarded().requestId,{exact:true}).count(),1);
 assert.equal(await action.count(),0);assert.equal(await retry.count(),0);
 await p.getByRole('button',{name:'Refresh access',exact:true}).click();
 await p.locator('.directory-editor').getByText(receiptText,{exact:true}).waitFor();await ui.settled();
 assert.equal(await action.count(),0);assert.equal(await retry.count(),0);assert.equal(ui.posts.length,2);
 if(capture){await p.locator('.directory-editor').getByText(receiptText,{exact:true}).scrollIntoViewIfNeeded();await p.screenshot({path:resolve(capture,'request-receipt-390.png')});}
 // Fresh different verified actor clears in-memory intent/receipt; restore
 // owner only after a fresh verified session, no automatic request or display.
 await ui.setAccount(other);await p.getByRole('button',{name:'Refresh access',exact:true}).click();
 await p.getByText('An active Studio owner account is required.',{exact:true}).waitFor();await ui.settled();
 assert.equal(await p.locator('.directory-editor').count(),0);assert.equal(await p.getByText(receiptText,{exact:true}).count(),0);
 await ui.setAccount(owner);await p.getByRole('button',{name:'Refresh access',exact:true}).click();
 await entry.waitFor();await ui.settled();await entry.click();await action.waitFor();await ui.settled();
 assert.equal(await p.locator('.directory-editor').getByText(receiptText,{exact:true}).count(),0);
 assert.equal(await retry.count(),0);assert.equal(ui.posts.length,2);
 const stored=await f.requests();assert.equal(stored.length,1);assert.equal(stored[0].id,ui.discarded().requestId);assert.equal(ui.posts[1].receipt.state,'unlinked');
 assert.equal(stored[0].requested_by,owner.id);assert.equal(stored[0].intent_key,ui.posts[0].body.intentKey);
 assert.deepEqual(await f.events(),[]);assert.deepEqual(await f.studioRecords(),before);
 assert.equal((await f.appDB.prepare('SELECT count(*) AS n FROM invitations').first()).n,0);
 assert.deepEqual(ui.unexpected,[]);assert.deepEqual(ui.errors,[]);
 // No unrelated app routes are served by this entry.
 for(const outside of ['/desk/','/api/team','/api/directory/'+tuple.studioId+'/project/'+tuple.projectId+'?extra=1']){
  assert.equal((await f.studioCall(outside,{cookie:owner.cookie,headers:contextHeader(owner)})).status,404);
 }
});
test('local Directory remains unavailable without gate and request action absent without app gate or verified owner',{timeout:180000},async t=>{
 const off=await fixture(t,{directoryEnabled:false});
 assert.equal((await off.studioCall('/desk/directory/')).status,404);
 const f=await fixture(t,{appEnabled:false}),owner=await f.verifiedAccount('directory-no-capability'),other=await f.verifiedAccount('directory-no-owner');
 await f.seed(owner.id);
 const ui=await browserFixture(t,f,owner),p=ui.page;
 await ui.open();await p.getByRole('button',{name:'Fictional project',exact:true}).click();
 await p.getByText('Invitation connection request unavailable for this project.',{exact:true}).waitFor();await ui.settled();
 assert.equal(await p.getByRole('button',{name:'Request invitation connection',exact:true}).count(),0);
 assert.equal(ui.posts.length,0);
 const unrelated=await browserFixture(t,f,other);await unrelated.open();await unrelated.page.getByText('An active Studio owner account is required.',{exact:true}).waitFor();
 assert.equal(await unrelated.page.getByRole('button',{name:'Fictional project',exact:true}).count(),0);
 const signedOut=await browserFixture(t,f);await signedOut.open();
 await signedOut.page.getByText('A verified Studio account is required. Refresh access after signing in.',{exact:true}).waitFor();
 assert.equal(await signedOut.page.getByRole('button',{name:'Fictional project',exact:true}).count(),0);
 assert.equal((await f.studioCall('/api/directory/'+tuple.studioId+'/project/'+tuple.projectId,{cookie:other.cookie,headers:contextHeader(other)})).status,404);
 assert.deepEqual(await f.requests(),[]);assert.deepEqual(await f.events(),[]);
 for(const x of [ui,unrelated,signedOut]){assert.deepEqual(x.unexpected,[]);assert.deepEqual(x.errors,[]);assert.equal(x.posts.length,0);}
});

test('known receipt local consumer checks exact explicit reference and suppresses stale result in source fixture',async()=>{
 const source=await readFile(new URL('../studio-source/service/directory-pilot.mjs',import.meta.url),'utf8');
 const first=source.indexOf('        function offerKnownReceipt(){'),last=source.indexOf('        function showReceipt(',first);
 assert.ok(first>=0&&last>first,'existing verified local panel has an explicit lookup consumer');
 let active=true,mode='valid',reads=[],control,click,result;
 const panel={children:[]},tuple={studioId:'fictional-studio',clientId:'fictional-client',projectId:'fictional-project'};
 const mk=()=>({children:[],textContent:'',value:'',hidden:false,addEventListener(k,fn){this[k]=fn;}});
 const element=(parent,tag,text)=>{const n=mk();n.textContent=text||'';parent.children.push(n);if(tag==='p'&&!text)result=n;return n;};
 const input=parent=>{control=mk();parent.children.push(control);return control;};
 const button=(parent,label,fn)=>{click=fn;return mk();};
 const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
 const exact=(x,keys)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
 const request=async url=>{
   reads.push(url);const known=new URL(url,origin).searchParams.get('requestId');
   if(mode==='stale')active=false;
   return {receipt:{requestId:mode==='wrong'?'different':known,initialState:'unlinked',createdAt:1000}};
 };
 const offer=new Function('panel','element','input','button','current','available','request','tuple','id','exact','focusAfter',
  source.slice(first,last)+'return offerKnownReceipt;')(panel,element,input,button,()=>active,async()=>true,request,tuple,id,exact,()=>{});
 offer();assert.equal(control.value,'');assert.equal(result.hidden,true);assert.deepEqual(reads,[]);
 control.value='invalid reference';await click();assert.deepEqual(reads,[]);assert.match(result.textContent,/Enter a valid/);
 control.value='fictional-known';control.input();assert.equal(result.hidden,true);
 await click();assert.deepEqual(Object.fromEntries(new URL(reads[0],origin).searchParams),{...tuple,requestId:'fictional-known'});
 assert.match(result.textContent,/historical acknowledgement only/);
 control.input();assert.equal(result.hidden,true);assert.equal(result.textContent,'');
 mode='wrong';await click();assert.equal(result.textContent,'Original receipt unavailable for this project and reference.');
 control.input();mode='stale';await click();assert.equal(result.hidden,true);assert.equal(result.textContent,'');
});

test('actual local Directory looks up original known receipt only for verified requester and current tuple',{timeout:180000},async t=>{
 const f=await fixture(t),owner=await f.verifiedAccount('known-directory-owner'),other=await f.verifiedAccount('known-directory-other');
 await f.seed(owner.id);
 const known='fictional-known-reference',otherRef='fictional-other-requester',createdAt=Date.now()-1000;
 // Inert prerecorded rows, not requests or any new current association.
 for(const [ref,actor,intent] of [[known,owner,'historical-one'],[otherRef,other,'historical-two']]){
  await f.appDB.prepare('INSERT INTO project_invitation_requests(id,studio_id,client_id,project_id,intent_key,requested_by,scope_observed_at,created_at) VALUES(?,?,?,?,?,?,?,?)').bind(ref,tuple.studioId,tuple.clientId,tuple.projectId,intent,actor.id,createdAt-1,createdAt).run();
 }
 const before={requests:await f.requests(),events:await f.events(),studio:await f.studioRecords()};
 const ui=await browserFixture(t,f,owner),p=ui.page;
 const entry=p.getByRole('button',{name:'Fictional project',exact:true}),otherEntry=p.getByRole('button',{name:'Fictional other project',exact:true});
 const lookup=p.getByRole('button',{name:'Look up original receipt',exact:true}),reference=p.getByLabel('Known request reference',{exact:true});
 const editor=p.locator('.directory-editor');
 const historical=editor.getByText(/Original request recorded as unlinked\. Reference:/);
 const unavailable=editor.getByText('Original receipt unavailable for this project and reference.',{exact:true});
 const open=async target=>{await target.waitFor();await ui.settled();await target.click();await lookup.waitFor();await ui.settled();};
 const search=async value=>{await reference.fill(value);await lookup.click();await ui.settled();};
 await ui.open();await open(entry);
 assert.equal(await reference.inputValue(),'');assert.equal(await historical.count(),0);assert.equal(ui.receiptReads.length,0);
 await search('invalid reference');await editor.getByText('Enter a valid known request reference.',{exact:true}).waitFor();
 assert.equal(ui.receiptReads.length,0);
 await search(known);await historical.waitFor();assert.match(await historical.textContent(),new RegExp(known));
 assert.match(await historical.textContent(),/historical acknowledgement only, not a current connection or permission/);
 assert.ok((await historical.textContent()).includes(new Date(createdAt).toISOString()));
 assert.deepEqual(ui.receiptReads[0],{params:{studioId:tuple.studioId,clientId:tuple.clientId,projectId:tuple.projectId,requestId:known},keyCount:4,context:encodeURIComponent(owner.id),status:200});
 // A different or unknown reference clears the old result before any new read.
 await reference.fill(otherRef);assert.equal(await historical.count(),0);await lookup.click();await unavailable.waitFor();await ui.settled();
 assert.equal(ui.receiptReads.at(-1).status,404);assert.equal(await historical.count(),0);
 await search('fictional-missing-reference');await unavailable.waitFor();assert.equal(ui.receiptReads.at(-1).status,404);
 await search(known);await historical.waitFor();assert.equal(ui.receiptReads.at(-1).status,200);
 const priorReads=ui.receiptReads.length;
 await ui.open();await open(entry);assert.equal(await historical.count(),0);assert.equal(await reference.inputValue(),'');assert.equal(ui.receiptReads.length,priorReads);
 await search(known);await historical.waitFor();
 const countAfterRead=ui.receiptReads.length;
 await open(otherEntry);assert.equal(await historical.count(),0);assert.equal(await reference.inputValue(),'');assert.equal(ui.receiptReads.length,countAfterRead);
 await search(known);await unavailable.waitFor();assert.equal(ui.receiptReads.at(-1).status,404);
 assert.equal(ui.receiptReads.at(-1).params.projectId,'fictional-other-project');
 await open(entry);await search(known);await historical.waitFor();
 const beforeActorSwitch=ui.receiptReads.length;
 await ui.setAccount(other);await p.getByRole('button',{name:'Refresh access',exact:true}).click();
 await p.getByText('An active Studio owner account is required.',{exact:true}).waitFor();await ui.settled();
 assert.equal(await lookup.count(),0);assert.equal(await historical.count(),0);assert.equal(ui.receiptReads.length,beforeActorSwitch);
 await ui.setAccount(owner);await p.getByRole('button',{name:'Refresh access',exact:true}).click();
 await open(entry);assert.equal(await reference.inputValue(),'');assert.equal(await historical.count(),0);assert.equal(ui.receiptReads.length,beforeActorSwitch);
 assert.deepEqual(ui.posts,[]);assert.deepEqual({requests:await f.requests(),events:await f.events(),studio:await f.studioRecords()},before);
 assert.equal((await f.appDB.prepare('SELECT count(*) n FROM invitations').first()).n,0);
 assert.deepEqual(ui.unexpected,[]);assert.deepEqual(ui.errors,[]);
 t.diagnostic('Actual local browser + existing verified Studio and application named private RPC; explicit original reference only; no current association or request write.');
});

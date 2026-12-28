import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';

// Causal diagnostic only: actual compiled Customer page, genuine loopback
// HTTP transport, fictional existing read DTOs; no real auth/Worker/writes.
const id='a1111111-1111-4111-8111-111111111111';
const owner={id:'fictional-startup-owner',email:'startup@example.invalid',emailVerified:true};
const record={id,version:3,draft:{templateId:'naadu',title:'Fictional family celebration',celebrants:'Fictional family',description:'Please join us.',eventDate:'',eventTime:'',venue:'',address:'',mapUrl:'',coverImageAlt:'',sections:[],ceremonies:[]}};
const api='/api/invitations/'+id;
const dist=resolve(process.env.CUSTOMER_STARTUP_DIST||'dist');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2'};
const dto=new Map([
 ['/api/auth/capabilities',[200,{password:true,google:false}]],
 ['/api/auth/get-session',[200,{user:owner}]],
 ['/api/auth/operator-capabilities',[404,{}]],
 ['/api/save-date/capabilities',[404,{}]],
 ['/api/templates',[200,{invitationCreateIntentVersion:1,templates:[{id:'naadu',name:'Naadu',category:'wedding'}],checkoutEnabled:false,sharedPreviewsEnabled:false}]],
 ['/api/invitations',[200,{ownerId:owner.id,invitations:[record],pageCursor:null,nextCursor:null}]],
 [api,[200,record]],
 [api+'/orders',[200,{order:null}]],
 [api+'/publication',[200,{state:'not-published',entitled:false,publicId:null,publicPath:null,url:null,liveGeneration:0,pending:null}]],
 [api+'/previews',[200,{previews:[]}]],
]);
test('Current ordinary startup waits for held first catalogue before session and saved-list reads',{timeout:60000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated Chromium');
 const before=JSON.stringify(record),reads=[],browserReads=[],writes=[],outside=[],unexpected=[],errors=[],blocked=[];
 let origin,browser,ctx,signalCatalogue,releaseCatalogue,timer,held=false,expired=false,released=false;
 const started=new Promise(r=>signalCatalogue=r);
 const gate=new Promise(r=>releaseCatalogue=r);
 const release=()=>{if(!released){released=true;clearTimeout(timer);releaseCatalogue();}};
 const server=createServer(async(req,res)=>{
  const p=new URL(req.url,origin).pathname;
  const respond=(status,type,body)=>{if(res.destroyed)return;res.writeHead(status,{'content-type':type,'content-length':body.length,'cache-control':'no-store'});res.end(body);};
  if(req.method!=='GET'){writes.push(req.method+' '+p);respond(405,'text/plain',Buffer.alloc(0));return;}
  if(dto.has(p)){
   reads.push(p);
   if(p==='/api/templates'&&!held){held=true;timer=setTimeout(()=>{expired=true;release();},10000);signalCatalogue();await gate;}
   const [status,body]=dto.get(p);respond(status,'application/json',Buffer.from(JSON.stringify(body)));return;
  }
  if(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?)$/.test(p)){unexpected.push(p);respond(404,'text/plain',Buffer.alloc(0));return;}
  try{const file=resolve(dist,'.'+(p==='/app/'?'/app/index.html':p));assert.ok(file.startsWith(dist+sep));respond(200,mime[extname(file)],await readFile(file));}
  catch{unexpected.push(p);respond(404,'text/plain',Buffer.alloc(0));}
 });
 t.after(async()=>{
  release();
  const failures=[];const close=async f=>{try{await f();}catch(e){failures.push(e);}};
  if(ctx)await close(()=>ctx.close());if(browser)await close(()=>browser.close());
  if(server.listening)await close(()=>new Promise((r,j)=>{server.closeAllConnections();server.close(e=>e?j(e):r());}));
  for(const rows of [outside,writes,unexpected,errors])await close(()=>assert.deepEqual(rows,[]));
  if(failures.length)throw new AggregateError(failures,'Startup fixture cleanup/egress');
 });
 await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r);});origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(req.method()!=='GET'){writes.push(req.method()+' '+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p)){blocked.push(p);return route.abort();}
  if(p.startsWith('/api/'))browserReads.push(p);
  return route.continue();
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 const boot=page.locator('#studio-boot'),workspace=page.locator('#workspace'),card=page.locator('#invite-list button[data-id="'+id+'"]'),form=page.locator('#draft-form');
 const doc=await page.goto(origin+'/app/',{waitUntil:'domcontentloaded'});assert.equal(doc.status(),200);
 // Wait for the actual HTTP request (not for an arbitrary startup sleep).
 let startTimeout;
 try{await Promise.race([started,new Promise((_,j)=>{startTimeout=setTimeout(()=>j(Error('First catalogue request not observed')),10000);})]);}
 finally{clearTimeout(startTimeout);}
 await expect(boot).toHaveText('Opening the studio…');await expect(boot).toBeVisible();
 await expect(workspace).toBeHidden();await expect(page.locator('#auth')).toBeHidden();await expect(card).toHaveCount(0);await expect(form).toBeHidden();
 // Fixed local observation window while first HTTP response is deliberately
 // still withheld; this is not an approved timing threshold.
 await page.waitForTimeout(350);
 assert.equal(held,true);assert.equal(released,false);assert.equal(expired,false);
 const pre={serverReads:[...reads],browserReads:[...browserReads],boot:await boot.isVisible(),workspace:await workspace.isVisible(),cardCount:await card.count(),form:await form.isVisible()};
 t.diagnostic('STARTUP_GATE_HELD '+JSON.stringify(pre));
 for(const observed of [pre.serverReads,pre.browserReads]){
  assert.equal(observed.filter(p=>p==='/api/auth/capabilities').length,1);
  assert.equal(observed.filter(p=>p==='/api/templates').length,1);
  assert.equal(observed.includes('/api/auth/get-session'),false);
  assert.equal(observed.includes('/api/invitations'),false);
 }
 assert.equal(pre.boot,true);assert.equal(pre.workspace,false);assert.equal(pre.cardCount,0);assert.equal(pre.form,false);
 const session=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/auth/get-session');
 const list=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/invitations');
 release();
 const [sessionResponse,listResponse]=await Promise.all([session,list]);
 assert.equal(sessionResponse.status(),200);assert.deepEqual(await sessionResponse.json(),{user:owner});
 assert.equal(listResponse.status(),200);assert.deepEqual(await listResponse.json(),{ownerId:owner.id,invitations:[record],pageCursor:null,nextCursor:null});
 await expect(boot).toBeHidden();await expect(workspace).toBeVisible();await expect(card).toBeVisible();
 await expect(page.locator('#template-select option[value=naadu]')).toHaveText('Naadu');
 await expect(form).toBeHidden();
 const detail=page.waitForResponse(r=>new URL(r.url()).pathname===api);
 await card.click();const detailResponse=await detail;assert.equal(detailResponse.status(),200);assert.deepEqual(await detailResponse.json(),record);
 await expect(form).toBeVisible();await expect(form.locator('[name=title]')).toHaveValue(record.draft.title);
 await expect(page.locator('#editor-draft-version')).toContainText('Saved draft version 3');await expect(page.locator('#save-state')).toHaveText('Saved');
 await expect(page.locator('#chosen-template')).toHaveText('Naadu');
 const after={serverReads:[...reads],browserReads:[...browserReads],boot:await boot.isVisible(),workspace:await workspace.isVisible(),form:await form.isVisible(),title:await form.locator('[name=title]').inputValue(),recordUnchanged:JSON.stringify(record)===before,expired,blocked};
 t.diagnostic('STARTUP_GATE_RELEASED '+JSON.stringify(after));
 assert.equal(expired,false);assert.equal(after.recordUnchanged,true);
 for(const observed of [after.serverReads,after.browserReads]){
  for(const p of ['/api/auth/capabilities','/api/templates','/api/auth/get-session','/api/invitations',api])assert.equal(observed.filter(x=>x===p).length,1);
  assert.ok(observed.indexOf('/api/templates')<observed.indexOf('/api/auth/get-session'));
  assert.ok(observed.indexOf('/api/auth/get-session')<observed.indexOf('/api/invitations'));
 }
 assert.equal(after.boot,false);assert.equal(after.workspace,true);assert.equal(after.form,true);
});

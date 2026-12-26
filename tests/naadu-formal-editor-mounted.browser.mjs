// Focused mounted Customer UI guard regression. Real native local Worker,
// real verified fictional session and D1. No actual account, media, provider,
// publication or external network. Broader lifecycle is a separate QA suite.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,sep} from 'node:path';
import test from 'node:test';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium} from 'playwright';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const origin='https://localhost:8788',dist=resolve(process.env.CUSTOMER_NATIVE_DIST||resolve(root,'dist'));
const release=JSON.stringify({version:8,approvalRef:'fixture-formal-only',effectiveAt:1,templates:['naadu']});
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
const fixtureText='Fictional host invites you to the ceremony';

test('mounted formal UI holds staged person edits, ignores a stale actual review response and keeps gate-off V8 read-only',{timeout:150_000},async t=>{
  const common={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
    BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex')};
  const {outputFiles}=await build({entryPoints:[resolve(root,'workers/application/index.mjs')],bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
  const outbound=[],worker=(name,bindings)=>({name,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
    modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,d1Databases:{DB:'formal-ui-guard'},
    r2Buckets:{DRAFTS:'formal-guard-owned',PUBLISHED_HTML:'formal-guard-live',PUBLIC_ASSETS:'formal-guard-assets'},outboundService:'denied'});
  const runtime=new Miniflare(convertV4MiniflareOptions({workers:[
    worker('on',{...common,INVITATION_FORMAL_NAADU_RELEASE:release}),worker('off',common),
    {name:'denied',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(request,env){return env.RECORD.fetch(request)}}',
      serviceBindings:{RECORD(request){outbound.push(new URL(request.url).hostname);return new Response(null,{status:502});}}}
  ]}));t.after(async()=>{await runtime.dispose();assert.deepEqual(outbound,[]);});
  const on=await runtime.getWorker('on'),off=await runtime.getWorker('off'),db=await runtime.getD1Database('DB','on');
  for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
    const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
    await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  }
  const reviewSql=await readFile(resolve(root,'workers/application/optional-migrations/formal-invitation-review/0001.sql'),'utf8');
  await db.batch(reviewSql.split(/^-- @statement\s*$/m).slice(1).map(s=>s.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean).map(s=>db.prepare(s)));
  const json=async(response,status)=>{assert.equal(response.status,status,await response.clone().text());return response.json();};
  let cookie;
  const send=(app,url,method='GET',data)=>app.fetch(origin+url,{method,redirect:'manual',headers:{origin,...(cookie?{cookie}:{}),...(data===undefined?{}:{'content-type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)})});
  const email='formal-guard-fictional@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
  await json(await send(on,'/api/auth/sign-up/email','POST',{name:'Fictional formal owner',email,password}),200);
  const captured=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first();
  const mail=await readAuthEmail(common,captured);assert.equal(mail.email,email);assert.equal(new URL(mail.url).origin,origin);
  const confirmed=await on.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(confirmed.status));await confirmed.body?.cancel();
  const signed=await send(on,'/api/auth/sign-in/email','POST',{email,password});
  cookie=signed.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await json(signed,200);
  const actor=(await json(await send(on,'/api/auth/get-session'),200)).user;
  assert.equal(actor.emailVerified,true);
  const legacy=await json(await send(off,'/api/invitations','POST',{templateId:'naadu'}),201);
  const blank=await json(await send(on,'/api/invitations','POST',{templateId:'naadu'}),201);
  const api='/api/invitations/'+blank.id, review=api+'/formal-review';
  const seeded=await json(await send(on,api,'PUT',{version:blank.version,draft:{...blank.draft,title:'Fictional formal invitation',
    sections:[{id:'formal-one',type:'text',enabled:true,title:'Fictional formal title',text:fixtureText,imageAssetId:'',imageAlt:'',images:[]}],
    ceremonies:[{id:'function-one',enabled:true,title:'Fictional ceremony',date:'2028-02-29',time:'11:10',timeZone:'Asia/Kolkata',venue:'Fictional hall'}],
    formalBindings:[{kind:'formal-invitation',version:1,sectionId:'formal-one',parties:[{name:'Fictional inviting person',role:'Host',honorific:''}],functionIds:['function-one']}]}}),200);
  const stored=async()=>db.prepare('SELECT draft,draft_version FROM invitations WHERE id=? AND owner_id=?').bind(blank.id,actor.id).first();
  assert.equal((await stored()).draft_version,seeded.version);
  const initialReview=await json(await send(on,review+'?draftVersion='+seeded.version),200);
  assert.equal(initialReview.state,'needs-review');
  const browser=await chromium.launch({headless:true,...(process.env.LOCAL_CHROMIUM?{executablePath:process.env.LOCAL_CHROMIUM}:{})});
  t.after(()=>browser.close());
  const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  const pos=cookie.indexOf('=');await ctx.addCookies([{name:cookie.slice(0,pos),value:cookie.slice(pos+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
  let active=on,holdNext=true;
  const held=deferred(),releaseHeld=deferred();t.after(()=>releaseHeld.resolve());
  const blocked=[],writes=[],reviews=[],errors=[],detailReads=[];
  await ctx.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),method=req.method();
    if(url.origin!==origin||['image','media'].includes(req.resourceType())||url.pathname.startsWith('/audio/')){blocked.push(method+' '+url.origin+url.pathname);return route.abort();}
    if(url.pathname.startsWith('/preview/')){blocked.push(method+' '+url.pathname);return route.abort();}
    if(url.pathname.startsWith('/api/')){
      if(method!=='GET'&&!(method==='PUT'&&url.pathname===api)&&!(method==='POST'&&url.pathname===review)){blocked.push(method+' '+url.pathname);return route.abort();}
      const headers=new Headers(await req.allHeaders());headers.set('origin',origin);
      const response=await active.fetch(req.url(),{method,headers,body:req.postDataBuffer()||undefined,redirect:'manual'});
      if(method==='PUT')writes.push(response.status);
      if(url.pathname===api&&method==='GET')detailReads.push(response.status);
      const body=Buffer.from(await response.arrayBuffer());
      if(url.pathname===review){
        reviews.push({method,query:url.search,body:method==='POST'?req.postDataJSON():null,status:response.status});
        if(holdNext&&method==='GET'){holdNext=false;assert.equal(response.status,200);held.resolve(JSON.parse(body));await releaseHeld.promise;}
      }
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
    }
    const path=resolve(dist,'.'+(url.pathname==='/app/'?'/app/index.html':url.pathname));
    if(!path.startsWith(dist+sep))return route.abort();
    return route.fulfill({path});
  });
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(20_000);
  await page.goto(origin+'/app/?invitation='+blank.id);
  const formal=page.locator('[data-formal-editor="formal-one"]'),card=page.locator('[data-section="formal-one"]');
  await formal.waitFor();
  assert.equal((await held.promise).state,'needs-review');
  const record=page.locator('#formal-review-record'),check=page.locator('#formal-review-check');
  assert.equal(await record.isDisabled(),true);
  const ceremonyTitle=page.locator('#owner-ceremony-list [data-ceremony="function-one"] [data-field="title"]');
  const personButton=formal.getByRole('button',{name:'Add inviting person',exact:true});
  await personButton.evaluate(node=>{window.formalPointerTarget=node;window.formalPointerEvents=[];for(const type of ['pointerdown','pointerup','click'])document.addEventListener(type,e=>window.formalPointerEvents.push([type,e.target===node]),{capture:true,once:true});});
  await ceremonyTitle.fill('Fictional renamed ceremony');
  await personButton.click();
  assert.equal(await page.evaluate(()=>window.formalPointerTarget.isConnected),true);
  assert.deepEqual(await page.evaluate(()=>window.formalPointerEvents),[['pointerdown',true],['pointerup',true],['click',true]]);
  assert.equal(await formal.locator('[data-formal-function="function-one"] + span').textContent(),'Fictional renamed ceremony');
  const name=formal.getByLabel('Name (required)');
  await name.fill('Fictional staged unsent person');
  const ceremonyVisible=page.locator('#owner-ceremony-list [data-ceremony="function-one"] [data-field="enabled"]');
  await ceremonyVisible.uncheck();
  assert.equal(await formal.locator('[data-formal-function="function-one"] + span').textContent(),'Fictional renamed ceremony (hidden)');
  await ceremonyVisible.check();
  assert.equal(await formal.locator('[data-formal-function="function-one"] + span').textContent(),'Fictional renamed ceremony');
  assert.equal(await name.inputValue(),'Fictional staged unsent person');
  await page.locator('#draft-form button[type=submit]').click();
  await page.locator('#owner-add-ceremony').click();
  await card.getByRole('button',{name:/^Duplicate section/}).click();
  const privateLink=page.locator('#private-preview');
  assert.equal(await privateLink.getAttribute('href'),'/preview/'+blank.id+'/');
  const tabs=ctx.pages().length;
  await privateLink.click();assert.equal(ctx.pages().length,tabs);
  await page.locator('#invite-list button[data-id="'+legacy.id+'"]').click();
  await page.waitForTimeout(800);
  assert.equal(await name.inputValue(),'Fictional staged unsent person');
  assert.equal(await page.locator('#section-list > [data-section]').count(),1);
  assert.equal(await page.locator('#owner-ceremony-list > [data-ceremony]').count(),1);
  assert.equal(writes.length,0);assert.equal((await stored()).draft_version,seeded.version);
  assert.equal(await record.isDisabled(),true);
  await formal.getByRole('button',{name:'Add person to draft',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#save-state')?.textContent==='Saved');
  assert.deepEqual(writes,[200]);
  const applied=await stored();assert.equal(applied.draft_version,seeded.version+1);
  assert.equal(JSON.parse(applied.draft).ceremonies[0].title,'Fictional renamed ceremony');
  assert.equal(JSON.parse(applied.draft).formalBindings[0].parties[1].name,'Fictional staged unsent person');
  // Genuine older needs-review response arrives only after a newer CAS ACK.
  // It must not authorize the newly acknowledged version's review.
  releaseHeld.resolve();
  await check.waitFor({state:'visible'});await page.waitForFunction(()=>!document.querySelector('#formal-review-check').disabled);
  assert.equal(await record.isDisabled(),true);
  const currentVersion=seeded.version+1;
  const response=page.waitForResponse(r=>new URL(r.url()).pathname===review&&new URL(r.url()).searchParams.get('draftVersion')===String(currentVersion));
  await check.click();assert.equal((await response).status(),200);
  await page.waitForFunction(()=>!document.querySelector('#formal-review-record').disabled);
  const post=page.waitForResponse(r=>new URL(r.url()).pathname===review&&r.request().method()==='POST');
  await record.click();assert.equal((await post).status(),200);
  await page.waitForFunction(()=>document.querySelector('#formal-review-status')?.textContent.includes('Review recorded'));
  assert.equal(await record.isDisabled(),true);
  assert.equal(reviews.filter(r=>r.method==='POST').length,1);
  assert.deepEqual(reviews.find(r=>r.method==='POST').body,{draftVersion:currentVersion});
  assert.equal(reviews.find(r=>r.method==='POST').query,'');
  const beforeOff=await stored(), beforeReview=reviews.length;
  active=off;await page.reload();await page.locator('#formal-editor-unavailable').waitFor({state:'visible'});
  assert.equal(await page.locator('#draft-form').isVisible(),false);
  assert.equal(await page.locator('#formal-sections-panel').isVisible(),false);
  assert.equal(await page.locator('#formal-review-panel').isVisible(),false);
  assert.equal(await page.locator('#formal-sharing-panel').isVisible(),false);
  await page.locator('#invite-list button[data-id="'+legacy.id+'"]').click();
  await page.locator('#draft-form').waitFor({state:'visible'});
  assert.equal(await page.locator('#add-section select option[value="formal-invitation"]').count(),0);
  assert.equal(await page.locator('#formal-share-controls').isVisible(),true);
  assert.deepEqual(await stored(),beforeOff);assert.equal(reviews.length,beforeReview);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM formal_invitation_reviews WHERE invitation_id=?').bind(blank.id).first()).n,1);
  assert.deepEqual(writes,[200]);assert.ok(detailReads.every(status=>status===200));assert.deepEqual(errors,[]);
  assert.ok(blocked.every(x=>x.startsWith('GET '+origin+'/brand/')),JSON.stringify(blocked));
  assert.deepEqual(outbound,[]);
  t.diagnostic('Actual native current draft and compiled editor: staged input survived blocked actions, one CAS write, genuine stale review response ignored, one exact review POST, gate-off V8 untouched and V1 available.');
});

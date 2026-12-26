// Focused existing Customer formal+preview-wait composition. Native Worker,
// current verified fictional owner and native D1; real ordinary popup, exact
// owned PUT acknowledgement held in fixture, no provider/media/live action.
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
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};

test('actual dirty formal preview shares the existing bounded save lease; exact ACK opens once, timeout requires explicit retry',{timeout:150_000},async t=>{
  const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
    BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
    INVITATION_FORMAL_NAADU_RELEASE:JSON.stringify({version:8,approvalRef:'fictional-formal-preview-only',effectiveAt:1,templates:['naadu']})};
  const {outputFiles}=await build({entryPoints:[resolve(root,'workers/application/index.mjs')],bundle:true,write:false,
    platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
  const outbound=[],runtime=new Miniflare(convertV4MiniflareOptions({workers:[
    {name:'app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,
      d1Databases:['DB'],r2Buckets:{DRAFTS:'formal-wait-owned',PUBLISHED_HTML:'formal-wait-live',PUBLIC_ASSETS:'formal-wait-assets'},outboundService:'denied'},
    {name:'denied',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(request,env){return env.RECORD.fetch(request)}}',
      serviceBindings:{RECORD(request){outbound.push(new URL(request.url).hostname);return new Response(null,{status:502});}}}
  ]}));t.after(async()=>{await runtime.dispose();assert.deepEqual(outbound,[]);});
  const app=await runtime.getWorker('app'),db=await runtime.getD1Database('DB','app');
  for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){
    const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
    await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  }
  const reviewSql=await readFile(resolve(root,'workers/application/optional-migrations/formal-invitation-review/0001.sql'),'utf8');
  await db.batch(reviewSql.split(/^-- @statement\s*$/m).slice(1).map(s=>s.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean).map(s=>db.prepare(s)));
  const json=async(response,status)=>{assert.equal(response.status,status,await response.clone().text());return response.json();};
  let cookie;
  const send=(url,method='GET',data)=>app.fetch(origin+url,{method,redirect:'manual',headers:{origin,...(cookie?{cookie}:{}),...(data===undefined?{}:{'content-type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)})});
  const email='formal-preview-wait-fictional@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
  await json(await send('/api/auth/sign-up/email','POST',{name:'Fictional formal host',email,password}),200);
  const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
  assert.equal(mail.email,email);assert.equal(new URL(mail.url).origin,origin);
  const confirmed=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(confirmed.status));await confirmed.body?.cancel();
  const signed=await send('/api/auth/sign-in/email','POST',{email,password});
  cookie=signed.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await json(signed,200);
  const actor=(await json(await send('/api/auth/get-session'),200)).user;assert.equal(actor.emailVerified,true);
  const blank=await json(await send('/api/invitations','POST',{templateId:'naadu'}),201),api='/api/invitations/'+blank.id,preview='/preview/'+blank.id+'/';
  const seeded=await json(await send(api,'PUT',{version:blank.version,draft:{...blank.draft,title:'Fictional formal original',
    sections:[{id:'formal-one',type:'text',enabled:true,title:'Fictional formal invitation',text:'Fictional traditional wording',imageAssetId:'',imageAlt:'',images:[]}],
    ceremonies:[{id:'function-one',enabled:true,title:'Fictional ceremony',date:'2028-02-29',time:'11:10',timeZone:'Asia/Kolkata',venue:'Fictional hall'}],
    formalBindings:[{kind:'formal-invitation',version:1,sectionId:'formal-one',parties:[{name:'Fictional inviting host',role:'Host',honorific:''}],functionIds:['function-one']}]}}),200);
  const current=await json(await send(api),200);assert.equal(current.formalManifest?.templateId,'naadu');
  const row=()=>db.prepare('SELECT draft,draft_version FROM invitations WHERE id=? AND owner_id=?').bind(blank.id,actor.id).first();
  const browser=await chromium.launch({headless:true,...(process.env.LOCAL_CHROMIUM?{executablePath:process.env.LOCAL_CHROMIUM}:{})});
  t.after(()=>browser.close());
  const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  const pos=cookie.indexOf('=');await ctx.addCookies([{name:cookie.slice(0,pos),value:cookie.slice(pos+1),url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
  const writes=[],previews=[],blocked=[],errors=[],gates=[];
  let hold;
  const arm=()=>{assert.equal(hold,undefined);const gate={arrived:deferred(),release:deferred()};gates.push(gate);hold=gate;return gate;};
  t.after(()=>gates.forEach(g=>g.release.resolve()));
  await ctx.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),method=req.method(),rp=url.pathname;
    if(url.origin!==origin||['image','media'].includes(req.resourceType())||rp.startsWith('/audio/')){blocked.push(method+' '+url.origin+rp);return route.abort();}
    if(rp.startsWith('/api/')||rp.startsWith('/preview/')){
      if(rp.startsWith('/preview/')&&(method!=='GET'||rp!==preview||url.search)){blocked.push(method+' '+rp+url.search);return route.abort();}
      if(method!=='GET'&&!(method==='PUT'&&rp===api)){blocked.push(method+' '+rp);return route.abort();}
      const headers=new Headers(await req.allHeaders());headers.set('origin',origin);
      const response=await app.fetch(req.url(),{method,headers,body:req.postDataBuffer()||undefined,redirect:'manual'});
      const body=Buffer.from(await response.arrayBuffer());
      if(method==='PUT'){
        assert.equal(response.status,200);
        const accepted=JSON.parse(body);writes.push({version:accepted.version,title:accepted.draft.title});
        const gate=hold;hold=undefined;assert.ok(gate,'only an armed explicit draft write is expected');gate.arrived.resolve(accepted);await gate.release.promise;
      }
      if(rp===preview){previews.push({status:response.status,body:body.toString()});assert.equal(response.status,200);}
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body});
    }
    const path=resolve(dist,'.'+(rp==='/app/'?'/app/index.html':rp));
    if(!path.startsWith(dist+sep))return route.abort();
    return route.fulfill({path});
  });
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(20_000);
  await page.goto(origin+'/app/?invitation='+blank.id);
  const formal=page.locator('[data-formal-editor="formal-one"]'),link=page.locator('#private-preview'),title=page.locator('#draft-form [name=title]');
  await formal.waitFor();assert.equal(await link.getAttribute('href'),preview);
  assert.equal(await page.locator('#formal-permanent-controls').isVisible(),false);
  const popupFromClick=async()=>{const opened=page.waitForEvent('popup');await link.click();return opened;};
  const ready=async()=>{await page.bringToFront();await page.waitForFunction(()=>!document.querySelector('#workspace').inert&&document.querySelector('#save-state').textContent==='Saved');};
  const first=arm();await title.fill('Fictional formal first acknowledged');
  const firstPopup=await popupFromClick();const firstAccepted=await first.arrived.promise;
  assert.equal(firstAccepted.version,seeded.version+1);assert.equal((await row()).draft_version,firstAccepted.version);
  assert.equal(firstPopup.url(),'about:blank');assert.equal(previews.length,0);
  first.release.resolve();
  await firstPopup.waitForURL(origin+preview);assert.match(await firstPopup.locator('body').innerText(),/Fictional formal first acknowledged/);
  assert.equal(previews.length,1);await firstPopup.close();await ready();
  // Same current selection, staged person form: preview guard wins before popup.
  await formal.getByRole('button',{name:'Add inviting person',exact:true}).click();
  const name=formal.getByLabel('Name (required)');await name.fill('Fictional not yet applied');
  const beforeTabs=ctx.pages().length;await link.click();assert.equal(ctx.pages().length,beforeTabs);
  assert.equal(await name.inputValue(),'Fictional not yet applied');
  assert.equal(writes.length,1);assert.equal(previews.length,1);
  await formal.getByRole('button',{name:'Cancel',exact:true}).click();
  const second=arm();await title.fill('Fictional formal late acknowledged');
  const latePopup=await popupFromClick();const secondAccepted=await second.arrived.promise;
  assert.equal(secondAccepted.version,seeded.version+2);assert.equal((await row()).draft_version,secondAccepted.version);
  assert.equal(latePopup.url(),'about:blank');assert.equal(previews.length,1);
  await latePopup.waitForEvent('close',{timeout:15_000});
  await page.waitForFunction(()=>document.querySelector('#private-preview-feedback').textContent.includes('Your draft is still saving'));
  const beforeRetry=ctx.pages().length;await link.click();assert.equal(ctx.pages().length,beforeRetry);
  assert.equal(writes.length,2);assert.equal(previews.length,1);
  second.release.resolve();await ready();
  await page.waitForFunction(()=>document.querySelector('#private-preview-feedback').textContent.includes('Choose Open private preview again'));
  assert.equal(previews.length,1);assert.equal(ctx.pages().length,beforeRetry);
  const retryPopup=await popupFromClick();await retryPopup.waitForURL(origin+preview);
  assert.match(await retryPopup.locator('body').innerText(),/Fictional formal late acknowledged/);
  assert.equal(previews.length,2);await retryPopup.close();await ready();
  assert.deepEqual(writes,[{version:seeded.version+1,title:'Fictional formal first acknowledged'},{version:seeded.version+2,title:'Fictional formal late acknowledged'}]);
  assert.equal((await row()).draft_version,seeded.version+2);
  assert.equal(JSON.parse((await row()).draft).formalBindings[0].parties[0].name,'Fictional inviting host');
  assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
  assert.ok(blocked.every(x=>x.startsWith('GET '+origin+'/brand/')),JSON.stringify(blocked));
  t.diagnostic('Native D1 exact two ACK versions, actual blank popup success, staged guard, bounded timeout, no late navigation or extra PUT, explicit retry actual same-owner private preview.');
});

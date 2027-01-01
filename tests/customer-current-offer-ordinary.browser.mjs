import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {createLocalPublicOfferJournalStore as create} from '../tools/rehearsal/public-invitation-offer-d1-journal.mjs';

const origin='https://localhost:8788',offer='fixture-invitation';
const dist=resolve(process.env.CUSTOMER_PUBLIC_OFFER_STATIC_DIST||'dist');
const root=fileURLToPath(new URL('..',import.meta.url));
const op=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const terms={currency:'INR',sellingAmountPaisa:17239,referenceAmountPaisa:28613,hostingCalendarMonths:12,hostingStartBasis:'first-successful-publication',advertisedTotalTaxInclusive:true};
const publish=(expectedVersion,n,patch={})=>({action:'publish',expectedVersion,operationId:op(n),terms:{...terms,...patch}});
const withdraw=(expectedVersion,n)=>({action:'withdraw',expectedVersion,operationId:op(n)});
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
async function ddl(db,file){
 let buf='',trigger=false;
 for(const line of (await readFile(file,'utf8')).split(/\r?\n/)){
  if(!line.trim()||line.trim().startsWith('--'))continue;buf+=line+'\n';
  if(/CREATE TRIGGER/i.test(line))trigger=true;
  if((trigger&&/\bEND;\s*$/i.test(line))||(!trigger&&/;\s*$/.test(line))){await db.prepare(buf.trim()).run();buf='';trigger=false;}
 }
 assert.equal(buf.trim(),'');
}
test('ordinary compiled Customer catalogue renders only an eligible fictional offer response without enabling checkout',{timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_PUBLIC_OFFER_APP_READ:'enabled',TEST_PUBLIC_OFFER_JOURNAL_D1:'enabled',
  AUTH_EMAIL_MODE:'capture',AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),BETTER_AUTH_SECRET:randomBytes(36).toString('hex')};
 const {outputFiles}=await build({stdin:{contents:"import {createLocalPublicOfferApp} from './tools/rehearsal/public-invitation-offer-app-entry.mjs'; export default createLocalPublicOfferApp('fixture-invitation');",resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const egress=[];
 const spec=(name,config)=>({name,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],
  bindings:config,d1Databases:{DB:'fictional-private-app',PUBLIC_OFFER_JOURNAL:'fictional-public-journal'},outboundService:'no-egress'});
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[
  spec('app',bindings),spec('default-off',{...bindings,TEST_PUBLIC_OFFER_APP_READ:'off'}),
  {name:'writer',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:'fictional-public-journal'}},
  {name:'no-egress',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(request,env){return env.RECORD.fetch(request)}}',serviceBindings:{RECORD(request){egress.push(new URL(request.url).hostname);return new Response(null,{status:502});}}}
 ]}));t.after(async()=>{await mf.dispose();assert.deepEqual(egress,[]);});
 const app=await mf.getWorker('app'),off=await mf.getWorker('default-off');
 const db=await mf.getD1Database('DB','app'),writerDB=await mf.getD1Database('DB','writer');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql'])await ddl(db,'workers/application/migrations/'+name);
 await ddl(writerDB,'tools/rehearsal/migrations/public-invitation-offer-journal.local.sql');
 const writer=create({...bindings,DB:writerDB});assert.ok(writer);
 // Existing real native local account/session, no external email or real user.
 const email='fictional-offer-ui@example.invalid',password='Fictional offer browser passphrase '+randomBytes(12).toString('hex');
 const auth=(path,data)=>app.fetch(origin+'/api/auth/'+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(data)});
 const signup=await auth('sign-up/email',{name:'Fictional Offer Host',email,password});assert.equal(signup.status,200);
 const user=(await signup.json()).user;
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
 assert.equal(mail.email,email);assert.ok([302,303].includes((await app.fetch(mail.url,{redirect:'manual'})).status));
 const login=await auth('sign-in/email',{email,password});assert.equal(login.status,200);
 const pair=login.headers.getSetCookie().find(value=>value.startsWith('__Secure-better-auth.session_token=')).split(';')[0];
 const cookieName=pair.slice(0,pair.indexOf('=')),cookieValue=pair.slice(pair.indexOf('=')+1);
 const receipt=await app.fetch(origin+'/api/auth/get-session',{headers:{cookie:pair}});
 const identity=await receipt.json();assert.equal(identity.user.id,user.id);assert.equal(identity.user.emailVerified,true);
 const browser=await chromium.launch({args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});t.after(()=>context.close());
 await context.addCookies([{name:cookieName,value:cookieValue,url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 const page=await context.newPage(),writes=[],outside=[],pageErrors=[],catalogueReads=[];
 page.on('pageerror',error=>pageErrors.push(error.message));
 let variant='native',hold=null;
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url()),p=url.pathname;
  if(url.origin!==origin){outside.push(url.origin);return route.abort();}
  if(request.method()!=='GET'){writes.push({method:request.method(),p});return route.abort();}
  if(p.startsWith('/api/')){
   if(p!=='/api/templates'&&!p.startsWith('/api/auth/')&&p!=='/api/invitations'&&!p.startsWith('/api/save-date'))return route.abort();
   const headers=await request.allHeaders();
   if(p==='/api/templates'){
    catalogueReads.push(variant);
    if(hold){const h=hold;hold=null;h.started.resolve();await h.release.promise;}
    if(variant==='fail')return route.fulfill({status:503,contentType:'application/json',body:'{"error":"temporary_failure"}'});
    const response=await (variant==='default-off'?off:app).fetch(request.url(),{headers,redirect:'manual'});
    const value=await response.json();
    assert.equal(value.checkoutEnabled,false);assert.equal(value.sandboxPrice,null);
    if(variant==='malformed')value.publicInvitationOffer={...value.publicInvitationOffer,privateNote:'must-never-render'};
    return route.fulfill({status:response.status,contentType:'application/json',headers:{'cache-control':'no-store'},body:JSON.stringify(value)});
   }
   const response=await app.fetch(request.url(),{headers,redirect:'manual'});
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  }
  if(p!=='/app/'&&!/^\/app\/(?:studio\.(?:js|css)|formal-invitation-editor\.js|design-copy\.js|customer-(?:planning|registration-drafts|registration-presentation|hosting-presentation|payment-presentation|public-offer)\.js)$/.test(p)&&!/^\/_astro\/[a-zA-Z0-9_.-]+\.(?:js|css)$/.test(p))return route.abort();
  const file=resolve(dist,'.'+(p==='/app/'?'/app/index.html':p));assert.ok(file.startsWith(dist+sep));
  try{return route.fulfill({contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html',body:await readFile(file)});}
  catch{return route.abort();}
 });
 await page.goto(origin+'/app/');
 const panel=page.locator('#customer-current-offer'),values=page.locator('#customer-current-offer-values');
 const createDraft=page.getByRole('button',{name:'Create a draft',exact:true});
 const noPrice=async()=>{await expect(panel).toBeHidden();await expect(values).toBeHidden();await expect(values).toHaveText('');};
 const price=async(selling,reference)=>{
  await expect(panel).toBeVisible();await expect(values).toBeVisible();
  await expect(values).toContainText(selling);await expect(values).toContainText('12 calendar months from first successful publication');await expect(values).toContainText('Tax included.');
  if(reference===null){await expect(values.locator('s')).toHaveCount(0);await expect(values).not.toContainText('Reference price');}
  else{await expect(values.locator('s')).toHaveText(reference);await expect(values).toContainText('Reference price');}
  await expect(values).toContainText('Selling price');await expect(panel).not.toContainText('must-never-render');
  assert.equal(await panel.locator('a,form').count(),0);
  assert.equal(await panel.getByRole('button').count(),0);
 };
 const refreshNow=async()=>{await page.reload();if(variant==='fail'){const retry=page.getByRole('button',{name:'Retry loading designs'});await expect(retry).toBeEnabled();await expect(page.locator('#create-intent-feedback')).toContainText('Could not load designs.');}else await expect(createDraft).toBeEnabled();};
 await expect(createDraft).toBeEnabled();await expect(page.locator('#customer-public-offer')).toHaveCount(0);await expect(panel).toBeHidden();await noPrice();
 const first=publish(0,1);assert.equal((await writer.apply(offer,first)).ok,true);await refreshNow();await price('₹172.39','₹286.13');
 for(const width of [320,390,1440]){
  await page.setViewportSize({width,height:844});
  await panel.scrollIntoViewIfNeeded();
  const geometry=await panel.evaluate(node=>({client:node.clientWidth,scroll:node.scrollWidth,viewport:innerWidth,rect:node.getBoundingClientRect().toJSON()}));
  assert.ok(geometry.client>0&&geometry.scroll<=geometry.client+1&&geometry.rect.left>=-1&&geometry.rect.right<=geometry.viewport+1,JSON.stringify({width,geometry}));

 }
 const h={started:deferred(),release:deferred()};hold=h;
 try{await page.reload({waitUntil:'domcontentloaded'});await h.started.promise;await noPrice();assert.equal((await writer.apply(offer,publish(1,2,{sellingAmountPaisa:19579,referenceAmountPaisa:19579}))).ok,true);}finally{h.release.resolve();}
 await expect(createDraft).toBeEnabled();await price('₹195.79',null);await expect(values).not.toContainText('₹172.39');
 assert.equal((await writer.apply(offer,first)).receipt.replayed,true);await refreshNow();await price('₹195.79',null);
 variant='malformed';await refreshNow();await noPrice();
 variant='native';await refreshNow();await price('₹195.79',null);
 variant='fail';await refreshNow();await noPrice();
 variant='default-off';await refreshNow();await noPrice();
 variant='native';await refreshNow();await price('₹195.79',null);
 assert.equal((await writer.apply(offer,withdraw(2,3))).ok,true);await refreshNow();await noPrice();
 assert.equal((await writer.apply(offer,first)).receipt.replayed,true);await refreshNow();await noPrice();
 assert.equal((await writer.apply(offer,publish(3,4,{sellingAmountPaisa:20591,referenceAmountPaisa:null}))).ok,true);await refreshNow();await price('₹205.91',null);
 await expect(page.getByRole('button',{name:'Create a draft',exact:true})).toBeEnabled();
 assert.equal((await db.prepare('SELECT count(*) n FROM payment_orders').first()).n,0);
 assert.equal((await db.prepare('SELECT count(*) n FROM invitations').first()).n,0);
 const journal=await writerDB.prepare('SELECT version FROM local_public_offer_journal ORDER BY version').all();assert.deepEqual(journal.results,[{version:1},{version:2},{version:3},{version:4}]);
 // A current native session whose fictional email verification is no longer
 // valid must never retain the just-rendered local price values.
 await db.prepare('UPDATE user SET emailVerified=0 WHERE id=?').bind(user.id).run();
 const unverified=await (await app.fetch(origin+'/api/auth/get-session',{headers:{cookie:pair}})).json();
 assert.equal(unverified.user.id,user.id);assert.equal(unverified.user.emailVerified,false);
 await page.reload();await expect(page.locator('#workspace')).toBeHidden();await expect(panel).toBeHidden();await expect(values).toHaveText('');
 await context.clearCookies();await page.reload();await expect(page.getByRole('heading',{name:'Sign in',exact:true})).toBeVisible();await expect(panel).toBeHidden();await expect(values).toHaveText('');
 assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(pageErrors,[]);assert.ok(catalogueReads.length>=10);
 t.diagnostic('Ordinary apex-primary compiled Customer UI + existing fictional local catalogue response fixture: 320/390/1440 display, current prices/term/tax only, pending/malformed/503/default-off/withdrawal clears, no stale price in observed response, unverified and signed-out clear, no checkout or Customer writes/egress. Fixture producer is not an ordinary authority.');
});

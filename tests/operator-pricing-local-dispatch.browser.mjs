import {enrollmentStep} from './fixtures/operator-enrollment-step.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium} from 'playwright';
import {hashPassword} from 'better-auth/crypto';
import {createOTP} from '@better-auth/utils/otp';
import {base32} from '@better-auth/utils/base32';
import {handleAuth,resolveNativeOperatorAssurance} from '../workers/application/auth.mjs';
import {createFixturePricingDispatchHandler} from './fixtures/operator-pricing-local-dispatch-http.mjs';
import {createLocalPublicOfferJournalStore as publicStore} from '../tools/rehearsal/public-invitation-offer-d1-journal.mjs';
import {renderLocalPricingInteraction as render} from './fixtures/operator-pricing-local-dispatch-browser-ui.mjs';
const base='https://shubhavele.life',owner='fixture-owner',prefix='/__fixture/operator/pricing/';
async function ddl(db,path){
 let buf='',tr=false;for(const line of (await fs.readFile(path,'utf8')).split(/\r?\n/)){
  const s=line.trim();if(!s||s.startsWith('--'))continue;buf+=line+'\n';
  if(/^CREATE TRIGGER\b/i.test(s))tr=true;
  if(s.endsWith(';')&&(!tr||/\bEND;$/i.test(s))){await db.prepare(buf).run();buf='';tr=false}
 }assert.equal(buf,'');
}
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
test('actual local authenticated Admin browser Save, review, publication, unknown reconciliation, withdrawal and revocation',async t=>{
 // Same isolated native #754 fixture setup; no production auth relaxation or real data.
 const worker=(name,database)=>({name,modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response()}}',d1Databases:{DB:database}});
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[worker('pricing-auth','fictional-private-browser'),worker('public-writer','fictional-public-browser'),worker('public-reader','fictional-public-browser')]}));t.after(()=>mf.dispose());
 const DB=await mf.getD1Database('DB','pricing-auth'),publicDB=await mf.getD1Database('DB','public-writer'),readerDB=await mf.getD1Database('DB','public-reader');
 for(const migration of ['migrations/0001_auth.sql','optional-migrations/operator-native-totp/0001.sql','optional-migrations/native-pricing/0001.sql','optional-migrations/native-pricing/0002_private_draft_terms.sql','optional-migrations/native-pricing/0003_private_draft_advertised_price.sql'])await ddl(DB,'workers/application/'+migration);
 for(const migration of ['operator-pricing-publish-intent.local.sql','operator-pricing-public-dispatch.local.sql'])await ddl(DB,'tools/rehearsal/migrations/'+migration);
 await ddl(publicDB,'tools/rehearsal/migrations/public-invitation-offer-journal.local.sql');
 const env={DB,APP_ORIGIN:base,APP_ENV:'production',BETTER_AUTH_SECRET:crypto.randomUUID()+crypto.randomUUID(),AUTH_PRODUCTION_APPROVED:'true',AUTH_EMAIL_OUTBOX_KEY:crypto.randomUUID()+'f',RESEND_API_KEY:'fixture-no-email',AUTH_FROM:'fixture@example.test',OPERATOR_TOTP_ENABLED:'true',OPERATOR_TOTP_OWNER_ID:owner,SUPER_ADMIN_ENABLED:'true',OPERATOR_PRICING_UI_ENABLED:'true',OPERATOR_MFA_MODE:'native-owner'};
 const local={...env,APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_OPERATOR_PRICING_HTTP_FIXTURE:'enabled',TEST_OPERATOR_PRICING_PUBLISH_INTENT:'enabled',
  TEST_OPERATOR_PRICING_PUBLIC_DISPATCH:'enabled',OPERATOR_PRICING_TERMS_DRAFT_ENABLED:'true',OPERATOR_PRICING_ADVERTISED_PRICE_DRAFT_ENABLED:'true'};
 const pubFlags={APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_PUBLIC_OFFER_JOURNAL_D1:'enabled'};
 const writer=publicStore({...pubFlags,DB:publicDB}),reader=publicStore({...pubFlags,DB:readerDB});
 let fault='none',writes=0,reads=0;
 const store={reconcile:async(id,cmd)=>{reads++;const result=await writer.reconcile(id,cmd);
  if(fault==='revoke')await DB.prepare('UPDATE local_pricing_publish_scopes SET revoked_at=? WHERE subject=?').bind(Date.now(),owner).run();
  if(fault==='unknown-after'&&reads%2===0)return {status:'unavailable'};
  return result;},
  apply:async(id,cmd)=>{writes++;const r=await writer.apply(id,cmd);if(fault==='unknown-after')throw Error('fixture lost ACK');return r;}};
 const adapter=createFixturePricingDispatchHandler(env,local,store);
 const password=crypto.randomUUID()+'!A7',enrollmentKey=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-',''),now=Date.now();
 await DB.prepare('INSERT INTO user(id,email,name,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)').bind(owner,owner+'@example.test','Fixture',now,now).run();
 await DB.prepare('INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)').bind(crypto.randomUUID(),owner,'credential',owner,await hashPassword(password),now,now).run();
 await DB.prepare('INSERT INTO operator_native_subject(user_id,active,enrollment_digest,enrollment_expires_ms) VALUES(?,1,?,?)').bind(owner,await hash(enrollmentKey),now+60000).run();
 for(const action of ['pricing.read','pricing.edit'])await DB.prepare("INSERT INTO operator_native_pricing_scopes(subject,action,granted_by,granted_at) VALUES(?,?,'fixture',?)").bind(owner,action,now).run();
 const jar=new Map(),cookie=()=>[...jar].map(([k,v])=>k+'='+v).join('; ');
 async function auth(path,data){
  const headers={cookie:cookie(),origin:base,'cf-connecting-ip':'192.0.2.55'};if(data)headers['content-type']='application/json';
  const r=await handleAuth(new Request(base+'/api/auth/'+path,{method:data?'POST':'GET',headers,body:data?JSON.stringify(data):undefined}),env);
  for(const item of r.headers.getSetCookie()){const pair=item.split(';')[0],i=pair.indexOf('=');if(pair.slice(i+1))jar.set(pair.slice(0,i),pair.slice(i+1));else jar.delete(pair.slice(0,i))}
  return {status:r.status,data:await r.json()};
 }
 const login=()=>auth('sign-in/email',{email:owner+'@example.test',password});
 assert.equal((await login()).status,200);
 const enrollment=await auth('two-factor/enable',{password,enrollmentKey});assert.equal(enrollment.status,200);
 const otp=createOTP(base32.decode(new URL(enrollment.data.totpURI).searchParams.get('secret')));
 const firstWindow=await enrollmentStep(otp);
 assert.equal((await auth('two-factor/verify-totp',{code:firstWindow.code})).status,200);
 await firstWindow.waitForLogin();await auth('sign-out',{});jar.clear();
 assert.equal((await login()).data.twoFactorRedirect,true);assert.equal((await auth('two-factor/verify-totp',{code:await otp.totp()})).status,200);
 const browser=await chromium.launch({headless:true,...(process.env.LOCAL_CHROMIUM?{executablePath:process.env.LOCAL_CHROMIUM}:{}),args:['--no-sandbox']});t.after(()=>browser.close());
 const ctx=await browser.newContext({viewport:{width:390,height:844}});
 const putCookies=async()=>{
  await ctx.clearCookies();await ctx.addCookies([...jar].map(([name,value])=>({name,value,url:base+'/',secure:true,httpOnly:true,sameSite:'Lax'})));
 };
 await putCookies();
 const page=await ctx.newPage(),offerId='standard-invitation';
 const make=(action,privateRevision,expectedPublicVersion)=>({action,offerId,privateRevision,expectedPublicVersion,operationId:crypto.randomUUID()});
 let viewRevision=1,command=make('publish',1,0),selection=null,withdraw=null,previous=null,last=null,original=null;
 const posts=[],blocked=[],errors=[];
 const publicCount=async()=> (await readerDB.prepare('SELECT COUNT(*) n FROM local_public_offer_journal').first()).n;
 const match=(candidate,body)=>candidate&&['action','offerId','privateRevision','expectedPublicVersion','operationId'].every(k=>String(candidate[k]??'')===body.get(k));
 async function html(request){
  const proof=await resolveNativeOperatorAssurance(request,env);
  if(!proof)return new Response('Fresh fixture verification required',{status:403});
  return render({env:local,proof,offerId,viewRevision,command,selection,withdraw,previous,last});
 }
 // All browser navigation intercepted, no real domain egress. No product route.
 await page.route('**/*',async route=>{
  const r=route.request(),url=new URL(r.url());
  if(url.origin!==base||!['view','save','select','dispatch'].some(p=>url.pathname===prefix+p)){
   blocked.push(url.origin+url.pathname);return route.abort();
  }
  try{
   const method=r.method(),headers=await r.allHeaders();
   const request=new Request(r.url(),{method,headers,body:method==='POST'?r.postDataBuffer():undefined});
   let response;
   if(method==='GET'&&url.pathname===prefix+'view')response=await html(request);
   else if(method==='POST'&&['save','select','dispatch'].some(p=>url.pathname===prefix+p)){
    const kind=url.pathname.slice(prefix.length),body=new URLSearchParams(r.postData()??'');
    const acted=kind==='save'?null:[command,withdraw,previous].find(c=>match(c,body));
    if(kind!=='save')assert.ok(acted,'only exact fixture command from actual visible form');
    const outcome=await adapter(request);const result=await outcome.json();
    posts.push({kind,operationId:acted?.operationId,status:outcome.status,error:result.error??null,transport:{originPresent:Boolean(headers.origin),originMatches:headers.origin===base,fetchSitePresent:Boolean(headers['sec-fetch-site']),fetchSiteSameOrigin:headers['sec-fetch-site']==='same-origin',cookiePresent:Boolean(headers.cookie)}});
    last={kind,status:outcome.status,result,command:acted};
    if(kind==='save'&&outcome.status===201){
     viewRevision=result.offer.revision;command=make('publish',viewRevision,0);selection=null;
    }else if(kind==='select'){selection=outcome.status===200&&result.state==='selection-recorded'?result:null;}
    else if(kind==='dispatch'){
     if([401,403].includes(outcome.status))selection=null;
     if(outcome.status===200&&result.state==='recorded-current'){
      if(acted.action==='publish'){
       original=acted;withdraw=make('withdraw',null,result.receipt.version);
      }else{
       previous=original;withdraw=null;selection=null;command=make('publish',viewRevision,result.receipt.version);
      }
     }
    }
    response=await html(new Request(base+prefix+'view',{headers}));
   }else throw Error('unexpected fixture method');
   await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
  }catch(e){errors.push(String(e));await route.fulfill({status:500,body:'Fixture failed'});}
 });
 const panel=()=>page.getByRole('region',{name:'Local delivery rehearsal'});
 const status=()=>panel().getByRole('status',{name:'Local delivery status'});
 const receipt=()=>page.getByRole('region',{name:'Private offer revision review'});
 const click=async name=>{await Promise.all([page.waitForNavigation({waitUntil:'load'}),page.getByRole('button',{name,exact:true}).click()]);assert.deepEqual(errors,[]);};
 const text=async re=>assert.match(await status().innerText(),re);
 await page.goto(base+prefix+'view');assert.equal(await panel().count(),1);
 // Existing native Save form, not a synthetic direct DB action; browser submits to exact #754 parser through fixture.
 await page.locator('input[name=price]').fill('172.39');
 await page.locator('input[name=referencePrice]').fill('286.13');
 await page.locator('select[name=initialHostingMonths]').selectOption('12');
 await page.locator('select[name=advertisedTotalTaxInclusive]').selectOption('true');
 await click('Save as new draft');assert.equal(posts.at(-1).status,201,JSON.stringify({status:posts.at(-1).status,error:posts.at(-1).error,transport:posts.at(-1).transport}));await text(/Saved private draft revision 2.*Publication is separate/);
 assert.equal(await publicCount(),0);assert.equal(writes,0);assert.equal(await receipt().count(),0);
 await click('Record private review selection');await text(/Action not authorized.*No new confirmation/);
 assert.equal(posts.at(-1).status,403);assert.equal(await receipt().count(),0);assert.equal(await publicCount(),0);
 // Fresh synthetic Publish scope after actual second password/TOTP verification.
 await DB.prepare("INSERT INTO local_pricing_publish_scopes(subject,action,granted_by,granted_at) VALUES(?,'pricing.publish','fixture',?)").bind(owner,Date.now()).run();
 const window=await enrollmentStep(otp);await window.waitForLogin();await auth('sign-out',{});jar.clear();
 assert.equal((await login()).data.twoFactorRedirect,true);assert.equal((await auth('two-factor/verify-totp',{code:await otp.totp()})).status,200);
 await putCookies();await page.goto(base+prefix+'view');
 await click('Record private review selection');assert.equal(posts.at(-1).status,200);
 await text(/Private review selection recorded.*does not confirm publication/);
 assert.match(await receipt().innerText(),/Recorded selection: Draft revision 2/);
 assert.equal(await page.getByRole('button',{name:'Save as new draft'}).count(),1);
 assert.equal(await page.getByRole('button',{name:'Publish selected local offer'}).count(),1);
 assert.equal(await publicCount(),0);assert.equal(writes,0);
 const selectedOperation=command.operationId;
 reads=0;fault='unknown-after';await click('Publish selected local offer');
 assert.equal(posts.at(-1).status,503);await text(/Outcome not confirmed.*Check the same operation/);
 assert.doesNotMatch(await status().innerText(),/publication confirmed/i);assert.equal(await publicCount(),1);assert.equal(writes,1);
 assert.equal(await page.getByRole('button',{name:'Check same local operation'}).count(),1);
 fault='none';await click('Check same local operation');assert.equal(posts.at(-1).operationId,selectedOperation);
 await text(/Local publication confirmed · version 1.*not a hosted release/);
 assert.equal(writes,1);assert.equal(await publicCount(),1);assert.equal((await reader.readCurrent(offerId)).sellingAmountPaisa,17239);
 for(const width of [320,390,1440]){
  await page.setViewportSize({width,height:844});
  assert.ok(await panel().evaluate(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.left>=0&&r.right<=innerWidth+1&&e.scrollWidth<=e.clientWidth+1}));
 }
 await click('Withdraw local offer');await text(/Local withdrawal confirmed · version 2/);
 assert.deepEqual(await reader.readCurrent(offerId),{state:'unavailable'});assert.equal(writes,2);assert.equal(await publicCount(),2);
 await click('Check earlier local operation');assert.equal(posts.at(-1).operationId,selectedOperation);
 await text(/Earlier local operation recorded; it is not the current public state/);
 assert.doesNotMatch(await status().innerText(),/publication confirmed/i);assert.equal(writes,2);
 await click('Record private review selection');await text(/Private review selection recorded/);
 assert.match(await receipt().innerText(),/Draft revision 2/);
 fault='revoke';await click('Publish selected local offer');assert.equal(posts.at(-1).status,403);
 await text(/Action not authorized.*No new confirmation/);
 assert.equal(await receipt().count(),0);assert.equal(writes,2);assert.equal(await publicCount(),2);
 assert.deepEqual(await reader.readCurrent(offerId),{state:'unavailable'});
 assert.deepEqual(errors,[]);assert.ok(blocked.every(url=>url===base+'/favicon.ico'));
 t.diagnostic('Actual Chromium native forms + signed synthetic cookie/TOTP + existing #754 adapter and #757 receipt, explicit local-only status/readback, zero outbound browser or provider. No runtime mount.');
});

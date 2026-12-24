import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {hashPassword} from 'better-auth/crypto';
import {createOTP} from '@better-auth/utils/otp';
import {base32} from '@better-auth/utils/base32';
import {chromium} from 'playwright';
import {handleAuth} from '../workers/application/auth.mjs';
import {handleNativeAnalytics} from '../workers/application/native-analytics.mjs';
const ORIGIN='https://shubhavele.life',PATH='/admin/analytics/',owner='fixture-measurement-owner',visitor='fixture-measurement-visitor';
async function ddl(db,path){
 let buf='',trigger=false;
 for(const line of (await fs.readFile(path,'utf8')).split(/\r?\n/)){
  const s=line.trim();if(!s||s.startsWith('--'))continue;buf+=s+'\n';
  if(/^CREATE TRIGGER\b/i.test(s))trigger=true;
  if(s.endsWith(';')&&(!trigger||/\bEND;$/i.test(s))){await db.prepare(buf).run();buf='';trigger=false;}
 }assert.equal(buf,'');
}
const digest=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),n=>n.toString(16).padStart(2,'0')).join('');
test('native operator analytics candidate status requires actual Better Auth session/TOTP; no production aggregate or tracking',async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'app',modules:true,compatibilityDate:'2026-12-01',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));
 t.after(()=>mf.dispose());const DB=await mf.getD1Database('DB','app');
 for(const p of ['migrations/0001_auth.sql','optional-migrations/operator-native-totp/0001.sql'])await ddl(DB,'workers/application/'+p);
 let accessCalls=0;
 const env={DB,APP_ORIGIN:ORIGIN,APP_ENV:'production',APP_PRIMARY_HOST_TARGET:'apex-primary',BETTER_AUTH_SECRET:crypto.randomUUID()+crypto.randomUUID(),AUTH_PRODUCTION_APPROVED:'true',AUTH_EMAIL_OUTBOX_KEY:crypto.randomUUID()+crypto.randomUUID(),RESEND_API_KEY:'fixture-do-not-send',AUTH_FROM:'fixture@example.invalid',OPERATOR_TOTP_ENABLED:'true',OPERATOR_TOTP_OWNER_ID:owner,OPERATOR_MFA_MODE:'native-owner',SUPER_ADMIN_ENABLED:'true',OPERATOR_ANALYTICS_UI_ENABLED:'true',OPERATOR_ACCESS:{fetch:async()=>{accessCalls++;throw Error('unexpected authorization service call')}}};
 const password='Temporary fictional test password 9!',setup=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
 for(const who of [owner,visitor]){
   await DB.prepare('INSERT INTO user(id,email,name,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)').bind(who,who+'@example.invalid','Fictional account',Date.now(),Date.now()).run();
   await DB.prepare('INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)').bind(crypto.randomUUID(),who,'credential',who,await hashPassword(password),Date.now(),Date.now()).run();
 }
 await DB.prepare('INSERT INTO operator_native_subject(user_id,active,enrollment_digest,enrollment_expires_ms) VALUES(?,1,?,?)').bind(owner,await digest(setup),Date.now()+60000).run();
 const makeUser=()=>{
  const jar=new Map(),cookie=()=>[...jar].map(([k,v])=>k+'='+v).join('; ');
  const send=(path,opts={},e=env)=>handleNativeAnalytics(new Request(ORIGIN+path,{method:opts.method||'GET',headers:{cookie:cookie(),origin:ORIGIN,'sec-fetch-site':'same-origin',...opts.headers},body:opts.body}),e);
  const auth=async(path,data)=>{
   const r=await handleAuth(new Request(ORIGIN+'/api/auth/'+path,{method:data?'POST':'GET',headers:{cookie:cookie(),origin:ORIGIN,'sec-fetch-site':'same-origin','cf-connecting-ip':'192.0.2.77',...(data?{'content-type':'application/json'}:{})},body:data?JSON.stringify(data):undefined}),env);
   for(const c of r.headers.getSetCookie()){const pair=c.split(';')[0],i=pair.indexOf('=');if(pair.slice(i+1))jar.set(pair.slice(0,i),pair.slice(i+1));else jar.delete(pair.slice(0,i));}
   return {status:r.status,data:await r.json()};
  };
  return {jar,cookie,send,auth};
 };
 const a=makeUser(),b=makeUser(),anon=makeUser(),login=(u,who)=>u.auth('sign-in/email',{email:who+'@example.invalid',password});
 assert.equal((await login(a,owner)).status,200);assert.equal((await login(b,visitor)).status,200);
 await t.test('feature off, signed out, password-only owner and ordinary verified visitor fail closed',async()=>{
  assert.equal((await anon.send(PATH)).status,401);assert.equal((await b.send(PATH)).status,403);assert.equal((await a.send(PATH)).status,403);
  assert.equal((await a.send(PATH,{}, {...env,OPERATOR_ANALYTICS_UI_ENABLED:undefined})).status,404);
  assert.equal((await a.send(PATH,{}, {...env,REQUIRE_CLOUDFLARE_ACCESS:'true'})).status,404);
  assert.equal((await a.send(PATH,{}, {...env,OPERATOR_MFA_MODE:'legacy'})).status,404);
  assert.equal(await a.send('/admin/'),null);assert.equal(await a.send('/api/super-admin/analytics'),null);
 });
 const en=await a.auth('two-factor/enable',{password,enrollmentKey:setup});assert.equal(en.status,200);
 const otp=createOTP(base32.decode(new URL(en.data.totpURI).searchParams.get('secret')));
 assert.equal((await a.auth('two-factor/verify-totp',{code:await otp.hotp(Math.floor(Date.now()/30000)-1)})).status,200);
 await a.auth('sign-out',{});a.jar.clear();assert.equal((await login(a,owner)).data.twoFactorRedirect,true);assert.equal((await a.auth('two-factor/verify-totp',{code:await otp.totp()})).status,200);
 await t.test('actual verified native operator sees readiness only; no implied dashboard or report grant',async()=>{
  const res=await a.send(PATH);assert.equal(res.status,200);assert.match(res.headers.get('cache-control'),/no-store/);
  assert.match(res.headers.get('content-security-policy'),/default-src 'none'/);assert.equal(res.headers.get('referrer-policy'),'no-referrer');
  const html=await res.text();assert.match(html,/Measurement source not connected/);assert.match(html,/Owner verification is not permission to read analytics data/);
  assert.match(html,/Excluded/);assert.match(html,/unavailable, not zero/);assert.doesNotMatch(html,new RegExp(owner+'|'+visitor+'|<script|<iframe|<form'));
  assert.equal(accessCalls,0);
 });
 await t.test('metadata and query checks deny browser-controlled scope, prefetch, cross-site, sibling, writes and forged origin',async()=>{
  for(const headers of [{'sec-fetch-site':'cross-site'},{'sec-fetch-site':'same-site'},{'sec-fetch-site':''},{'sec-purpose':'prefetch'},{purpose:'prefetch'},{origin:'https://evil.example'}])assert.equal((await a.send(PATH,{headers})).status,403);
  assert.equal((await a.send(PATH+'?tenant=synthetic')).status,400);
  assert.equal((await a.send(PATH,{method:'POST',body:'scope=analytics.read'})).status,405);
  assert.equal((await handleNativeAnalytics(new Request('https://evil.example'+PATH),env)).status,404);
  assert.equal(accessCalls,0);
 });
 await t.test('Chromium exercises exact candidate handler for the actual OTP session at five widths',async()=>{
  const out=process.env.SHUBHAVELE_ANALYTICS_SCREENSHOTS;if(out)await fs.mkdir(out,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.SHUBHAVELE_TEST_CHROMIUM,headless:true,args:['--no-sandbox']});
  t.after(()=>browser.close());const ctx=await browser.newContext();let external=0,errors=0;
  await ctx.route('**/*',async route=>{
   const r=route.request(),url=new URL(r.url());
   if(url.origin!==ORIGIN||url.pathname!==PATH){external++;return route.abort();}
   const response=await handleNativeAnalytics(new Request(r.url(),{method:r.method(),headers:{...r.headers(),cookie:a.cookie(),'sec-fetch-site':'same-origin',origin:ORIGIN}}),env);
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
  });
  const page=await ctx.newPage();page.on('pageerror',()=>errors++);
  for(const width of [320,360,390,768,1440]){
   await page.setViewportSize({width,height:900});
   assert.equal((await page.goto(ORIGIN+PATH)).status(),200);
   assert.equal(await page.getByRole('heading',{name:'Analytics',exact:true}).count(),1);
   assert.equal(await page.getByRole('heading',{name:'Measurement source not connected'}).count(),1);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   assert.equal(await page.locator('script,iframe,form').count(),0);
   assert.equal(await page.getByRole('link',{name:'Operator tools',exact:true}).count(),1);
   if(out)await page.screenshot({path:out+'/analytics-'+width+'.png',fullPage:true});
   if(width===320){await page.keyboard.press('Tab');assert.equal(await page.locator(':focus').textContent(),'Skip to measurement status');await page.keyboard.press('Enter');assert.equal(new URL(page.url()).hash,'#main');}
  }
  assert.equal(external,0);assert.equal(errors,0);assert.equal(accessCalls,0);
 });
 await t.test('revocation fences actual proof before subsequent status reads',async()=>{
  await DB.prepare('UPDATE operator_native_subject SET epoch=epoch+1 WHERE user_id=?').bind(owner).run();
  assert.equal((await a.send(PATH)).status,403);
  await a.auth('sign-out',{});a.jar.clear();assert.equal((await a.send(PATH)).status,401);assert.equal(accessCalls,0);
 });
});


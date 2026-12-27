import { enrollmentStep } from './fixtures/operator-enrollment-step.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {hashPassword} from 'better-auth/crypto';
import {createOTP} from '@better-auth/utils/otp';
import {base32} from '@better-auth/utils/base32';
import {handleAuth,getIdentity,resolveNativeOperatorAssurance} from '../workers/application/auth.mjs';
import {handleOperatorPricing} from '../workers/application/operator-pricing.mjs';
const base='https://shubhavele.life',owner='fixture-owner';
async function ddl(db,path){
 let buf='',tr=false;for(const line of (await fs.readFile(path,'utf8')).split(/\r?\n/)){
  const s=line.trim();if(!s||s.startsWith('--'))continue;buf+=line+'\n';
  if(/^CREATE TRIGGER\b/i.test(s))tr=true;
  if(s.endsWith(';')&&(!tr||/\bEND;$/i.test(s))){await db.prepare(buf).run();buf='';tr=false}
 }assert.equal(buf,'');
}
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
test('actual Better Auth password and authenticator receipt can authorize same-D1 pricing editor with ISO session expiry',async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'pricing-auth',modules:true,compatibilityDate:'2026-12-01',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));t.after(()=>mf.dispose());
 const DB=await mf.getD1Database('DB','pricing-auth');for(const migration of ['migrations/0001_auth.sql','optional-migrations/operator-native-totp/0001.sql','optional-migrations/native-pricing/0001.sql'])await ddl(DB,'workers/application/'+migration);
 const env={DB,APP_ORIGIN:base,APP_ENV:'production',BETTER_AUTH_SECRET:crypto.randomUUID()+crypto.randomUUID(),AUTH_PRODUCTION_APPROVED:'true',AUTH_EMAIL_OUTBOX_KEY:crypto.randomUUID()+'f',RESEND_API_KEY:'fixture-no-email',AUTH_FROM:'fixture@example.test',OPERATOR_TOTP_ENABLED:'true',OPERATOR_TOTP_OWNER_ID:owner,SUPER_ADMIN_ENABLED:'true',OPERATOR_PRICING_UI_ENABLED:'true',OPERATOR_MFA_MODE:'native-owner'};
 const password=crypto.randomUUID()+'!A7', enrollmentKey=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-',''),now=Date.now();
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
 const browse=(path='/admin/pricing/',opts={})=>handleOperatorPricing(new Request(base+path,{...opts,headers:{cookie:cookie(),'sec-fetch-site':'same-origin',...opts.headers}}),env,getIdentity);
 assert.equal((await login()).status,200);
 assert.equal((await browse()).status,403); // password session is not native assurance
 const enrollment=await auth('two-factor/enable',{password,enrollmentKey});assert.equal(enrollment.status,200);
 const otp=createOTP(base32.decode(new URL(enrollment.data.totpURI).searchParams.get('secret')));
 const enrollmentWindow=await enrollmentStep(otp);
 assert.equal((await auth('two-factor/verify-totp',{code:enrollmentWindow.code})).status,200);
 await enrollmentWindow.waitForLogin();
 await auth('sign-out',{});jar.clear();
 assert.equal((await login()).data.twoFactorRedirect,true);
 assert.equal((await auth('two-factor/verify-totp',{code:await otp.totp()})).status,200);
 const proof=await resolveNativeOperatorAssurance(new Request(base+'/admin/pricing/',{headers:{cookie:cookie()}}),env);assert.ok(proof);
 const expiry=await DB.prepare("SELECT typeof(expiresAt) AS storage, CAST(unixepoch(expiresAt,'subsec')*1000 AS INTEGER) AS ms FROM session WHERE id=?").bind(proof.sessionId).first();
 assert.equal(expiry.storage,'text');assert.ok(expiry.ms>Date.now());
 const view=await browse();assert.equal(view.status,200);assert.match(await view.text(),/Pricing drafts/);
 const form=new URLSearchParams({offerId:'studio-pro',expectedRevision:'1',operation:crypto.randomUUID(),reason:'correction',price:'998.25',storageGB:'100'});
 const edited=await browse('/admin/pricing/revise',{method:'POST',headers:{origin:base,'content-type':'application/x-www-form-urlencoded'},body:form});
 assert.equal(edited.status,200);assert.match(await edited.text(),/Draft saved/);
 assert.equal((await DB.prepare("SELECT amount_paisa FROM operator_native_price_versions WHERE offer_id='studio-pro' AND revision=2").first()).amount_paisa,99825);
 await auth('sign-out',{});assert.equal((await browse()).status,401);
});

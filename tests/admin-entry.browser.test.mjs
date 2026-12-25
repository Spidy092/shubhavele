// Native D1 and Better Auth browser coverage; all identities and authenticator material are disposable fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'node:http';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { hashPassword } from 'better-auth/crypto';
import { createOTP } from '@better-auth/utils/otp';
import { base32 } from '@better-auth/utils/base32';
import { chromium } from '@playwright/test';
import {createApp} from '../workers/application/index.mjs';
const origin='https://shubhavele.life',owner='fixture-only-owner',other='fixture-only-customer';
const BASELINE=process.env.SHV_ADMIN_ENTRY_BASELINE==='1',screenDir=process.env.SHV_ADMIN_ENTRY_SCREEN_DIR,axePath=process.env.SHV_ADMIN_ENTRY_AXE;
async function ddl(db,file){let buf='',tr=false;for(const l of (await fs.readFile(file,'utf8')).split(/\r?\n/)){const s=l.trim();if(!s||s.startsWith('--'))continue;buf+=l+'\n';if(/^CREATE TRIGGER\b/i.test(s))tr=true;if(s.endsWith(';')&&(!tr||/\bEND;$/i.test(s))){await db.prepare(buf).run();buf='';tr=false;}}assert.equal(buf,'');}
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
test('native Admin entry states, private setup and permission boundaries in actual Chromium',async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'entry',modules:true,compatibilityDate:'2026-12-01',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));t.after(()=>mf.dispose());
 const DB=await mf.getD1Database('DB','entry');
 for(const name of (await fs.readdir('workers/application/migrations')).sort())await ddl(DB,'workers/application/migrations/'+name);
 await ddl(DB,'workers/application/optional-migrations/operator-native-totp/0001.sql');
 const secret=crypto.randomUUID()+crypto.randomUUID(),password=crypto.randomUUID()+'!A8',key=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
 let operatorRequests=0,operatorStatus=403;
 const env={DB,APP_ORIGIN:origin,APP_ENV:'production',APP_PRIMARY_HOST_TARGET:'apex-primary',BETTER_AUTH_SECRET:secret,AUTH_PRODUCTION_APPROVED:'true',AUTH_EMAIL_OUTBOX_KEY:crypto.randomUUID()+'f',RESEND_API_KEY:'fixture-no-email',AUTH_FROM:'fixture@example.test',OPERATOR_TOTP_ENABLED:'true',OPERATOR_TOTP_OWNER_ID:owner,SUPER_ADMIN_ENABLED:'true',OPERATOR_MFA_MODE:'native-owner',OPERATOR_ACCESS:{fetch:async()=>{operatorRequests++;return new Response(null,{status:operatorStatus});}}};
 const app=createApp();
 for(const id of [owner,other]){await DB.prepare('INSERT INTO user(id,email,name,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)').bind(id,id+'@example.test','Fictional customer',Date.now(),Date.now()).run();await DB.prepare('INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)').bind(crypto.randomUUID(),id,'credential',id,await hashPassword(password),Date.now(),Date.now()).run();}
 await DB.prepare('INSERT INTO operator_native_subject(user_id,active) VALUES(?,1)').bind(owner).run();
 const jar=()=>new Map(),header=j=>[...j].map(([k,v])=>k+'='+v).join('; ');
 async function request(j,p,data,headers={}){const res=await app.fetch(new Request(origin+p,{method:data===undefined?'GET':'POST',headers:{cookie:header(j),origin,'cf-connecting-ip':'192.0.2.29',accept:'application/json',...headers,...(data===undefined?{}:{'content-type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)})}),env);for(const c of res.headers.getSetCookie()){const pair=c.split(';')[0],i=pair.indexOf('=');if(pair.slice(i+1))j.set(pair.slice(0,i),pair.slice(i+1));else j.delete(pair.slice(0,i));}return res;}
 const login=(j,id)=>request(j,'/api/auth/sign-in/email',{email:id+'@example.test',password});
 const signedout=jar(),ownerJar=jar(),otherJar=jar();
 assert.equal((await login(ownerJar,owner)).status,200);assert.equal((await login(otherJar,other)).status,200);
 const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{}),args:['--no-sandbox','--disable-dev-shm-usage']});t.after(()=>browser.close());
 const mimes={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png'};
 async function render(j,width,title,state,status=403,tag=null){
 const host=createServer(async(req,res)=>{try{
  const url=new URL(req.url,origin);
  if(url.pathname.startsWith('/admin')||url.pathname.startsWith('/api/')){
   const response=await app.fetch(new Request(origin+url.pathname+url.search,{method:req.method,headers:{...req.headers,cookie:header(j),'cf-connecting-ip':'192.0.2.29'}}),env);
   const headers=Object.fromEntries(response.headers);if(headers.location?.startsWith(origin))headers.location=headers.location.slice(origin.length);res.writeHead(response.status,headers);res.end(Buffer.from(await response.arrayBuffer()));return;
  }
  let p=path.resolve('dist','.'+url.pathname);if((await fs.stat(p)).isDirectory())p=path.join(p,'index.html');res.writeHead(200,{'Content-Type':mimes[path.extname(p)]||'application/octet-stream'});res.end(await fs.readFile(p));
 }catch{res.writeHead(404);res.end('Fixture not found');}});
 await new Promise(resolve=>host.listen(0,'127.0.0.1',resolve));
 const browserOrigin='http://127.0.0.1:'+host.address().port;
 const ctx=await browser.newContext({viewport:{width,height:900}}),page=await ctx.newPage(),outside=[],errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',e=>{if(/Content Security Policy/i.test(e.text()))errors.push('CSP');});
 await ctx.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin!==browserOrigin){outside.push(u.origin);return route.abort();}return route.continue();});
 try{const res=await page.goto(browserOrigin+'/admin/');if(!BASELINE){assert.equal(res.status(),status);await page.getByRole('heading',{name:title,exact:true}).waitFor();const h=res.headers();assert.match(h['cache-control'],/no-store/);assert.match(h['x-robots-tag'],/noindex/);assert.match(h['content-security-policy'],/frame-ancestors 'none'/);assert.equal(await page.locator('.primary').evaluate(el=>el.getBoundingClientRect().height>=44),true);assert.equal(await page.locator('.primary').getAttribute('href'),state);if(tag)assert.equal(await page.locator('.tag').textContent(),tag);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);assert.equal(await page.locator('body').innerText().then(s=>s.includes(owner)||s.includes(other)||s.includes(key)),false);assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);assert.ok(await page.locator('.brand img').evaluate(el=>el.complete&&el.naturalWidth>0));if(axePath){await page.evaluate(await fs.readFile(axePath,'utf8'));const result=await page.evaluate(async()=>window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}}));assert.deepEqual(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),[]);}if(screenDir){await fs.mkdir(screenDir,{recursive:true});await page.screenshot({path:path.join(screenDir,title.replace(/[^a-z0-9]+/gi,'-')+(tag?'-'+tag.replace(/[^a-z0-9]+/gi,'-'):'')+'-'+width+'.png'),fullPage:true});}return;}
 if(screenDir){await fs.mkdir(screenDir,{recursive:true});await page.screenshot({path:path.join(screenDir,'before-'+(j.size?'owner':'signedout')+'-'+width+'.png'),fullPage:true});}
 console.log('Baseline',width,j.size?'owner':'signed out',res.status(),page.url());
 }finally{await ctx.close();await new Promise(resolve=>host.close(resolve));}}
 if(BASELINE){for(const width of [320,1440]){await render(signedout,width);await render(ownerJar,width);}return;}
 for(const width of [320,360,390,768,1440]){
   await render(signedout,width,'Welcome to Super Admin.','/app/?entry=admin',401);
   await render(ownerJar,width,'Set up your authenticator.','/app/operator-mfa/',403,'Setup approval required');
 }
 await render(otherJar,390,'Administration is restricted.','/app/');
 assert.equal(operatorRequests,0);
 await DB.prepare('UPDATE user SET emailVerified=0 WHERE id=?').bind(other).run();await render(otherJar,390,'Verify your account.','/app/?entry=admin',401);await DB.prepare('UPDATE user SET emailVerified=1 WHERE id=?').bind(other).run();
 await DB.prepare('UPDATE operator_native_subject SET active=0 WHERE user_id=?').bind(owner).run();await render(ownerJar,390,'Security setup is unavailable.','/app/');await DB.prepare('UPDATE operator_native_subject SET active=1 WHERE user_id=?').bind(owner).run();
 const raw=await request(signedout,'/api/super-admin/summary');assert.equal(raw.status,401);assert.deepEqual(await raw.json(),{error:'verified_login_required'});
 assert.equal((await request(ownerJar,'/api/super-admin/summary')).status,403);
 const explicitJson=await request(signedout,'/admin/');assert.equal(explicitJson.status,401);assert.deepEqual(await explicitJson.json(),{error:'verified_login_required'});
 const implicit=await app.fetch(new Request(origin+'/admin/'),env);assert.match(implicit.headers.get('content-type'),/text\/html/);assert.equal(implicit.status,401);
 const head=await app.fetch(new Request(origin+'/admin/',{method:'HEAD',headers:{accept:'text/html'}}),env);assert.equal(head.status,401);assert.equal(await head.text(),'');
 const bad=await app.fetch(new Request(origin+'/admin/?redirect=https://untrusted.example.test/&email=private',{headers:{accept:'text/html'}}),env);assert.equal(bad.status,401);assert.equal((await bad.text()).includes('untrusted.example.test'),false);
 const alias=await app.fetch(new Request(origin+'/admin',{headers:{accept:'text/html'}}),env);assert.equal(alias.status,401);
 await DB.prepare('UPDATE operator_native_subject SET enrollment_digest=?,enrollment_expires_ms=? WHERE user_id=?').bind(await hash(key),Date.now()+60000,owner).run();
 await render(ownerJar,390,'Set up your authenticator.','/app/operator-mfa/',403,'Authenticator setup ready');
 // Use the real native Better Auth endpoints, never persist or screenshot the test secret.
 const en=await request(ownerJar,'/api/auth/two-factor/enable',{password,enrollmentKey:key});assert.equal(en.status,200);const setup=await en.json();
 const totp=createOTP(base32.decode(new URL(setup.totpURI).searchParams.get('secret')));
 await render(ownerJar,390,'Finish authenticator setup.','/app/operator-mfa/');
 // A previous-window code can age out between generation and server verification.
 // Confirm enrollment in the current window, then use a distinct live step for login.
 const stepMs=30_000;
 const enrollmentStep=Math.floor(Date.now()/stepMs);
 assert.equal((await request(ownerJar,'/api/auth/two-factor/verify-totp',{code:await totp.hotp(enrollmentStep),trustDevice:false})).status,200);
 await render(ownerJar,390,'Verify your sign-in.','/app/operator-mfa/');
 assert.equal((await request(ownerJar,'/api/auth/sign-out',{})).status,200);ownerJar.clear();
 const untilNextStep=(enrollmentStep+1)*stepMs-Date.now();
 if(untilNextStep>0)await new Promise(resolve=>setTimeout(resolve,untilNextStep+1));
 const challenge=await login(ownerJar,owner);assert.equal(challenge.status,200);assert.equal((await challenge.json()).twoFactorRedirect,true);
 assert.equal((await request(ownerJar,'/api/auth/two-factor/verify-totp',{code:await totp.totp(),trustDevice:false})).status,200);
 await render(ownerJar,390,'Account verified. Permission required.','/admin/tools/');
 operatorStatus=503;
 await render(ownerJar,390,'We couldn’t check your access.','/admin/',503);
 assert.ok(operatorRequests>=2);
});

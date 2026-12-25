import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium} from 'playwright';
import {hashPassword} from 'better-auth/crypto';
import {createApp} from '../workers/application/index.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),dist=resolve(process.env.SHV_AUTH_UI_STATIC_DIST||resolve(root,'dist'));
const ORIGIN='https://shubhavele.life';
const types={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.ico':'image/x-icon'};
async function ddl(db,path){
 let buf='',trigger=false;
 for(const line of (await fs.readFile(path,'utf8')).split(/\r?\n/)){
  const s=line.trim();if(!s||s.startsWith('--'))continue;buf+=s+'\n';
  if(/^CREATE TRIGGER\b/i.test(s))trigger=true;
  if(s.endsWith(';')&&(!trigger||/\bEND;$/i.test(s))){await db.prepare(buf).run();buf='';trigger=false;}
 }assert.equal(buf,'');
}
test('actual customer account entry adapts to real capability and auth state locally',{timeout:90000},async t=>{
 const baseline=process.env.SHV_AUTH_UI_BASELINE_CSS;
 const css=await fs.readFile(baseline||resolve(root,'public/app/studio.css'));
 const out=process.env.SHV_AUTH_UI_SCREENSHOTS;if(out)await fs.mkdir(out,{recursive:true});
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'account-ui',modules:true,compatibilityDate:'2026-12-01',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));
 t.after(()=>mf.dispose());const DB=await mf.getD1Database('DB','account-ui');
 await ddl(DB,resolve(root,'workers/application/migrations/0001_auth.sql'));
 await ddl(DB,resolve(root,'workers/application/migrations/0002_invitations.sql'));
 const fixtureEmail='fictional-verified@example.invalid',fixturePassword='Temporary fictional test password 9!';
 await DB.prepare('INSERT INTO user(id,email,name,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)').bind('fixture-account',fixtureEmail,'Fictional account',Date.now(),Date.now()).run();
 await DB.prepare('INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)').bind(crypto.randomUUID(),'fixture-account','credential','fixture-account',await hashPassword(fixturePassword),Date.now(),Date.now()).run();
 const app=createApp();const normal={DB,APP_ENV:'production',APP_ORIGIN:ORIGIN,APP_PRIMARY_HOST_TARGET:'apex-primary',BETTER_AUTH_SECRET:crypto.randomUUID()+crypto.randomUUID(),AUTH_PRODUCTION_APPROVED:'true',AUTH_EMAIL_OUTBOX_KEY:crypto.randomUUID()+crypto.randomUUID(),RESEND_API_KEY:'fixture-no-send',AUTH_FROM:'fixture@example.invalid',GOOGLE_CLIENT_ID:'fixture-google',GOOGLE_CLIENT_SECRET:'fixture-no-provider'};
 const disabled=await app.fetch(new Request(ORIGIN+'/api/auth/capabilities'),normal);
 assert.deepEqual(await disabled.json(),{google:false,password:true});
 Object.assign(normal,{GOOGLE_OWNER_PILOT:'true',GOOGLE_OWNER_USER_ID:'fixture-account',GOOGLE_OWNER_EMAIL:fixtureEmail});
 let env=normal;
 const cap=await app.fetch(new Request(ORIGIN+'/api/auth/capabilities'),env);assert.deepEqual(await cap.json(),{google:true,password:true});
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,headless:true,args:['--no-sandbox']});t.after(()=>browser.close());
 const ctx=await browser.newContext(),network=[],external=[],errors=[];
 await ctx.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.origin!==ORIGIN){external.push(url.origin);return route.abort();}
  if(url.pathname.startsWith('/api/')){
   network.push(request.method()+' '+url.pathname);
   const headers={...request.headers(),origin:ORIGIN,'sec-fetch-site':'same-origin','cf-connecting-ip':'192.0.2.77'};
   const response=await app.fetch(new Request(request.url(),{method:request.method(),headers,body:request.postData()??undefined}),env);
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
  }
  if(url.pathname==='/app/studio.css')return route.fulfill({status:200,contentType:'text/css',body:css});
  const file=resolve(dist,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
  if(!file.startsWith(dist+sep))return route.fulfill({status:404,body:''});
  try{return route.fulfill({status:200,contentType:types[extname(file)]||'application/octet-stream',body:await fs.readFile(file)});}
  catch{return route.fulfill({status:404,body:''});}
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 const visible=(id)=>page.locator('#'+id).isVisible();
 const rect=(id)=>page.locator('#'+id).boundingBox();
 const snap=async state=>{if(out)await page.screenshot({path:out+'/'+state+'.png',fullPage:true});};
 const measurements=[];
 for(const width of [320,360,390,768,1440]){
  await page.setViewportSize({width,height:720});
  await page.goto(ORIGIN+'/app/');
  await page.locator('#auth').waitFor();
  await page.locator('#auth-submit').waitFor();
  assert.equal(await page.locator('#auth-heading').innerText(),'Sign in');assert.equal(await visible('google-sign-in'),true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const primary=await rect('auth-submit'),google=await rect('google-sign-in');
  const recovery=await page.getByRole('button',{name:'Forgot password?'}).boundingBox();
  measurements.push({width,primaryBottom:Math.round(primary.y+primary.height),googleBottom:Math.round(google.y+google.height),recoveryBottom:Math.round(recovery.y+recovery.height)});
  assert.ok(primary.height>=44&&google.height>=44);
  if(!baseline){assert.ok(primary.y+primary.height<=720,'primary action on first screen: '+width);assert.ok(google.y+google.height<=720,'Google action on first screen: '+width);assert.ok(recovery.y+recovery.height<=720,'password recovery visible in first screen: '+width);assert.ok(recovery.height>=44);assert.ok(Math.abs(primary.width-google.width)<1,'aligned primary and alternative action: '+width);}
  await snap('signin-'+width);
  if(width===320){
   await page.getByRole('button',{name:'Create an account'}).click();assert.equal(await page.locator('#auth-heading').innerText(),'Create an account');assert.equal(await visible('name-field'),true);assert.equal(await visible('password-help'),true);assert.equal(await visible('google-sign-in'),false);assert.equal(await page.locator('#auth-heading').evaluate(e=>e===document.activeElement),true);await snap('signup-320');
   await page.getByRole('button',{name:'Back to sign in'}).click();await page.getByRole('button',{name:'Forgot password?'}).click();assert.equal(await page.locator('#auth-heading').innerText(),'Reset your password');assert.equal(await visible('password-field'),false);assert.equal(await visible('google-sign-in'),false);await snap('forgot-320');
   await page.getByRole('button',{name:'Back to sign in'}).click();await page.getByRole('button',{name:'Resend verification email'}).click();assert.equal(await page.locator('#auth-heading').innerText(),'Verify your email');assert.equal(await visible('password-field'),false);await snap('verify-320');
   await page.getByRole('button',{name:'Back to sign in'}).click();await page.locator('#auth-form [name=email]').fill('fictional-no-account@example.invalid');await page.locator('#auth-form [name=password]').fill('FictionalWrongPassword01!');await page.locator('#auth-submit').click();await page.waitForFunction(()=>document.querySelector('#auth-result').textContent.length>0||!document.querySelector('#studio-error').hidden);assert.equal(await visible('auth'),true);assert.equal(await visible('workspace'),false);await snap('invalid-credentials-320');
  }
 }
 console.log('Sign-in geometry at 720px height:',JSON.stringify(measurements));
 // Match actual server capabilities and protected entry state, never force visibility.
 env={...normal,GOOGLE_CLIENT_ID:undefined,GOOGLE_CLIENT_SECRET:undefined};
 await page.setViewportSize({width:320,height:720});await page.goto(ORIGIN+'/app/');await page.locator('#auth').waitFor();assert.equal(await visible('google-sign-in'),false);await snap('password-only-320');
 env={...normal,RESEND_API_KEY:undefined,AUTH_EMAIL_OUTBOX_KEY:undefined};
 await page.goto(ORIGIN+'/app/');await page.locator('#google-sign-in').waitFor();assert.equal(await visible('auth-form'),false);assert.equal(await page.locator('[data-auth-mode="forgot"]').isVisible(),false);if(!baseline)assert.equal(await page.locator('#google-sign-in').evaluate(e=>getComputedStyle(e).backgroundColor),await page.locator('#auth-submit').evaluate(e=>getComputedStyle(e).backgroundColor));await snap('google-only-320');
 env=normal;await page.goto(ORIGIN+'/app/');await page.locator('#auth').waitFor();await page.locator('#auth-form [name=email]').fill(fixtureEmail);await page.locator('#auth-form [name=password]').fill(fixturePassword);await page.locator('#auth-submit').click();
 await page.locator('#workspace').waitFor();await page.getByText('No invitations yet.',{exact:true}).waitFor();assert.equal(await visible('auth'),false);await snap('signed-in-empty-320');
 await page.locator('#sign-out').click();await page.locator('#auth').waitFor();
 env={...normal,AUTH_PRODUCTION_APPROVED:'false'};
 await page.goto(ORIGIN+'/app/');await page.locator('#locked-local-entry').waitFor();assert.equal(await visible('auth'),false);assert.match(await page.locator('#studio-status').innerText(),/unavailable/);await snap('locked-320');
 await page.getByRole('link',{name:'Try Naadu on this device'}).click();await page.locator('#guest-workspace').waitFor();assert.equal(await visible('auth'),false);await page.locator('#guest-title').fill('Fictional local preview');await page.locator('#guest-open-preview').click();await page.locator('#guest-preview').waitFor();assert.match(await page.frameLocator('#guest-preview').locator('body').innerText(),/Fictional local preview/);await snap('guest-320');
 assert.ok(network.includes('POST /api/auth/sign-in/email'));assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
 assert.ok(!network.some(path=>/sign-in\/social|request-password-reset|send-verification-email/.test(path)));
});

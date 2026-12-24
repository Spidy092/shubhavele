// Run after Astro build: node tests/operator-mfa.browser.mjs [dist-directory].
// Uses fictional HTTP replies and no hosted authentication, grants or real secrets.
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile,stat,mkdir } from 'node:fs/promises';
import { resolve,extname,join } from 'node:path';
const root=resolve(process.argv[2]||'dist'),screens=process.env.SHV_ADMIN_ENTRY_SCREEN_DIR;
if(screens)await mkdir(screens,{recursive:true});
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.woff2':'font/woff2','.webp':'image/webp'};
const host=createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost'),decoded=decodeURIComponent(url.pathname);
  let p=resolve(root,'.'+decoded);
  if(p!==root&&!p.startsWith(root+'/'))throw new Error();
  if((await stat(p)).isDirectory())p=join(p,'index.html');
  res.setHeader('Content-Type',mime[extname(p)]||'application/octet-stream');
  if(decoded==='/app/operator-mfa/'){
   res.setHeader('Cache-Control','private, no-store');
   res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'");
  }
  res.end(await readFile(p));
 }catch{
  if(req.url==='/admin/'){res.setHeader('Content-Type','text/html');res.end('<h1>Fictional admin destination</h1>');}
  else{res.statusCode=404;res.end('Not found');}
 }
});
await new Promise(done=>host.listen(0,'127.0.0.1',done));
const base='http://127.0.0.1:'+host.address().port;
const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{}),args:['--no-sandbox','--disable-dev-shm-usage']});
const fixtureSecret='JBSWY3DPEHPK3PXP',fixtureKey='x'.repeat(48),fixturePassword='FictionalPassword!123';
const owner={id:'fictional-owner',email:'owner@example.test',emailVerified:true,name:'Fictional owner'};
const customer={id:'fictional-customer',email:'customer@example.test',emailVerified:true,name:'Fictional customer'};
async function fixture(viewport,session=null,enabled=true,google=false){
 const ctx=await browser.newContext({viewport}),page=await ctx.newPage();
 let pending=false,enrolled=false,fresh=false,challenge=false;
 const seen=[],outside=[],pageErrors=[];
 const fail=body=>({status:400,body});
 const json=(route,value,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(value)});
 page.on('pageerror',error=>pageErrors.push(error.message));
 page.on('console',msg=>{if(/Content Security Policy|Content-Security-Policy/i.test(msg.text()))pageErrors.push('CSP violation');});
 await ctx.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin!==base){outside.push(url.origin);return route.abort();}
  const path=url.pathname;
  if(!path.startsWith('/api/'))return route.continue();
  const body=route.request().method()==='POST'?route.request().postDataJSON():undefined;
  seen.push({path,body});
  if(path==='/api/auth/capabilities')return json(route,{password:true,google});
  if(path==='/api/templates')return json(route,{templates:[]});
  if(path==='/api/invitations')return json(route,[]);
  if(path==='/api/auth/get-session')return json(route,session?{user:session}:null);
  if(path==='/api/auth/operator-capabilities')return enabled&&session?.id===owner.id
   ?json(route,{canEnroll:!pending&&!enrolled,enrollmentPending:pending,enrolled,hasFreshAssurance:fresh})
   :json(route,{error:'Not found'},404);
  if(path==='/api/auth/two-factor/enable'){
   assert.deepEqual(body,{password:fixturePassword,enrollmentKey:fixtureKey});
   pending=true;return json(route,{totpURI:'otpauth://totp/Shubhavele:fixture?secret='+fixtureSecret+'&issuer=Shubhavele'});
  }
  if(path==='/api/auth/sign-in/social')return json(route,{error:'Fixture does not contact Google'},503);
  if(path==='/api/auth/request-password-reset'||path==='/api/auth/send-verification-email'||path==='/api/auth/reset-password')return json(route,{success:true});
  if(path==='/api/auth/sign-out'){session=null;fresh=false;challenge=false;return json(route,{success:true});}
  if(path==='/api/auth/sign-in/email'){
   assert.equal(body.password,fixturePassword);
   if(body.email===owner.email&&enrolled){challenge=true;session=null;return json(route,{twoFactorRedirect:true});}
   session=body.email===owner.email?owner:customer;return json(route,{user:session});
  }
  if(path==='/api/auth/two-factor/verify-totp'){
   assert.equal(body.trustDevice,false);assert.deepEqual(Object.keys(body).sort(),['code','trustDevice']);
   if(body.code!=='654321')return json(route,{error:'Invalid code'},400);
   if(pending&&session?.id===owner.id){pending=false;enrolled=true;return json(route,{user:session});}
   if(challenge){challenge=false;session=owner;fresh=true;return json(route,{user:session});}
   return json(route,{error:'No challenge'},403);
  }
  return json(route,{error:'Not found'},404);
 });
 const check=async()=>{assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,'horizontal overflow');assert.deepEqual(pageErrors,[]);assert.deepEqual(outside,[]);};
 return {ctx,page,seen,check};
}
try{
 for(const width of [320,360,390,768,1440]){
  const {ctx,page,check}=await fixture({width,height:850},customer,false);
  try{
   await page.goto(base+'/app/operator-mfa/');
   await page.getByRole('heading',{name:'Operator access unavailable'}).waitFor();
   assert.equal(await page.locator('#operator-enroll').isVisible(),false);
   assert.equal(await page.locator('#operator-confirm').isVisible(),false);
   assert.equal(await page.locator('#operator-qr').isVisible(),false);
   await check();
   if(screens)await page.screenshot({path:join(screens,'mfa-unavailable-'+width+'.png'),fullPage:true});
  }finally{await ctx.close();}
 }
 console.log('PASS locked setup at 320/360/390/768/1440');
 const {ctx,page,seen,check}=await fixture({width:390,height:844},owner,true);
 try{
  await page.goto(base+'/app/operator-mfa/');
  await page.getByRole('heading',{name:'Set up an authenticator'}).waitFor();
  if(screens)await page.screenshot({path:join(screens,'mfa-setup-before-secret-390.png'),fullPage:true});
  await page.getByLabel('One-time setup key').fill(fixtureKey);
  await page.getByLabel('Account password').fill(fixturePassword);
  await page.getByRole('button',{name:'Start authenticator setup'}).click();
  await page.getByRole('heading',{name:'Scan, then verify'}).waitFor();
  assert.equal(await page.locator('#operator-manual-key').textContent(),fixtureSecret);
  assert.equal(await page.locator('#operator-qr-canvas').evaluate(el=>el.width>100&&el.height===el.width),true);
  assert.equal(await page.getByLabel('One-time setup key').inputValue(),'');
  assert.equal(await page.getByLabel('Account password').inputValue(),'');
  assert.equal(await page.evaluate(()=>Object.values(localStorage).join('').includes('JBSWY3DPEHPK3PXP')||Object.values(sessionStorage).join('').includes('JBSWY3DPEHPK3PXP')),false);
  for(const width of [320,360,390,768,1440]){await page.setViewportSize({width,height:844});await check();}
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'Hide setup details'}).click();
  assert.equal(await page.locator('#operator-manual-key').textContent(),'');
  assert.equal(await page.locator('#operator-qr-canvas').evaluate(el=>el.width),0);
  await page.reload();
  await page.getByRole('heading',{name:'Finish authenticator setup'}).waitFor();
  assert.equal(await page.locator('#operator-manual-key').textContent(),'');
  assert.equal(await page.locator('#operator-qr').isVisible(),false);
  await page.getByLabel('Six-digit authenticator code').fill('123456');
  await page.getByRole('button',{name:'Confirm authenticator'}).click();
  await page.getByRole('alert').waitFor();
  assert.equal(await page.getByLabel('Six-digit authenticator code').inputValue(),'');
  await page.getByLabel('Six-digit authenticator code').fill('654321');
  await page.getByRole('button',{name:'Confirm authenticator'}).click();
  await page.getByRole('heading',{name:'Verify a fresh sign-in'}).waitFor();
  assert.equal(await page.locator('#operator-enter').isVisible(),false);
  await page.goto(base+'/app/?entry=admin');
  await page.waitForURL('**/app/operator-mfa/');
  await page.getByRole('heading',{name:'Verify a fresh sign-in'}).waitFor();
  await page.getByRole('button',{name:'Sign out and verify again'}).click();
  await page.waitForURL('**/app/?entry=admin');
  await page.getByLabel('Email',{exact:true}).fill(owner.email);
  await page.getByLabel('Password',{exact:true}).fill(fixturePassword);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('heading',{name:'Verify your sign-in'}).waitFor();
  assert.equal(await page.getByLabel('Password',{exact:true}).inputValue(),'');
  assert.equal(await page.locator('#workspace').isVisible(),false);
  const otp=page.getByLabel('Authenticator code',{exact:true});
  assert.equal(await otp.evaluate(el=>document.activeElement===el),true);
  assert.equal(await otp.getAttribute('autocomplete'),'one-time-code');
  await otp.fill('123456');
  await page.getByRole('button',{name:'Verify code'}).click();
  await page.getByText('This code could not be verified.',{exact:false}).waitFor();
  assert.equal(await otp.inputValue(),'');
  await page.getByRole('button',{name:'Back to sign in'}).click();
  await page.getByRole('heading',{name:'Sign in',exact:true}).waitFor();
  await page.getByLabel('Email',{exact:true}).fill(owner.email);
  await page.getByLabel('Password',{exact:true}).fill(fixturePassword);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByRole('heading',{name:'Verify your sign-in'}).waitFor();
  await otp.fill('654321');
  await page.getByRole('button',{name:'Verify code'}).click();
  await page.waitForURL('**/admin/');
  await check();
  assert.equal(seen.some(e=>e.path.includes('backup')),false);
  assert.ok(seen.filter(e=>e.path==='/api/auth/sign-in/email').every(e=>e.body.callbackURL==='/app/?entry=admin'));
 }finally{await ctx.close();}
 console.log('PASS owner enrollment, hidden secret, invalid/retry, password challenge, back and explicit admin destination');
 const ordinary=await fixture({width:360,height:800},null,false);
 try{
  await ordinary.page.goto(base+'/app/');
  await ordinary.page.getByLabel('Email',{exact:true}).fill(customer.email);
  await ordinary.page.getByLabel('Password',{exact:true}).fill(fixturePassword);
  await ordinary.page.getByRole('button',{name:'Sign in',exact:true}).click();
  await ordinary.page.getByRole('heading',{name:'Your invitations'}).waitFor();
  assert.equal(await ordinary.page.locator('#operator-mfa-entry').isVisible(),false);
  assert.equal(await ordinary.page.locator('#totp-field').isVisible(),false);
  await ordinary.check();
 }finally{await ordinary.ctx.close();}
 console.log('PASS ordinary customer sign-in unchanged');
 const recovery=await fixture({width:390,height:844},null,false,true);
 try{
  const p=recovery.page;
  await p.goto(base+'/app/?entry=admin');
  await Promise.all([p.waitForResponse(r=>r.url().endsWith('/api/auth/sign-in/social')),p.getByRole('button',{name:'Continue with Google'}).click()]);
  assert.equal(recovery.seen.find(e=>e.path==='/api/auth/sign-in/social').body.callbackURL,'/app/?entry=admin');
  await p.getByRole('button',{name:'Forgot password?'}).click();
  await p.getByLabel('Email',{exact:true}).fill(owner.email);
  await p.locator('#auth-submit').click();
  await p.waitForFunction(()=>document.querySelector('#auth-result')?.textContent.includes('check your inbox'));
  assert.equal(recovery.seen.find(e=>e.path==='/api/auth/request-password-reset').body.redirectTo,'/app/?mode=reset&entry=admin');
  await p.goto(base+'/app/?entry=admin&mode=reset&token=fixture-recovery-token');
  await p.getByLabel('Password',{exact:true}).fill(fixturePassword);
  await p.locator('#auth-submit').click();
  await p.waitForURL('**/app/?entry=admin');
  assert.equal((new URL(p.url())).search,'?entry=admin');
  await p.goto(base+'/app/?entry=admin&entry=admin&return=https://untrusted.example.test');
  await Promise.all([p.waitForResponse(r=>r.url().endsWith('/api/auth/sign-in/social')),p.getByRole('button',{name:'Continue with Google'}).click()]);
  assert.equal(recovery.seen.filter(e=>e.path==='/api/auth/sign-in/social').at(-1).body.callbackURL,'/app/');
  await recovery.check();
 }finally{await recovery.ctx.close();}
 console.log('PASS fixed admin sign-in/Google/reset continuation; duplicate input cannot redirect');

}finally{await browser.close();await new Promise(done=>host.close(done));}


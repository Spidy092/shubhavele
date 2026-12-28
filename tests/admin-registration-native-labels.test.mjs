import test from 'node:test';
import assert from 'node:assert/strict';
import {customerSettingsPage} from '../workers/application/admin-customer-settings.mjs';

const owner='fictional-label-owner',origin='https://fiction.invalid',path='/admin/customer-settings/';
const labels=[
 ['precision','Currency precision','Precision for the selected currency.'],
 ['minTicketMinor','Minimum ticket price (minor currency units)','Enter the amount in the selected currency’s minor units.'],
 ['maxTicketMinor','Maximum ticket price (minor currency units)','Enter the amount in the selected currency’s minor units.'],
 ['feeMinor','Fee amount (minor currency units)','Enter the amount in the selected currency’s minor units.'],
 ['reservationTtlMs','Reservation time limit (milliseconds)','Enter the duration in milliseconds (1,000 ms = 1 second).'],
 ['maxDeadlineHorizonMs','Maximum deadline window (milliseconds)','Enter the duration in milliseconds (1,000 ms = 1 second).']
];
const flags={CUSTOMER_POLICY_PUBLICATION:'enabled',NATIVE_POLICY_SAVE:'enabled',OPERATOR_TOTP_OWNER_ID:owner,OPERATOR_NATIVE_OWNER_ID:owner};
const user=()=>({id:owner,emailVerified:true});
const render=async(fetch,request=new Request(origin+path))=>{
 const now=Date.now(),proof=()=>({subject:owner,sessionId:'fictional-local-assurance',issuedAt:now-100,expiresAt:now+10000});
 return customerSettingsPage(request,{...flags,CUSTOMER_POLICY_ADMIN:{fetch}},user,proof);
};
test('actual registration renderer gives helped controls distinct concise caption and help references',async()=>{
 const calls=[];
 const response=await render(async req=>{
  const body=await req.json();calls.push(body);
  assert.equal(body.action,'readCustomerPolicy');assert.equal(body.subject,owner);
  return Response.json({group:body.group,revision:0,publication:null});
 });
 assert.equal(response.status,200);assert.equal(calls.length,3);
 const html=await response.text();
 assert.ok(html.includes('<noscript><p>Saving is unavailable without JavaScript. You can review these values, but changes cannot be saved here until JavaScript is enabled.</p></noscript>'));
 assert.equal((html.match(/<button disabled>Save /g)||[]).length,3);
 for(const [key,caption,help] of labels){
  assert.ok(html.includes('<span id="label-'+key+'">'+caption+'</span>'));
  assert.ok(html.includes('<small id="hint-'+key+'">'+help+'</small>'));
  assert.match(html,new RegExp('aria-labelledby="label-'+key+'" aria-describedby="hint-'+key+'" data-empty="[^"]+" name="'+key+'"'));
 }
 assert.match(html,/<label><span>Currency<\/span><select[^>]+name="currency"/);
 assert.doesNotMatch(html,/id="label-currency"|aria-labelledby="label-currency"/);
 assert.match(html,/<label>tasks enabled<select name="planning.tasks_enabled"/);
 assert.equal((await render(()=>{throw Error('unexpected read')},new Request(origin+path+'?unexpected=1'))).status,403);
});

const executable=process.env.LOCAL_CHROMIUM||process.env.SHUBHAVELE_TEST_CHROMIUM;
test('actual registration form native settings read and Chromium accessible names/descriptions',{skip:!executable},async t=>{
 const fs=await import('node:fs/promises');
 const {Miniflare,convertV4MiniflareOptions}=await import('miniflare');
 const {default:admin}=await import('../workers/operator-access/settings/customer-admin.mjs');
 const {chromium,expect}=await import('@playwright/test');
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'labels',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));
 t.after(()=>mf.dispose());const DB=await mf.getD1Database('DB','labels');
 async function ddl(file){let buf='',trigger=false;for(const line of (await fs.readFile(file,'utf8')).split(/\r?\n/)){
  const v=line.trim();if(!v||v.startsWith('--'))continue;buf+=line+'\n';if(/\bBEGIN\b/i.test(v))trigger=true;
  if(trigger&&/\bEND\s*;$/i.test(v)||!trigger&&v.endsWith(';')){await DB.prepare(buf.trim()).run();buf='';trigger=false;}
 }if(buf.trim())await DB.prepare(buf.trim()).run();}
 for(const name of ['0001_operator_access.sql','0002_native_dashboard.sql','0004_business_settings.sql'])await ddl('workers/operator-access/migrations/'+name);
 await ddl('workers/operator-access/optional-migrations/customer-publication/0001.sql');
 const now=Date.now()-60000;
 await DB.prepare("INSERT INTO operator_subjects(subject,role,active,mfa_enrolled_at,enrolled_by,created_at) VALUES(?,'super_admin',1,?,'fixture',?)").bind(owner,now,now).run();
 await DB.prepare("INSERT INTO operator_settings_scopes(subject,action,granted_by,granted_at) VALUES(?,'settings.read','fixture',?)").bind(owner,now).run();
 const opEnv={...flags,APP_ENV:'production',OPERATOR_BUSINESS_SETTINGS_ENABLED:'true',DB};
 const calls=[],unexpected=[],errors=[],browser=await chromium.launch({executablePath:executable,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});t.after(()=>browser.close());
 const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});t.after(()=>ctx.close());
 const handleRoute=async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.origin!==origin||req.method()!=='GET'){unexpected.push(req.method()+' '+u.href);return route.abort();}
  if(['/admin-policy-save.mjs','/admin-policy-dirty-status.mjs'].includes(u.pathname))return route.fulfill({contentType:'text/javascript',body:await fs.readFile('public'+u.pathname,'utf8')});
  if(u.pathname!==path)return route.abort();
  const response=await render(async privateRequest=>{
   const b=await privateRequest.clone().json();calls.push(b);
   assert.equal(b.action,'readCustomerPolicy');assert.equal(b.subject,owner);
   return admin.fetch(privateRequest,opEnv);
  },new Request(req.url()));
  return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
 };
 await ctx.route('**/*',handleRoute);
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 for(const width of [320,390]){
  await page.setViewportSize({width,height:844});
  const response=await page.goto(origin+path);assert.equal(response.status(),200);
  await expect(page.getByText("Saving is unavailable without JavaScript. You can review these values, but changes cannot be saved here until JavaScript is enabled.",{exact:true})).toBeHidden();
  const registration=page.locator('[data-policy="registrationDraft"]');
  await expect(registration.locator('legend')).toHaveText('Registration drafts');
  for(const [key,caption,help] of labels){
   const field=registration.getByRole('spinbutton',{name:caption,exact:true});
   await expect(field).toHaveCount(1);await expect(field).toHaveAccessibleDescription(help);
   await expect(field).toHaveAttribute('name',key);await expect(field).toHaveValue('');
   await expect(registration.locator('#hint-'+key)).toBeVisible();
  }
  await expect(registration.getByRole('combobox',{name:'Currency',exact:true})).toHaveCount(1);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 assert.equal(calls.length,6);
 const scriptless=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',javaScriptEnabled:false});t.after(()=>scriptless.close());
 await scriptless.route('**/*',handleRoute);
 const noJS=await scriptless.newPage();noJS.on('pageerror',e=>errors.push(e.message));
 const document=await noJS.goto(origin+path);assert.equal(document.status(),200);
 await expect(noJS.getByText("Saving is unavailable without JavaScript. You can review these values, but changes cannot be saved here until JavaScript is enabled.",{exact:true})).toBeVisible();
 const buttons=noJS.locator('form[data-policy] button');await expect(buttons).toHaveCount(3);
 for(let i=0;i<3;i++)await expect(buttons.nth(i)).toBeDisabled();
 await expect(noJS.locator('[data-policy="registrationDraft"] legend')).toHaveText('Registration drafts');
 await expect(noJS.locator('[data-policy="registrationDraft"] [name="currency"]')).toHaveValue('');
 assert.equal(calls.length,9);assert.equal((await DB.prepare('SELECT count(*) n FROM customer_policy_publications').first()).n,0);
 assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 t.diagnostic('Actual existing settings renderer, simulated local assurance, genuine disposable native settings read only, Chromium computed accessible names and descriptions, no writes.');
});

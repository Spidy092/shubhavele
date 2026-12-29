import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {customerSettingsPage} from '../workers/application/admin-customer-settings.mjs';
import admin from '../workers/operator-access/settings/customer-admin.mjs';

const owner='fictional-policy-reference-owner',origin='https://fiction.invalid',path='/admin/customer-settings/';
const flags={CUSTOMER_POLICY_PUBLICATION:'enabled',NATIVE_POLICY_SAVE:'enabled',OPERATOR_TOTP_OWNER_ID:owner,OPERATOR_NATIVE_OWNER_ID:owner};
async function ddl(db,file){let buf='',trigger=false;for(const line of (await readFile(file,'utf8')).split(/\r?\n/)){
 const v=line.trim();if(!v||v.startsWith('--'))continue;buf+=line+'\n';if(/\bBEGIN\b/i.test(v))trigger=true;
 if(trigger&&/\bEND\s*;$/i.test(v)||!trigger&&v.endsWith(';')){await db.prepare(buf.trim()).run();buf='';trigger=false;}
 }if(buf.trim())await db.prepare(buf.trim()).run();}

test('actual private Customer settings shows confirmed preview/publication policy as non-editable reference across viewport and JS modes',{timeout:90000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM);
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'policy-reference',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));
 t.after(()=>mf.dispose());const DB=await mf.getD1Database('DB','policy-reference');
 for(const name of ['0001_operator_access.sql','0002_native_dashboard.sql','0004_business_settings.sql'])await ddl(DB,'workers/operator-access/migrations/'+name);
 await ddl(DB,'workers/operator-access/optional-migrations/customer-publication/0001.sql');
 const seededAt=Date.now()-60000;
 await DB.prepare("INSERT INTO operator_subjects(subject,role,active,mfa_enrolled_at,enrolled_by,created_at) VALUES(?,'super_admin',1,?,'fixture',?)").bind(owner,seededAt,seededAt).run();
 await DB.prepare("INSERT INTO operator_settings_scopes(subject,action,granted_by,granted_at) VALUES(?,'settings.read','fixture',?)").bind(owner,seededAt).run();
 const opEnv={...flags,APP_ENV:'production',OPERATOR_BUSINESS_SETTINGS_ENABLED:'true',DB};
 const reads=[],unexpected=[],errors=[];
 const snapshot=async()=>{
   const {results}=await DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'operator%settings%' ORDER BY name").all();
   const rows={};for(const {name} of results)rows[name]=(await DB.prepare('SELECT * FROM '+name).all()).results;
   rows.publications=(await DB.prepare('SELECT * FROM customer_policy_publications').all()).results;
   return JSON.stringify(rows);
 };
 const before=await snapshot();
 const render=(url,correctOwner=true)=>{
  const now=Date.now(),proof=()=>({subject:owner,sessionId:'fictional-local-assurance',issuedAt:now-100,expiresAt:now+10000});
  return customerSettingsPage(new Request(url),{...flags,CUSTOMER_POLICY_ADMIN:{async fetch(req){
   const input=await req.clone().json();reads.push(input);assert.equal(input.action,'readCustomerPolicy');assert.equal(input.subject,owner);
   return admin.fetch(req,opEnv);
  }}},()=>({id:correctOwner?owner:'fictional-unrelated-user',emailVerified:true}),proof);
 };
 const denied=await render(origin+path,false);assert.equal(denied.status,403);assert.equal(await denied.text(),'Settings unavailable.');assert.deepEqual(reads,[]);
 const br=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});t.after(()=>br.close());
 async function screen(width,javaScriptEnabled){
  const ctx=await br.newContext({viewport:{width,height:844},serviceWorkers:'block',javaScriptEnabled});t.after(()=>ctx.close());
  await ctx.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin!==origin||req.method()!=='GET'){unexpected.push(req.method()+' '+u.href);return route.abort();}
   if(['/admin-policy-save.mjs','/admin-policy-dirty-status.mjs'].includes(u.pathname))return route.fulfill({contentType:'text/javascript',body:await readFile('public'+u.pathname,'utf8')});
   if(u.pathname!==path)return route.abort();
   const response=await render(req.url());return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
  });
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
  const response=await page.goto(origin+path);assert.equal(response.status(),200);
  const region=page.getByRole('region',{name:'Invitation preview and publishing rules',exact:true});
  await expect(region).toBeVisible();
  await expect(region.getByText('Read-only policy reference, not current feature availability.',{exact:true})).toBeVisible();
  await expect(region.getByText('Private preview',{exact:true})).toBeVisible();
  await expect(region.getByText('Editing and owner-only private preview are free and do not use a shared-preview credit.',{exact:true})).toBeVisible();
  await expect(region.getByText('Shared previews',{exact:true})).toBeVisible();
  await expect(region.getByText('Three shared previews per customer. Each frozen link expires one hour after issuance. Studio seat limits are separate.',{exact:true})).toBeVisible();
  await expect(region.getByText('Public invitation',{exact:true})).toBeVisible();
  await expect(region.getByText('A permanent public link requires verified payment and an authorised publication. A TEST capture does not grant public hosting.',{exact:true})).toBeVisible();
  await expect(region.getByText('Saving the settings below does not enable sharing, checkout or public publication.',{exact:true})).toBeVisible();
  await expect(region.locator('button,input,select,textarea,form,a,[role=button],[contenteditable]')).toHaveCount(0);
  await expect(page.locator('form[data-policy]')).toHaveCount(3);
  assert.deepEqual(await page.locator('form[data-policy]').evaluateAll(forms=>forms.map(f=>f.dataset.policy)),['planning','suggestions','registrationDraft']);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(!javaScriptEnabled)for(const b of await page.locator('form[data-policy] button').all())await expect(b).toBeDisabled();
 }
 for(const [width,js] of [[320,true],[390,true],[1440,true],[390,false]])await screen(width,js);
 assert.equal(reads.length,12);
 assert.deepEqual(reads.map(r=>r.group).sort(),['planning','suggestions','registrationDraft'].flatMap(g=>Array(4).fill(g)).sort());
 assert.equal(await snapshot(),before);
 assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
});

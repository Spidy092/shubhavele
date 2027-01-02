import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile,readdir,stat} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {chromium,expect} from '@playwright/test';
const dist=resolve('dist'),origin='http://127.0.0.1:4322';
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.woff':'font/woff','.woff2':'font/woff2','.json':'application/json'};
const prior=new Set(['naadu','woodland-birthday','nam-mane','little-moon']);
const designs=[];
for(const entry of await readdir(resolve(dist,'invitations'),{withFileTypes:true})){
 if(!entry.isDirectory()||prior.has(entry.name))continue;
 const html=await readFile(resolve(dist,'invitations',entry.name,'index.html'),'utf8');
 if(/<form\b[^>]*data-wish-form[^>]*>/i.test(html))designs.push(entry.name);
}
assert.equal(designs.length,18);
let browser;
test.before(async()=>{browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});});
test.after(async()=>browser?.close());
for(const id of designs)test('Nonrepresentative public demo wish stays ephemeral: '+id,{timeout:45000},async t=>{
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});t.after(()=>context.close());
 const page=await context.newPage(),outside=[],nonreads=[],pageErrors=[],apiRequests=[];
 page.on('pageerror',e=>pageErrors.push(e.message));
 await context.route('**/*',async route=>{
  const r=route.request(),u=new URL(r.url()),p=u.pathname;
  if(['image','media'].includes(r.resourceType())||/^\/(art|brand|audio|music)\//.test(p)||/\.(?:mp3|wav|ogg|m4a)$/i.test(p))return route.abort();
  if(u.origin!==origin){outside.push(r.method()+' '+u.origin+p);return route.abort();}
  if(!['GET','HEAD'].includes(r.method())){nonreads.push(r.method()+' '+p);return route.abort();}
  if(p.startsWith('/api/')){apiRequests.push(p);return route.abort();}
  let f=resolve(dist,'.'+p);
  if(!f.startsWith(dist+sep))return route.abort();
  try{if((await stat(f)).isDirectory())f=resolve(f,'index.html');if(!mime[extname(f)])return route.abort();return route.fulfill({contentType:mime[extname(f)],body:await readFile(f)});}
  catch{return route.abort();}
 });
 const url=origin+'/invitations/'+id+'/';
 await page.goto(url,{waitUntil:'domcontentloaded'});
 // Existing intentional skip affordance only, never operate audio.
 const skip=page.locator('[data-cover-skip],[data-skip],[data-kan-skip],[data-bloom-skip]').filter({visible:true});
 if(await skip.count())await skip.first().click();
 const form=page.locator('[data-wish-form]');
 await expect(form).toHaveCount(1);
 const details=form.locator('xpath=ancestor::details[1]');
 if(await details.count()&&!(await details.evaluate(e=>e.open)))await details.locator('summary').click();
 await expect(form).toBeVisible({timeout:7000});
 const message='Fictional local wish '+id;
 const named=form.locator('[name=author]'),messageInput=form.locator('[name=message]'),single=form.locator('[name=wish]');
 if(await named.count()){
  await named.fill('Fictional QA visitor');await messageInput.fill(message);
 }else await single.fill(message);
 const list=page.locator('[data-wishes-list]'),before=await list.locator('li').count();
 const beforeNetwork={outside:outside.length,nonreads:nonreads.length,api:apiRequests.length};
 await form.locator('button[type=submit]').click();
 await expect(page.getByText(message,{exact:id!=='kankotri'})).toBeVisible({timeout:5000});
 if(id==='kankotri'){
  await expect(form.locator('[data-wish-status]')).toContainText(message);
  await expect(page.getByText(/This demo displays your message only on this page/)).toBeVisible();
 }else{
  await expect(form.locator('[data-wish-status]')).toContainText('demo only');
  await expect(list.locator('li')).toHaveCount(before+1);
 }
 assert.deepEqual({outside:outside.length,nonreads:nonreads.length,api:apiRequests.length},beforeNetwork,'demo submit must not initiate network traffic');
 await page.reload({waitUntil:'domcontentloaded'});
 await expect(page.getByText(message,{exact:id!=='kankotri'})).toHaveCount(0);
 if(await list.count())await expect(list.locator('li')).toHaveCount(before);
 assert.equal(outside.length,0,JSON.stringify(outside));assert.equal(nonreads.length,0);assert.equal(apiRequests.length,0);assert.deepEqual(pageErrors,[]);
 t.diagnostic(JSON.stringify({id,baselineSamples:before,transient:true,nonreads,apiRequests}));
});

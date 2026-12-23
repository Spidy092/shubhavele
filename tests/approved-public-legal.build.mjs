import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { live, manifest, rehearsal, simulatedMain } from './fixtures/approved-public-legal.synthetic.mjs';
import { loadApprovedPublicLegal } from '../src/lib/approved-public-legal.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const cleanEnv=Object.fromEntries(Object.entries(process.env).filter(([key])=>!key.startsWith('CF_PAGES')&&!['SHUBHAVELE_PAGES_SITE_TARGET','SHUBHAVELE_PUBLIC_LEGAL_MODE','SHUBHAVELE_PUBLIC_LEGAL_BUNDLE'].includes(key)));
const make=(directory,overrides)=>spawnSync('npm',['run','build','--','--outDir',directory],{cwd:root,encoding:'utf8',env:{...cleanEnv,CI:'1',ASTRO_TELEMETRY_DISABLED:'1',...overrides},maxBuffer:4*1024*1024,timeout:120000});
function files(dir){
 return readdirSync(dir,{recursive:true,withFileTypes:true}).filter(x=>x.isFile()).map(x=>join(x.parentPath,x.name));
}
const types={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.ico':'image/x-icon'};
test('actual Astro build: absent gate locked main; invalid build refuses; rehearsal creates only approved slash-directory pages and working JS-off links',{timeout:240000},async t=>{
 const temp=mkdtempSync(join(tmpdir(),'private-legal-build-fixture-'));t.after(()=>rmSync(temp,{recursive:true,force:true}));
 const normal=join(temp,'normal'),blocked=join(temp,'blocked'),fixture=join(temp,'rehearsal');
 let r=make(normal,simulatedMain);assert.equal(r.status,0,r.stderr||r.stdout);
 for(const route of ['privacy','terms','contact','refunds','services'])assert.equal(existsSync(join(normal,route,'index.html')),false);
 assert.ok(existsSync(join(normal,'privacy','local-consent.mjs')));assert.ok(existsSync(join(normal,'404.html')));
 const normalHome=readFileSync(join(normal,'index.html'),'utf8');
 assert.doesNotMatch(normalHome,/Approved public legal details|Fictional local operator|Synthetic local legal-page rehearsal/);
 for(const f of files(normal)){
  const bytes=readFileSync(f);
  for(const marker of ['Synthetic test review; never an actual business approval','Fictional local operator only','info@shubhavele.life','sales@shubhavele.life','kushal@shubhavele.life'])assert.equal(bytes.includes(marker),false,f);
 }
 r=make(blocked,{...rehearsal,...simulatedMain});
 assert.notEqual(r.status,0);assert.match(r.stderr+r.stdout,/Approved public legal pages are not configured/);
 for(const route of ['privacy','terms','contact'])assert.equal(existsSync(join(blocked,route,'index.html')),false);
 r=make(fixture,rehearsal);assert.equal(r.status,0,r.stderr||r.stdout);
 const expected=loadApprovedPublicLegal(rehearsal);
 for(const route of expected.routes){
  const path=join(fixture,route.slice(1),'index.html');assert.equal(readFileSync(path,'utf8'),expected.pages[route]);
 }
 for(const route of ['refunds','services'])assert.equal(existsSync(join(fixture,route,'index.html')),false);
 assert.ok(existsSync(join(fixture,'privacy','local-consent.mjs')));
 const home=readFileSync(join(fixture,'index.html'),'utf8');assert.ok(home.includes(expected.homepageFragment));assert.ok(home.includes(JSON.stringify(manifest.supportEmail)));assert.doesNotMatch(home,/invitation@bhaivatech\.com|tel:\+918861331340/);assert.doesNotMatch(home,/Synthetic test review; never an actual business approval/);
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--disable-dev-shm-usage']});
 t.after(()=>browser.close());const context=await browser.newContext({javaScriptEnabled:false});t.after(()=>context.close());
 const outside=[];
 await context.route('**/*',async r=>{
  const u=new URL(r.request().url());if(u.origin!==live){outside.push(u.origin);return r.abort();}
  const file=resolve(fixture,'.'+u.pathname+(u.pathname.endsWith('/')?'index.html':''));
  if(!file.startsWith(fixture+sep))return r.fulfill({status:404,body:'Not found'});
  try{return r.fulfill({status:200,contentType:types[extname(file)]||'application/octet-stream',body:readFileSync(file)});}catch{return r.fulfill({status:404,body:'Not found'});}
 });
 const page=await context.newPage();
 for(const width of [320,360,390,768,1440]){
  await page.setViewportSize({width,height:844});await page.goto(live+'/');
  const section=page.getByRole('complementary',{name:'Approved public legal details'});
  assert.equal(await section.getByRole('link',{name:'Privacy',exact:true}).getAttribute('href'),live+'/privacy/');
  await section.getByRole('link',{name:'Privacy',exact:true}).click();assert.equal(page.url(),live+'/privacy/');assert.equal(await page.locator('h1').innerText(),'Privacy');
  assert.ok(await page.locator('main').innerText().then(x=>x.includes(manifest.operator)));
  await page.getByRole('link',{name:'Terms',exact:true}).click();assert.equal(page.url(),live+'/terms/');assert.match(await page.locator('main').innerText(),/Fictional local noncommercial use terms/);
  await page.getByRole('link',{name:'Contact',exact:true}).click();assert.equal(page.url(),live+'/contact/');
  assert.equal(await page.getByRole('link',{name:manifest.supportEmail,exact:true}).getAttribute('href'),'mailto:'+manifest.supportEmail);
  assert.equal(await page.getByRole('link',{name:manifest.grievanceEmail,exact:true}).getAttribute('href'),'mailto:'+manifest.grievanceEmail);
  assert.equal(await page.getByRole('link',{name:manifest.salesEmail,exact:true}).getAttribute('href'),'mailto:'+manifest.salesEmail);
  const size=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,viewport:innerWidth}));
  assert.ok(size.scroll<=size.viewport);
 }
 assert.deepEqual(outside,[]);
});

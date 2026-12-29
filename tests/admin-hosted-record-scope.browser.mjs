import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {chromium} from '@playwright/test';
import {renderNativeAdminDashboard} from '../workers/application/admin-dashboard.mjs';

// Reuse the actual unchanged summary SELECT on a disposable native SQLite
// database, then serve the actual existing dashboard renderer to Chromium.
// No protected route, live site, hostname probe, authority, private data or action.
const admin=readFileSync(new URL('../workers/application/admin.mjs',import.meta.url),'utf8');
const start=admin.indexOf('async function readSummary(db, now = Date.now())'),end=admin.indexOf('\nasync function queryCustomers',start);
assert.ok(start>=0&&end>start);
const readSummary=new Function('return ('+admin.slice(start,end).trim()+');')();
const schema=['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'].map(name=>readFileSync(new URL('../workers/application/migrations/'+name,import.meta.url),'utf8'));
const origin='http://127.0.0.1:48918',path='/fixture',now=Date.now();
const logo=readFileSync(new URL('../public/brand/brand-symbol.webp',import.meta.url));
const note='Unexpired live publication records in the application database; not proof a guest URL is reachable.';
const caveat='Separately hosted invitations, subdomain routing, DNS and TLS are not measured here.';
test('actual dashboard hosted-record scope distinguishes true zero, nonzero and unavailable from external delivery',{timeout:90000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM);
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());for(const ddl of schema)db.exec(ddl);
 const queries=[],adapter={prepare(sql){assert.match(sql.trim(),/^SELECT\b/);queries.push(sql);return {bind(at){return {async first(){return db.prepare(sql).get(at)}}}}}};
 const empty=await readSummary(adapter,now);assert.equal(empty.liveHostedSites,0);
 for(let i=0;i<3;i++){
  db.prepare('INSERT INTO user(id,email,name,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)').run('fixture-user-'+i,'fixture-'+i+'@example.invalid','Fictional',1,now,now);
  db.prepare("INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES(?,?,?,'naadu','{}',?,?)").run('fixture-inv-'+i,'fixture-user-'+i,'fixture-pub-'+i,now,now);
  db.prepare("INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES(?,?,1,'{}',?)").run('fixture-rev-'+i,'fixture-inv-'+i,now);
  db.prepare("INSERT INTO publication_live(invitation_id,public_id,generation,revision_id,kind,expires_at,observed_at) VALUES(?,?,1,?,?,?,?)").run('fixture-inv-'+i,'fixture-pub-'+i,i===2?null:'fixture-rev-'+i,i===2?'tombstone':'live',i===2?null:i===1?now-1:now+10000,now);
 }
 const before=JSON.stringify(db.prepare('SELECT * FROM publication_live ORDER BY invitation_id').all());
 db.exec('PRAGMA query_only=ON');
 const populated=await readSummary(adapter,now);assert.equal(populated.liveHostedSites,1);assert.equal(queries.length,2);
 // Keep an unavailable producer value distinct; do not synthesize external
 // domain status from this application's record count.
 const unknown=await readSummary({prepare(){return {bind(){return {async first(){return {...populated,liveHostedSites:null}}}}}}},now);
 assert.equal(unknown.liveHostedSites,null);
 const br=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});t.after(()=>br.close());
 const ctx=await br.newContext({serviceWorkers:'block',reducedMotion:'reduce'});t.after(()=>ctx.close());let response,html;
 const outside=[],observed=[],errors=[];
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(req.method()!=='GET'||u.origin!==origin){outside.push(req.method()+' '+req.url());return route.abort();}
  if(u.pathname===path)return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:html});
  if(u.pathname==='/brand/brand-symbol.webp')return route.fulfill({status:200,contentType:'image/webp',body:logo});
  outside.push(u.pathname);return route.abort();
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 const fields=['invitations','liveHostedSites','customers','verifiedCustomers','publicationRetries','privateMediaBytes','paidOrders','commerceEvents'];
 for(const [summary,label] of [[empty,'0'],[populated,'1'],[unknown,'Unavailable']]){
  response=renderNativeAdminDashboard(summary,{scopedTools:[{href:'/admin/support/'}]});
  assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/private, no-store/);
  html=await response.text();assert.doesNotMatch(html,/fixture-user-|fixture-inv-|<form|<script/);
  for(const width of [320,390,1440]){
   await page.setViewportSize({width,height:844});
   assert.equal((await page.goto(origin+path)).status(),200);
   const count=page.locator('[data-metric="liveHostedSites"]');
   assert.equal(await count.textContent(),label);
   assert.equal(await count.locator('..').locator('dt').textContent(),'Live hosted records');
   assert.deepEqual(await page.locator('[data-metric]').evaluateAll(nodes=>nodes.map(e=>e.dataset.metric)),fields);
   assert.deepEqual(await page.locator('.metric [data-metric]').evaluateAll(nodes=>nodes.map(e=>[e.dataset.metric,e.textContent])),fields.map(k=>[k,k==='privateMediaBytes'?'0 B':summary[k]===null?'Unavailable':String(summary[k])]));
   assert.deepEqual(await page.locator('.tool-link').evaluateAll(nodes=>nodes.map(e=>e.getAttribute('href'))),['/admin/support/']);
   assert.equal(await page.locator('button,form,input,[role=button]').count(),0);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   observed.push({width,label,note:await count.locator('..').locator('.note').textContent(),coverage:await page.locator('[aria-labelledby="coverage-title"] p').textContent()});
  }
 }
 assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);
 assert.equal(JSON.stringify(db.prepare('SELECT * FROM publication_live ORDER BY invitation_id').all()),before);
 // Distinguishing assertions after baseline count/layout/tool preservation.
 for(const view of observed){
  assert.equal(view.note,view.label==='Unavailable'?'This count was not provided; it is not zero.':note,JSON.stringify(view));
  assert.ok(view.coverage.includes(caveat),JSON.stringify(view));
 }
});

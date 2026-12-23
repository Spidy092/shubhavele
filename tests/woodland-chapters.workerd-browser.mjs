import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { extname } from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readAuthEmail } from '../workers/application/auth-email.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
const origin='https://localhost:8788';
test('real editor → owner settings → chapter links; localhost Workerd D1/R2 and Chromium', {timeout:120000},async t=>{
 const bindings={APP_ENV:'development',APP_ORIGIN:origin,AUTH_LOCAL_DEV:'true',WOODLAND_STORYBOOK_STUDY:'true',AUTH_EMAIL_MODE:'capture',BETTER_AUTH_SECRET:randomBytes(40).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(40).toString('hex')};
 const {outputFiles}=await build({entryPoints:[root+'/workers/application/index.mjs'],bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outbound=[], formOrigins=[];
 const worker=(name,vars)=>({name,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:name+'.mjs',contents:outputFiles[0].text}],bindings:vars,d1Databases:['DB'],r2Buckets:{DRAFTS:'owned',PUBLISHED_HTML:'unused-live',PUBLIC_ASSETS:'unused-assets'},outboundService:'no-egress'});
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[worker('app',bindings),worker('disabled',{...bindings,WOODLAND_STORYBOOK_STUDY:'false'}),{name:'no-egress',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(r,e){return e.BLOCK.fetch(r)}}',serviceBindings:{BLOCK(req){outbound.push(req.url);return new Response(null,{status:502});}}}]}));
 t.after(async()=>{await runtime.dispose();assert.deepEqual(outbound,[]);});
 const w=await runtime.getWorker('app'),disabled=await runtime.getWorker('disabled'),db=await runtime.getD1Database('DB','app');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql']){
  const sql=await readFile(root+'/workers/application/migrations/'+name,'utf8');
  const stmts=sql.replace(/^\s*--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean);
  await db.batch(stmts.map(s=>db.prepare(s)));
 }
 const req=(p,{method='GET',data,cookie,form,source=origin}={})=>w.fetch(origin+p,{method,redirect:'manual',headers:{origin:source,...(cookie?{cookie}:{}),...(form?{'content-type':'application/x-www-form-urlencoded'}:data?{'content-type':'application/json'}:{})},body:form|| (data?JSON.stringify(data):undefined)});
 const json=async(r,status)=>{assert.equal(r.status,status,await r.clone().text());return r.json();};
 async function login(tag){
  const email=tag+'@example.invalid',password='Fictional!'+randomBytes(16).toString('hex');
  await json(await req('/api/auth/sign-up/email',{method:'POST',data:{name:'Fictional host',email,password}}),200);
  const rows=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").all();
  let url;for (const row of rows.results){const m=await readAuthEmail(bindings,row);if(m.email===email)url=m.url;}
  assert.ok(url);const verified=await w.fetch(url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
  const signed=await req('/api/auth/sign-in/email',{method:'POST',data:{email,password}});
  assert.equal(signed.status,200);const cookie=signed.headers.getSetCookie().find(x=>x.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await signed.body?.cancel();return cookie;
 }
 const owner=await login('storybook-host'),other=await login('other-host');
 const create=async(templateId='woodland-birthday')=>json(await req('/api/invitations',{method:'POST',cookie:owner,data:{templateId}}),201);
 const a=await create(),b=await create(),classic=await create('classic-ivory');
 const section=(id,title,enabled=true)=>({id,type:'text',title,text:title+' copy',enabled});
 const sections=[section('welcome','Welcome'),section('private','Not for guests',false),section('directions','Courtyard')];
 const save=(inv,version,sections)=>req('/api/invitations/'+inv.id,{method:'PUT',cookie:owner,data:{version,draft:{...inv.draft,title:'Fictional woodland party',sections}}}).then(r=>json(r,200));
 const saved=await save(a,a.version,sections);await save(b,b.version,sections);
 const path=id=>'/preview/'+id+'/woodland-storybook/chapters/', p=path(a.id), settings=p+'settings/';
 const old=p.replace('/chapters/','/'),before=await (await req(old,{cookie:owner})).text();
 const v1=await (await req('/preview/'+a.id+'/',{cookie:owner})).text();
 assert.equal((await disabled.fetch(origin+p)).status,404);assert.equal((await req(p)).status,401);assert.equal((await req(settings,{cookie:other})).status,404);
 assert.equal((await req(path(classic.id),{cookie:owner})).status,404);
 assert.equal((await req(settings,{method:'POST',cookie:owner,source:'https://other.invalid',form:'etag=new&contents=on&reading=large'})).status,403);
 assert.equal((await req(settings,{method:'POST',cookie:owner,form:'etag=new&contents=on&contents=off&reading=large'})).status,400);
 assert.equal((await req(settings,{method:'POST',cookie:owner,form:'etag=new&contents=missing&reading=large'})).status,400);
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,headless:true});t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();
 context.setDefaultTimeout(7000);const errors=[];context.on('page',pg=>pg.on('pageerror',error=>errors.push(error.message)));
 // Native HTTP redirects must follow a real loopback origin instead of a Playwright
 // fulfill() redirect that Chromium can try outside the request interception route.
 const server=createServer(async(incoming,res)=>{
  try {
   const u=new URL(incoming.url,'http://127.0.0.1');
   if(u.pathname.startsWith('/api/')||u.pathname.startsWith('/preview/')){
    const chunks=[];for await(const c of incoming)chunks.push(c);
    if (incoming.method==='POST' && u.pathname===settings)formOrigins.push(incoming.headers.origin);
    const response=await w.fetch(origin+u.pathname+u.search,{redirect:'manual',method:incoming.method,
      headers:{...(incoming.headers.origin?{origin:incoming.headers.origin===browserOrigin?origin:incoming.headers.origin}:{}),cookie:owner,...(incoming.headers['content-type']?{'content-type':incoming.headers['content-type']}:{})},body:chunks.length?Buffer.concat(chunks):undefined});
    res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
   }else{
    const file=root+'/dist'+(u.pathname==='/app/'?'/app/index.html':u.pathname);
    const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.woff2':'font/woff2','.webp':'image/webp'}[extname(file)];
    if(!mime){res.writeHead(404);res.end();return;}
    const body=await readFile(file);res.writeHead(200,{'content-type':mime});res.end(body);
   }
  }catch{res.writeHead(500);res.end();}
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>{server.closeAllConnections();server.close();});
 const browserOrigin='http://127.0.0.1:'+server.address().port;
 await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===browserOrigin)return route.continue();outbound.push(u.origin);return route.abort();});
 await page.goto(browserOrigin+'/app/?invitation='+a.id);
 const link=page.getByRole('link',{name:'Try private storybook chapter settings'}); await link.waitFor();
 const [panel]=await Promise.all([context.waitForEvent('page'),link.click()]);await panel.getByLabel('Chapter navigation').waitFor();
 assert.equal(await panel.getByLabel('Chapter navigation').inputValue(),'off');
 await panel.getByLabel('Chapter navigation').selectOption('on');await panel.getByLabel('Chapter text size').selectOption('large');
 await panel.getByRole('button',{name:'Save private settings'}).click();
 await panel.getByRole('navigation',{name:'In this storybook'}).waitFor().catch(async e=>{throw Error(e.message+' | '+panel.url()+' | '+(await panel.locator('body').innerText()).slice(0,400));});
 const nav=panel.getByRole('navigation',{name:'In this storybook'});
 assert.deepEqual(await nav.getByRole('link').allTextContents(),['Welcome','Courtyard']);
 await nav.getByRole('link',{name:'Courtyard'}).press('Enter');
 assert.equal(await panel.evaluate(()=>document.activeElement.id),'chapter-directions');
 for (const width of [320,360,390,768,1440]){
  await panel.setViewportSize({width,height:850});
  assert.equal(await panel.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'width '+width);
  assert.equal(await panel.locator('.chapter-text').first().evaluate(el=>getComputedStyle(el).fontSize),'20px');
 }
 assert.equal((await req(settings,{cookie:owner,method:'POST',form:'etag=new&contents=off&reading=theme'})).status,409);
 await panel.getByRole('link',{name:'Edit chapter settings'}).click();assert.equal(await panel.getByLabel('Chapter navigation').inputValue(),'on');
 await panel.getByLabel('Chapter text size').selectOption('theme');await panel.getByRole('button',{name:'Save private settings'}).click();await nav.waitFor();
 assert.equal(await panel.locator('.chapter-text').first().evaluate(el=>getComputedStyle(el).fontSize),'16px');
 // Two tabs started with the same empty preference receipt on the second invitation.
 assert.doesNotMatch(await (await req(path(b.id),{cookie:owner})).text(),/<nav class="contents"/);
 const race=await Promise.all(['on','off'].map(contents=>req(path(b.id)+'settings/',{method:'POST',cookie:owner,form:'etag=new&contents='+contents+'&reading=theme'})));
 assert.deepEqual(race.map(r=>r.status).sort(),[303,409]);for(const r of race)await r.body?.cancel();
 const nojs=await browser.newContext({javaScriptEnabled:false,viewport:{width:320,height:750}});
 const publicRead=await nojs.newPage();await publicRead.goto(browserOrigin+p);
 assert.deepEqual(await publicRead.getByRole('navigation',{name:'In this storybook'}).getByRole('link').allTextContents(),['Welcome','Courtyard']);
 assert.equal(await publicRead.getByText('Not for guests',{exact:true}).count(),0);await nojs.close();
 const body=async(p)=>(await req(p,{cookie:owner})).text();
 assert.equal((await json(await req('/api/invitations/'+b.id,{cookie:owner}),200)).draft.sections[1].enabled,false);
 assert.equal(await body(old),before);assert.equal(await body('/preview/'+a.id+'/'),v1);
 const updated=await save(a,saved.version,[sections[2],{...sections[1],enabled:true}]);
 await panel.reload();assert.deepEqual(await nav.getByRole('link').allTextContents(),['Courtyard','Not for guests']);assert.deepEqual((await json(await req('/api/invitations/'+a.id,{cookie:owner}),200)).draft,updated.draft);
 await save(a,updated.version,[{id:'unsupported',type:'gallery',enabled:true,title:'Synthetic gallery'}]);
 assert.equal((await req(p,{cookie:owner})).status,409);
 assert.equal((await db.prepare('SELECT count(*) AS n FROM revisions').first()).n,0);
 assert.equal((await db.prepare('SELECT count(*) AS n FROM preview_grants').first()).n,0);
 assert.deepEqual(formOrigins,[browserOrigin,browserOrigin]);assert.deepEqual(errors,[]); t.diagnostic('Native local auth capture + D1/R2; private UI checked at 320/360/390/768/1440. No real providers or paid/publication route.');
});
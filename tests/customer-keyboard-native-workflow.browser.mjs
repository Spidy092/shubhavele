import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomBytes} from 'node:crypto';
import {readFile,stat,readdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

// Real compiled ordinary Customer UI and native local Better Auth/D1.
// Only fictional account/text, no media/provider/payment/publication.
const root=fileURLToPath(new URL('../',import.meta.url)),dist=resolve(root,'dist');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.woff2':'font/woff2','.woff':'font/woff','.svg':'image/svg+xml'};
const ext=p=>p.slice(p.lastIndexOf('.'));
test('AT-F05 local keyboard ordinary owner creation, validation, sections, save and private preview',{timeout:150000},async t=>{
 const server=createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex')};
 const compiled=await build({stdin:{contents:"import app from './workers/application/index.mjs';export default app;",resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const egress=[],outside=[],unexpected=[],pageErrors=[],writes=[];let runtime,browser,context;
 t.after(async()=>{
  try{if(context){await Promise.all(context.pages().map(p=>p.close()));await context.unrouteAll({behavior:'wait'});await context.close();}}
  finally{try{await browser?.close();}finally{await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});await runtime?.dispose();assert.deepEqual(egress,[]);}}
 });
 runtime=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
  {name:'owner',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:compiled.outputFiles[0].text}],bindings,d1Databases:['DB'],r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'public',PUBLIC_ASSETS:'assets'},outboundService:'deny'},
  {name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(r,e){return e.RECORD.fetch(r)}}',serviceBindings:{RECORD(r){egress.push(new URL(r.url).hostname);return new Response(null,{status:502})}}}
 ]}));
 const app=await runtime.getWorker('owner'),db=await runtime.getD1Database('DB','owner');
 for(const name of (await readdir(resolve(root,'workers/application/migrations'))).filter(f=>f.endsWith('.sql')).sort()){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;(?=\s*(?:CREATE|INSERT|ALTER|$))/).map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 server.on('request',async(req,res)=>{
  try{
   const u=new URL(req.url,origin);
   if(req.headers.host!==new URL(origin).host||u.origin!==origin)return res.writeHead(404).end();
   if(u.pathname.startsWith('/api/')||u.pathname.startsWith('/preview/')){
    if(!['GET','HEAD'].includes(req.method)){
     writes.push(req.method+' '+u.pathname);
     if(!u.pathname.startsWith('/api/auth/')&&!(req.method==='POST'&&u.pathname==='/api/invitations/create-intent')&&!(req.method==='PUT'&&/^\/api\/invitations\/[a-f0-9-]+$/.test(u.pathname))){
      unexpected.push(req.method+' '+u.pathname);return res.writeHead(404).end();
     }
    }
    const data=[];for await(const chunk of req)data.push(chunk);
    const result=await app.fetch(u.href,{method:req.method,headers:req.headers,redirect:'manual',...(data.length?{body:Buffer.concat(data)}:{})});
    const headers=Object.fromEntries(result.headers),cookies=result.headers.getSetCookie();
    if(cookies.length)headers['set-cookie']=cookies;
    return res.writeHead(result.status,headers).end(Buffer.from(await result.arrayBuffer()));
   }
   if(req.method!=='GET'||u.pathname.startsWith('/i/')||u.pathname.startsWith('/share-preview/')){unexpected.push(req.method+' '+u.pathname);return res.writeHead(404).end();}
   let file=resolve(dist,'.'+decodeURIComponent(u.pathname));if(!file.startsWith(dist+sep))return res.writeHead(404).end();
   if((await stat(file)).isDirectory())file=resolve(file,'index.html');
   return res.writeHead(200,{'content-type':types[ext(file)]||'application/octet-stream'}).end(await readFile(file));
  }catch(e){if(e.code!=='ENOENT')unexpected.push(String(e));return res.writeHead(e.code==='ENOENT'?404:500).end();}
 });
 const email='fictional-keyboard@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 const signed=await app.fetch(origin+'/api/auth/sign-up/email',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({name:'Fictional Keyboard Owner',email,password})});
 assert.equal(signed.status,200,await signed.clone().text());const owner=(await signed.json()).user.id;
 const {results}=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").all();let mail;
 for(const row of results){const m=await readAuthEmail(bindings,row);if(m?.email===email){mail=m;break;}}
 assert.ok(mail);const verified=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
 await context.route('**/*',route=>{
  const u=new URL(route.request().url());if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(['image','media'].includes(route.request().resourceType())||/\.(?:mp3|wav|ogg|m4a)$/i.test(u.pathname))return route.abort();
  return route.continue();
 });
 const page=await context.newPage();page.on('pageerror',e=>pageErrors.push(e.message));
 await page.goto(origin+'/app/');
 const tabTo=async locator=>{
  await expect(locator).toBeVisible({timeout:10000});await expect(locator).toBeEnabled();
  for(let i=0;i<150;i++){
   if(await locator.evaluate(el=>document.activeElement===el))return;
   await page.keyboard.press('Tab');
  }
  const a=await page.evaluate(()=>({tag:document.activeElement?.tagName,id:document.activeElement?.id,label:document.activeElement?.getAttribute('aria-label')}));
  assert.fail('Keyboard focus could not reach '+await locator.evaluate(el=>el.getAttribute('aria-label')||el.id||el.textContent)+'; active '+JSON.stringify(a));
 };
 const activate=async locator=>{await tabTo(locator);await expect(locator).toBeFocused();await page.keyboard.press('Enter');};
 const fill=async(locator,value)=>{await tabTo(locator);await page.keyboard.press('Control+A');await page.keyboard.insertText(value);};
 const choose=async(locator,value)=>{await tabTo(locator);if(await locator.inputValue()!==value){
  await page.keyboard.press('Home');
  const count=await locator.locator('option').count();
  for(let i=0;i<count&&await locator.inputValue()!==value;i++)await page.keyboard.press('ArrowDown');
 }await expect(locator).toHaveValue(value);};
 const visibleFocus=async locator=>{await expect(locator).toBeFocused();assert.equal(await locator.evaluate(el=>{const s=getComputedStyle(el);return el.matches(':focus-visible')&&((s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>0)||s.boxShadow!=='none');}),true,'keyboard focus indicator');};
 await expect(page.getByRole('heading',{name:'Sign in',exact:true})).toBeVisible();
 const skip=page.getByRole('link',{name:'Skip to studio'});await tabTo(skip);await expect(skip).toBeFocused();await page.keyboard.press('Enter');await expect(page.locator('#studio-main')).toBeFocused();
 await fill(page.getByLabel('Email',{exact:true}),email);await fill(page.getByLabel('Password',{exact:true}),password);
 await activate(page.getByRole('button',{name:'Sign in',exact:true}));
 await expect(page.getByRole('heading',{name:'Choose a design'})).toBeVisible({timeout:15000});
 const design=page.locator('#template-select');await expect(design.locator('option[value="naadu"]')).toHaveCount(1);
 await choose(design,'naadu');const create=page.getByRole('button',{name:'Create a draft',exact:true});await tabTo(create);await visibleFocus(create);await page.keyboard.press('Enter');
 await expect(page.getByRole('heading',{name:'Edit invitation',exact:true})).toBeVisible({timeout:15000});
 const read=async()=>{const rows=(await db.prepare('SELECT id,owner_id,draft_version,draft FROM invitations WHERE owner_id=?').bind(owner).all()).results;assert.equal(rows.length,1);return {...rows[0],draft:JSON.parse(rows[0].draft)};};
 const saved=async predicate=>{await expect.poll(async()=>predicate((await read()).draft),{timeout:15000}).toBe(true);await expect(page.locator('#save-state')).toHaveText('Saved',{timeout:10000});};
 const title=page.getByLabel('Invitation title'),names=page.locator('#draft-form [name="celebrants"]');
 await fill(title,'Fictional keyboard invitation');await fill(names,'Fictional couple');
 await activate(page.getByRole('button',{name:'Save changes',exact:true}));
 await saved(d=>d.title==='Fictional keyboard invitation'&&d.celebrants==='Fictional couple');
 const beforeInvalid=await read(),map=page.locator('#draft-form [name="mapUrl"]');
 await fill(map,'not-a-valid-url');await page.keyboard.press('Tab');
 await expect(map).toHaveAttribute('aria-invalid','true');await expect(page.locator('#map-link-error')).toBeVisible();
 await expect(page.locator('#map-link-error')).toHaveAttribute('role','status');assert.ok((await map.getAttribute('aria-describedby')).includes('map-link-error'));
 assert.equal((await read()).draft.mapUrl,beforeInvalid.draft.mapUrl,'invalid input cannot replace last confirmed map');
 await fill(map,'https://example.invalid/directions');await page.keyboard.press('Tab');await saved(d=>d.mapUrl==='https://example.invalid/directions');
 await expect(page.locator('#map-link-error')).toBeHidden();
 const sectionType=page.locator('#add-section select'),add=page.getByRole('button',{name:'Add section',exact:true}),cards=page.locator('#section-list [data-section]');
 const count=await cards.count();assert.equal(count,0);
 await choose(sectionType,'text');await tabTo(add);await visibleFocus(add);await page.keyboard.press('Enter');
 await expect(cards).toHaveCount(1);const first=await cards.nth(0).getAttribute('data-section');assert.ok(first);
 await fill(page.getByLabel('Section 1 title',{exact:true}),'Fictional visible section');await fill(page.getByLabel('Section 1 text',{exact:true}),'Visible keyboard wording');
 await saved(d=>d.sections.length===1&&d.sections[0].id===first&&d.sections[0].text==='Visible keyboard wording');
 await choose(sectionType,'text');await activate(add);await expect(cards).toHaveCount(2);
 const second=await cards.nth(1).getAttribute('data-section');assert.ok(second&&second!==first);
 await fill(page.getByLabel('Section 2 title',{exact:true}),'Fictional hidden section');await fill(page.getByLabel('Section 2 text',{exact:true}),'Private hidden wording');
 await saved(d=>d.sections.length===2&&d.sections[1].text==='Private hidden wording');
 await activate(page.getByRole('button',{name:'Move up section 2',exact:true}));await expect(cards.nth(0)).toHaveAttribute('data-section',second);
 await saved(d=>d.sections.map(s=>s.id).join(',')===second+','+first);
 const hidden=page.getByRole('checkbox',{name:'Show this section — Section 1',exact:true});
 await tabTo(hidden);await page.keyboard.press('Space');await expect(hidden).not.toBeChecked();
 await saved(d=>d.sections[0].id===second&&d.sections[0].enabled===false);
 const del=page.getByRole('button',{name:'Delete section 1',exact:true});
 await tabTo(del);await visibleFocus(del);
 const canceled=page.waitForEvent('dialog');const cancelKey=page.keyboard.press('Enter');const d1=await canceled;assert.match(d1.message(),/Delete this section.*Show this section/);await d1.dismiss();await cancelKey;
 await expect(cards).toHaveCount(2);
 const confirmed=page.waitForEvent('dialog');const deleteKey=page.keyboard.press('Enter');const d2=await confirmed;await d2.accept();await deleteKey;
 await expect(cards).toHaveCount(1);await saved(d=>d.sections.length===1&&d.sections[0].id===first);
 const undo=page.getByRole('button',{name:'Undo section deletion',exact:true});await expect(undo).toBeVisible();await expect(undo).toBeFocused();await visibleFocus(undo);
 await fill(page.getByLabel('Section 1 text',{exact:true}),'Newer visible keyboard wording');await saved(d=>d.sections[0].text==='Newer visible keyboard wording');
 await activate(undo);await expect(cards).toHaveCount(2);await expect(cards.nth(0)).toHaveAttribute('data-section',second);
 await expect(page.getByLabel('Section 1 title',{exact:true})).toBeFocused();
 await saved(d=>d.sections[0].id===second&&d.sections[0].enabled===false&&d.sections[0].text==='Private hidden wording'&&d.sections[1].id===first&&d.sections[1].text==='Newer visible keyboard wording');
 const final=await read();await page.reload();
 // Current #695 added focus restoration after real list refresh. Exercise it in
 // the same native keyboard user journey, not only an intercepted DTO test.
 const refresh=page.getByRole('button',{name:'Refresh saved drafts',exact:true});await tabTo(refresh);await visibleFocus(refresh);
 const listRead=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/invitations'&&r.request().method()==='GET');
 await page.keyboard.press('Enter');assert.equal((await listRead).status(),200);
 await expect(refresh).toBeEnabled();await expect(refresh).toBeFocused();
 await activate(page.getByRole('button',{name:'Fictional keyboard invitation',exact:true}));await expect(page.getByLabel('Invitation title')).toHaveValue('Fictional keyboard invitation');
 await expect(cards.nth(0)).toHaveAttribute('data-section',second);await expect(page.getByRole('checkbox',{name:'Show this section — Section 1',exact:true})).not.toBeChecked();
 await expect(page.getByLabel('Section 2 text',{exact:true})).toHaveValue('Newer visible keyboard wording');
 const preview=page.getByRole('link',{name:'Open private preview',exact:true});await tabTo(preview);await visibleFocus(preview);
 const popupPromise=context.waitForEvent('page');await page.keyboard.press('Enter');const popup=await popupPromise;popup.on('pageerror',e=>pageErrors.push(e.message));
 await expect(popup.getByRole('heading',{name:'Fictional keyboard invitation',exact:true})).toBeVisible({timeout:15000});
 await expect(popup.getByText('Newer visible keyboard wording',{exact:true})).toBeVisible();
 await expect(popup.getByText('Private hidden wording',{exact:true})).toHaveCount(0);assert.ok(new URL(popup.url()).pathname.startsWith('/preview/'));
 await popup.close();assert.deepEqual(await read(),final);
 await activate(page.getByRole('button',{name:'Sign out',exact:true}));await expect(page.getByRole('heading',{name:'Sign in',exact:true})).toBeVisible({timeout:10000});
 for(const table of ['preview_grants','payment_orders','publication_jobs','media'])assert.equal((await db.prepare('SELECT COUNT(*) n FROM '+table).first()).n,0);
 assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(pageErrors,[]);
 assert.equal(writes.filter(x=>x==='POST /api/invitations/create-intent').length,1);
 console.log('Actual native owner keyboard login/create/validation, move/hide/delete-cancel/delete/Undo, persisted newer text + exact IDs, reload and private preview, signout; no protected writes or pointer actions');
});

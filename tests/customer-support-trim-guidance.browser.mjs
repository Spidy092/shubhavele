import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from '@playwright/test';
import {supportFixture} from './fixtures/customer-support-local.mjs';

const dist=resolve(process.env.SUPPORT_STATIC_DIST||'dist');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.webp':'image/webp','.png':'image/png','.ico':'image/x-icon'};

test('ordinary support trim-short fields guide correction before sending',{timeout:120000},async t=>{
 let fixture, browser, context;
 const calls=[],unexpected=[],blocked=[],errors=[];
 const root='/api/support/requests';
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://localhost');
   if(url.pathname.startsWith('/api/')){
    const allowed=req.method==='GET'&&(url.pathname==='/api/auth/get-session'||url.pathname===root||/^\/api\/support\/requests\/SV-SUP-[A-F0-9]{8}$/.test(url.pathname))||req.method==='POST'&&url.pathname===root;
    if(!fixture||!allowed){unexpected.push([req.method,url.pathname]);res.writeHead(503);res.end();return}
    const headers=new Headers();
    for(const [name,value] of Object.entries(req.headers))if(typeof value==='string')headers.set(name,value);
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const body=chunks.length?Buffer.concat(chunks):undefined;
    calls.push([req.method,url.pathname]);
    const response=await fixture.mf.dispatchFetch(fixture.origin+req.url,{method:req.method,headers,redirect:'manual',...(body?{body}:{})});
    const bytes=Buffer.from(await response.arrayBuffer());
    if(res.destroyed)return;
    const output=Object.fromEntries(response.headers);delete output['content-length'];delete output['content-encoding'];
    const cookies=response.headers.getSetCookie();if(cookies.length)output['set-cookie']=cookies;
    res.writeHead(response.status,output);res.end(bytes);return;
   }
   const name=decodeURIComponent(url.pathname);let path=resolve(dist,'.'+name);
   if(path!==dist&&!path.startsWith(dist+sep))throw Error('outside fixture');
   if((await stat(path)).isDirectory())path=resolve(path,'index.html');
   const bytes=await readFile(path);res.writeHead(200,{'Content-Type':mime[extname(path)]||'application/octet-stream'});res.end(bytes);
  }catch(e){if(!res.headersSent)res.writeHead(404);res.end()}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 try{
  fixture=await supportFixture(t,{origin});
  const account=await fixture.account('support-trim-guidance');
  assert.ok(process.env.LOCAL_CHROMIUM,'set LOCAL_CHROMIUM to the authorized local Chromium executable');
  browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
  context=await browser.newContext({viewport:{width:390,height:844}});
  await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===origin)return route.continue();blocked.push(u.origin);return route.abort()});
  const page=await context.newPage();page.setDefaultTimeout(20000);
  page.on('pageerror',e=>errors.push(e.message));
  const at=account.cookie.indexOf('=');
  await context.addCookies([{name:account.cookie.slice(0,at),value:account.cookie.slice(at+1),url:origin,httpOnly:true,sameSite:'Lax'}]);
  await page.goto(origin+'/app/support/',{waitUntil:'load'});
  await page.locator('#support-private').waitFor({state:'visible'});
  const status=page.locator('#support-status'), send=page.locator('#support-send'),retry=page.locator('#support-retry'),subject=page.locator('#support-subject'),message=page.locator('#support-message'),category=page.locator('#support-category'),receipt=page.locator('#support-receipt'),code=page.locator('#support-code');
  const idle=(await status.textContent()).trim();
  assert.equal(idle,'Support is available for your verified account.');
  const title='Fictional continuity request',description='A fictional support submission for local testing.';
  const snapshot=async()=>({cases:(await fixture.db.prepare('SELECT * FROM support_intake_requests ORDER BY id').all()).results,events:(await fixture.db.prepare('SELECT * FROM support_intake_events ORDER BY id').all()).results});
  assert.deepEqual(await snapshot(),{cases:[],events:[]});
  const countPosts=()=>calls.filter(([method])=>method==='POST').length;
  await category.selectOption('platform_technical');
  const shortSubject='  x',shortMessage='         x ';
  const observations=[];
  async function invalid(field,value,sibling,siblingValue){
   await field.fill(value);await sibling.fill(siblingValue);
   const before=countPosts();
   assert.ok(value.length>=(field===subject?3:10));assert.ok(value.trim().length<(field===subject?3:10));
   assert.equal(await field.evaluate(e=>e.validity.valid),true,'raw native length should pass before local preflight');
   await send.click();
   await page.waitForFunction(id=>document.getElementById(id).validity.customError||!document.getElementById('support-error').hidden,await field.getAttribute('id'));
   await page.waitForFunction(()=>!document.getElementById('support-send').disabled);
   const observation={field:await field.getAttribute('id'),customError:await field.evaluate(e=>e.validity.customError),validationMessage:await field.evaluate(e=>e.validationMessage),active:await page.evaluate(()=>document.activeElement?.id),posts:countPosts()-before,generic:await page.locator('#support-error').isVisible()};
   observations.push(observation);
   assert.equal(await field.inputValue(),value);assert.equal(await sibling.inputValue(),siblingValue);
   assert.equal(await category.inputValue(),'platform_technical');
   assert.equal(await receipt.isVisible(),false);assert.equal(await retry.isVisible(),false);
   assert.deepEqual(await snapshot(),{cases:[],events:[]});
  }
  await invalid(subject,shortSubject,message,description);
  await invalid(message,shortMessage,subject,title);
  // Ordinary correction is the positive control; invalid input is never stored.
  await message.fill(description);await expectClear(subject);await expectClear(message);
  const beforeCorrected=countPosts();await send.click();await receipt.waitFor({state:'visible'});
  const committed=await snapshot();assert.equal(committed.cases.length,1);assert.equal(committed.events.length,1);
  const row=committed.cases[0];assert.equal(row.subject,title);assert.equal(row.message,description);assert.equal(row.category,'platform_technical');
  assert.equal(countPosts()-beforeCorrected,1);
  const number=(await page.locator('#support-receipt-code').textContent()).trim();assert.equal(number,row.acknowledgement_code);
  await page.reload({waitUntil:'load'});await page.locator('#support-private').waitFor({state:'visible'});
  await code.fill(number);await page.locator('#support-find').click();await receipt.waitFor({state:'visible'});
  assert.equal((await page.locator('#support-receipt-code').textContent()).trim(),number);
  assert.deepEqual(await snapshot(),committed);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  t.diagnostic(JSON.stringify({observations,correctedPosts:countPosts()-beforeCorrected,cases:committed.cases.length,events:committed.events.length}));
  // Frozen causal assertions: field-specific native feedback and no failed POST.
  for(const observation of observations){
   assert.equal(observation.customError,true,'trim-short field requires specific local validity guidance');
   assert.equal(observation.active,observation.field);
   assert.equal(observation.posts,0);
   assert.equal(observation.generic,false);
   assert.match(observation.validationMessage,observation.field==='support-subject'?/subject.*3/i:/message.*10/i);
  }
  async function expectClear(field){assert.equal(await field.evaluate(e=>e.validity.customError),false)}
 }finally{
  await context?.close();await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));
 }
});

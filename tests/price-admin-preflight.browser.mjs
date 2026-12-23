import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {chromium} from 'playwright';
import {createPriceAdminPreflight} from '../tools/rehearsal/price-admin-preflight.mjs';
const product='fixture-web-invitation',clock=10000;
test('private actual price-admin UI: edit, review exact price, activate, retire, roll back to a new draft at five widths',{timeout:90000},async t=>{
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined});t.after(()=>browser.close());
 const [pageHtml,js]=await Promise.all(['index.html','price-admin-ui.mjs'].map(p=>readFile(new URL('./fixtures/price-admin/'+p,import.meta.url))));
 for(const width of [320,360,390,768,1440]){
  const db=new DatabaseSync(':memory:');
  const book=createPriceAdminPreflight(db,{
   now:()=>clock,verifySession:actor=>['fixture-admin-a','fixture-admin-b'].includes(actor)?{kind:'platform-operator',id:actor,mfaVerified:true,mfaUntil:clock+1000}:null,
   readPolicy:()=>({product,policyId:'fixture-ui-policy',currency:'INR',minimumPaisa:100,maximumPaisa:100000,quoteLifetimeMs:200,requireDistinctReviewer:true,enabled:true,validFrom:1,validUntil:clock+1000}),
   authorize:x=>{
    if(x.product!==product||x.invitation!==null||!(['read','create','edit','activate','restore','retire'].includes(x.action)&&x.actor==='fixture-admin-a'||['read','review'].includes(x.action)&&x.actor==='fixture-admin-b'))return null;
    return {grantId:'fixture-grant-'+x.actor.slice(-1)+'-'+x.action,actor:x.actor,product:x.product,action:x.action,reason:x.reason,invitation:x.invitation,validFrom:1,validUntil:clock+1000};
   }
  });
  const allowedActions=new Set(['list','draft','edit','review','activate','retire','restoreDraft']);
  let local;
  const server=createServer(async(req,res)=>{
   if(req.url==='/'&&req.method==='GET'){res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'});return res.end(pageHtml);}
   if(req.url==='/price-admin-ui.mjs'&&req.method==='GET'){res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'});return res.end(js);}
   if(req.url==='/fixture-action'&&req.method==='POST'&&req.headers.origin===local){
    let raw='';for await(const chunk of req){raw+=chunk.toString();if(raw.length>8192){res.writeHead(413);return res.end();}}
    res.setHeader('Content-Type','application/json');
    try{const body=JSON.parse(raw);if(!allowedActions.has(body.action))throw Error('unsupported');
     res.end(JSON.stringify(book[body.action](body.actor,body.req)));
    }catch(e){res.statusCode=409;res.end(JSON.stringify({error:e.code??'unavailable'}));}return;
   }res.writeHead(404);res.end();
  });server.listen(0,'127.0.0.1');await once(server,'listening');local='http://127.0.0.1:'+server.address().port;
  const c=await browser.newContext({viewport:{width,height:820}}),p=await c.newPage(),outside=[],errors=[];
  await c.route('**/*',r=>{if(new URL(r.request().url()).origin!==local){outside.push(r.request().url());return r.abort();}return r.continue();});
  p.on('pageerror',e=>errors.push(e.message));
  const button=name=>p.getByRole('button',{name,exact:true});
  const wait=()=>p.waitForFunction(()=>document.querySelector('#actor').disabled===false&&document.querySelector('#status').textContent.includes('confirmed'));
  const selectActor=async value=>{await p.locator('#actor').selectOption(value);await p.waitForFunction(()=>!document.querySelector('#actor').disabled);};
  try{
   await p.goto(local);await p.waitForFunction(()=>!document.querySelector('#create').disabled);
   assert.equal(await p.locator('#active').innerText(),'No active price');assert.equal(await p.locator('#new-amount').inputValue(),'');
   await p.locator('#new-amount').fill('12.34');await button('Create draft').focus();await p.keyboard.press('Enter');await wait();
   assert.match(await p.locator('#details').innerText(),/12\.34 · draft/);assert.equal(await p.locator('#active').innerText(),'No active price');
   await p.locator('#edit-amount').fill('27.68');await button('Save draft revision').click();await wait();
   assert.match(await p.locator('#diff').innerText(),/No active price → .*27\.68.*Not reviewed/);
   await button('Review exact price').click();await p.waitForFunction(()=>document.querySelector('#status').getAttribute('role')==='alert');
   assert.match(await p.locator('#status').innerText(),/no current pricing permission/i);
   assert.equal(await button('Activate reviewed price').isEnabled(),false);
   await selectActor('fixture-admin-b');await button('Review exact price').click();await wait();
   assert.match(await p.locator('#details').innerText(),/27\.68 · reviewed/);
   // A reviewer is not a publisher, even if it tries the UI action.
   await button('Activate reviewed price').click();await p.waitForFunction(()=>document.querySelector('#status').getAttribute('role')==='alert');
   assert.equal(await p.locator('#active').innerText(),'No active price');
   await selectActor('fixture-admin-a');await button('Activate reviewed price').click();await wait();
   assert.match(await p.locator('#active').innerText(),/27\.68/);
   await button('Retire active price').click();await wait();
   assert.equal(await p.locator('#active').innerText(),'No active price');
   await button('Copy retired price to new draft').click();await wait();
   assert.match(await p.locator('#details').innerText(),/27\.68 · draft/);assert.equal(await button('Activate reviewed price').isEnabled(),false);
   const version=await p.locator('#version').inputValue();await selectActor('fixture-admin-b');await p.locator('#version').selectOption(version);
   await button('Review exact price').click();await wait();await selectActor('fixture-admin-a');await p.locator('#version').selectOption(version);
   await button('Activate reviewed price').click();await wait();assert.match(await p.locator('#active').innerText(),/27\.68/);
   assert.match(await p.locator('#generation').innerText(),/3$/);
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   await selectActor('fixture-unapproved');assert.equal(await p.locator('#active').innerText(),'Price information unavailable');assert.equal(await button('Create draft').isEnabled(),false);
   assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
  }finally{await c.close();server.closeAllConnections();server.close();db.close();}
 }
});

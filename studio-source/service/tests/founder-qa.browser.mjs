// Local-only real Chromium + bundled Studio Worker/D1. STUDIO_CHROMIUM_PATH is optional.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {A,O,P,setup} from './founder-qa-fixture.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
test('founder album QA at 320/360/390/768/1440; keyboard save and revoke with no third-party requests',async t=>{
 const x=await setup(t);await x.grant(A,10);const browser=await chromium.launch({executablePath:process.env.STUDIO_CHROMIUM_PATH||undefined});t.after(()=>browser.close());
 const page=await browser.newPage(),external=new Set(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const server=createServer(async (req,res)=>{try{
   if(!req.url.startsWith(P)){res.writeHead(404);res.end();return;}
   const h={...req.headers};if(h.origin===local)h.origin=O;
   const chunks=[];for await(const c of req)chunks.push(c);
   const r=await x.req('fixture=owner',O+req.url,{method:req.method,headers:h,...(req.method==='POST'?{body:Buffer.concat(chunks)}:{})});
   res.writeHead(r.status,Object.fromEntries(r.headers));res.end(await r.text());
 }catch{res.writeHead(500);res.end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const local='http://127.0.0.1:'+server.address().port;
 t.after(()=>{server.closeAllConnections();server.close();});
 await page.route('**/*',route=>{if(new URL(route.request().url()).origin===local)return route.continue();external.add(route.request().url());return route.abort();});
 for(const [i,w] of [320,360,390,768,1440].entries()){
  await page.setViewportSize({width:w,height:740});await page.goto(local+P);assert.equal(await page.getByRole('heading',{name:'Try an album layout'}).count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const value=['trio','diptych','stack','hero','contact'][i];await page.getByLabel('Page layout').selectOption(value);const save=page.getByRole('button',{name:'Save layout'});
  await save.focus();await Promise.all([page.waitForResponse(r=>r.url()===local+P&&r.request().method()==='GET',{timeout:4000}),save.press('Enter')]);
  assert.equal(await page.getByLabel('Page layout').inputValue(),value);assert.match(await page.locator('main').innerText(),new RegExp('Saved edits: '+(i+1)+' of 10'));
 }
 async function make(label,value,button,msg){await page.getByLabel(label).fill(value);await page.getByRole('button',{name:button}).click();await page.getByText(msg,{exact:true}).waitFor({timeout:4000});}
 await make('Fictional client name','Sample couple','Create client','Saved client.');
 await make('Fictional project name','Sample wedding','Create project','Saved project.');
 await make('Fictional gallery name','Ceremony','Create gallery','Saved gallery.');
 await page.getByRole('button',{name:'Save sample photo selection'}).click();
 await page.getByRole('button',{name:'Approve current sample selection'}).waitFor({timeout:4000});
 await page.getByRole('button',{name:'Approve current sample selection'}).click();
 await page.waitForFunction(()=>document.querySelector('#workspace-status').textContent==='Saved.',{timeout:4000});
 await x.revoke(A);assert.equal((await page.reload()).status(),404);assert.deepEqual([...external],[]);assert.deepEqual(errors,[]);
});

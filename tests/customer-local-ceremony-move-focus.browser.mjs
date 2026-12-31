import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';

// Existing local-only Customer Customize route. Fictional data in isolated browser
// storage; no account, claim, preview, media, provider, public guest or publication.
const origin='http://127.0.0.1:4322',dist=resolve(process.env.CUSTOMER_GUEST_CEREMONY_MOVE_DIST||'dist');
test('local Naadu ceremony keyboard moves retain action focus, never submit preview, and preserve the draft', {timeout:60000}, async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
 t.after(async()=>{try{await ctx.close();}finally{await browser.close();}});
 const page=await ctx.newPage(),outside=[],writes=[],unexpected=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(!['GET','HEAD'].includes(req.method())){writes.push(req.method()+' '+p);return route.abort();}
  if(p.startsWith('/preview/')||p.startsWith('/i/')||(/^\/api\//.test(p)&&/\/(?:uploads|media|assets|scene-assets|qr|calendar)(?:\/|$)/.test(p))){unexpected.push(req.method()+' '+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p))return route.abort();
  if(p==='/api/auth/capabilities')return json({password:true,google:false});
  if(p==='/api/auth/get-session')return json(null);
  if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return json({},404);
  if(p==='/api/templates')return json({invitationCreateIntentVersion:1,templates:[{id:'naadu',name:'Naadu',category:'wedding'}],checkoutEnabled:false,sharedPreviewsEnabled:false});
  if(p.startsWith('/api/')){unexpected.push('GET '+p);return json({},404);}
  if(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?|svg)$/.test(p)){unexpected.push('static '+p);return route.abort();}
  try{let file=resolve(dist,'.'+decodeURIComponent(p));assert.ok(file.startsWith(dist+sep));if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}catch{return route.fulfill({status:404,body:''});}
 });
 await page.goto(origin+'/app/?template=naadu');
 const root=page.locator('#guest-workspace'),status=root.locator('#guest-ceremony-move-status');
 await expect(root).toBeVisible();await expect(page.locator('#auth')).toBeHidden();
 await expect(root.locator('#guest-claim')).toBeHidden();
 const add=root.locator('#guest-add-ceremony'),order=['Alpha','Bravo','Charlie','Delta'];
 for(let i=0;i<order.length;i++){
  await add.click();await root.getByLabel('Ceremony '+(i+1)+' name',{exact:true}).fill(order[i]);
  await root.getByLabel('Ceremony '+(i+1)+' venue',{exact:true}).fill('Fictional '+order[i]);
  await root.getByLabel('Ceremony '+(i+1)+' date',{exact:true}).fill('2028-02-14');
  await root.getByLabel('Ceremony '+(i+1)+' time zone',{exact:true}).fill('Asia/Kolkata');
  await root.getByLabel('Ceremony '+(i+1)+' time',{exact:true}).fill('18:15');
 }
 await root.getByRole('checkbox',{name:'Show ceremony 2',exact:true}).uncheck();
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('shubhavele:guest:naadu:v1')||'null'));
 await expect.poll(async()=>{const r=await read();return r?.draft?.ceremonies?.map(s=>[s.title,s.venue,s.enabled]);}).toEqual(order.map(x=>[x,'Fictional '+x,x!=='Bravo']));
 const initial=await read();assert.equal(initial.pending,null);assert.equal(new Set(initial.draft.ceremonies.map(s=>s.id)).size,4);
 const button=name=>root.getByRole('button',{name,exact:true});
 let revision=initial.version;
 async function moved(from,action,focus,expected,position){
  const control=button(action+' ceremony '+from);
  await expect(control).toBeEnabled();await expect(control).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(root.locator('#guest-preview-controls')).toBeHidden();
  await expect(button(focus+' ceremony '+position)).toBeFocused();
  await expect(status).toHaveText('Ceremony moved to position '+position+' of 4.');
  const exact=expected.map(title=>initial.draft.ceremonies.find(s=>s.title===title));
  await expect.poll(async()=>{const r=await read();return {id:r.id,version:r.version,pending:r.pending,draft:r.draft};})
   .toEqual({id:initial.id,version:++revision,pending:null,draft:{...initial.draft,ceremonies:exact}});
  t.diagnostic(JSON.stringify({from,action,focus,position,revision,expected}));
 }
 await button('Move down ceremony 2').focus();
 await moved(2,'Move down','Move down',['Alpha','Charlie','Bravo','Delta'],3);
 await moved(3,'Move down','Move up',['Alpha','Charlie','Delta','Bravo'],4);
 await expect(button('Move down ceremony 4')).toBeDisabled();
 await moved(4,'Move up','Move up',['Alpha','Charlie','Bravo','Delta'],3);
 await moved(3,'Move up','Move up',order,2);
 await moved(2,'Move up','Move down',['Bravo','Alpha','Charlie','Delta'],1);
 await expect(button('Move up ceremony 1')).toBeDisabled();
 await expect(root.getByRole('checkbox',{name:'Show ceremony 1',exact:true})).not.toBeChecked();
 await expect(root.locator('#guest-save-status')).toHaveText('Saved on this device');
 const final=await read();await page.reload();await expect(root).toBeVisible();
 await expect(root.getByLabel('Ceremony 1 name',{exact:true})).toHaveValue('Bravo');
 await expect(root.getByRole('checkbox',{name:'Show ceremony 1',exact:true})).not.toBeChecked();
 assert.deepEqual(await read(),final);
 assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
});

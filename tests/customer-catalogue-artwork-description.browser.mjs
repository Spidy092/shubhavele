import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';

// Existing ordinary Customer catalogue. Fictional verified owner adapter and
// synthetic image response only; no actual account, asset retrieval or creation.
const origin='http://127.0.0.1:4322',dist=resolve(process.env.CUSTOMER_CATALOGUE_ARTWORK_DIST||'dist');
const owner={id:'fictional-artwork-description',email:'fixture@example.invalid',emailVerified:true};
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=','base64');
test('ordinary catalogue retains exact tile names and exposes artwork failure descriptions only when unavailable',{timeout:60000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
 t.after(async()=>{try{await ctx.close();}finally{await browser.close();}});
 const page=await ctx.newPage(),outside=[],writes=[],unexpected=[],errors=[],art=[];page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(!['GET','HEAD'].includes(req.method())){writes.push(req.method()+' '+p);return route.abort();}
  if(p.startsWith('/preview/')||p.startsWith('/i/')||(/^\/api\//.test(p)&&/\/(?:uploads|media|assets|scene-assets|qr|calendar)(?:\/|$)/.test(p))){unexpected.push(req.method()+' '+p);return route.abort();}
  // Only synthetic bytes for the already-known Naadu tile image; no project artwork read.
  if(p==='/art/naadu.webp'){art.push('synthetic success');return route.fulfill({status:200,contentType:'image/png',body:png});}
  if(p==='/art/wedding.webp'){art.push('intentional failure');return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p))return route.abort();
  if(p==='/api/auth/capabilities')return json({password:true,google:false});
  if(p==='/api/auth/get-session')return json({user:owner});
  if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return json({},404);
  if(p==='/api/templates')return json({invitationCreateIntentVersion:1,templates:[
   {id:'naadu',name:'Naadu',category:'wedding'},
   {id:'mysuru-royal',name:'Mysuru Royal',category:'wedding'},
   {id:'fictional-design-no-art',name:'Fictional design without artwork',category:'other'}
  ],checkoutEnabled:false,sharedPreviewsEnabled:false});
  if(p==='/api/invitations')return json({ownerId:owner.id,invitations:[],pageCursor:null,nextCursor:null});
  if(p.startsWith('/api/')){unexpected.push('GET '+p);return json({},404);}
  if(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?|svg)$/.test(p)){unexpected.push('static '+p);return route.abort();}
  try{let file=resolve(dist,'.'+decodeURIComponent(p));assert.ok(file.startsWith(dist+sep));if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}catch{return route.fulfill({status:404,body:''});}
 });
 await page.goto(origin+'/app/');
 const shelf=page.locator('#customer-designs'),tile=id=>shelf.locator('.customer-options button[value="'+id+'"]');
 const good=tile('naadu'),failed=tile('mysuru-royal'),missing=tile('fictional-design-no-art');
 await expect(good).toBeVisible();await good.scrollIntoViewIfNeeded();
 await expect.poll(()=>good.locator('img').evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
 await expect(good.locator('.design-art-fallback')).toBeHidden();
 await expect(good).toHaveAccessibleName('Naadu');await expect(good).toHaveAccessibleDescription('');
 assert.equal(await good.getAttribute('aria-describedby'),null);
 await failed.scrollIntoViewIfNeeded();
 for(const [button,name] of [[failed,'Mysuru Royal'],[missing,'Fictional design without artwork']]){
  await expect(button.locator('.design-art-fallback')).toBeVisible();await expect(button.locator('img')).toHaveCount(0);
  await expect(button).toHaveAccessibleName(name);await expect(button).toHaveAccessibleDescription('Artwork unavailable');
  const label=button.locator('.design-tile-label'),fallback=button.locator('.design-art-fallback');
  assert.equal(await button.getAttribute('aria-labelledby'),await label.getAttribute('id'));
  assert.equal(await button.getAttribute('aria-describedby'),await fallback.getAttribute('id'));
 }
 const ids=await shelf.locator('.design-tile-label[id], .design-art-fallback[id]').evaluateAll(nodes=>nodes.map(n=>n.id));
 assert.equal(ids.length,6);assert.equal(new Set(ids).size,6);
 assert.ok(art.includes('synthetic success')&&art.includes('intentional failure'));
 await failed.focus();await failed.press('Enter');await expect(page.locator('#template-select')).toHaveValue('mysuru-royal');
 await expect(failed).toHaveAttribute('aria-pressed','true');await expect(failed).toBeFocused();
 await missing.focus();await missing.press('Enter');await expect(page.locator('#template-select')).toHaveValue('fictional-design-no-art');
 await expect(missing).toHaveAttribute('aria-pressed','true');await expect(failed).toHaveAttribute('aria-pressed','false');
 await expect(missing).toHaveAccessibleDescription('Artwork unavailable');
 await expect(page.locator('#create-submit')).toBeEnabled(); // choosing a tile is not creating anything
 t.diagnostic(JSON.stringify({names:['Naadu','Mysuru Royal','Fictional design without artwork'],art,ids}));
 assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
});

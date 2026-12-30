import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium,expect} from '@playwright/test';
assert.ok(process.env.CUSTOMER_PUBLIC_TRIAL_DIST);
const dist=resolve(process.env.CUSTOMER_PUBLIC_TRIAL_DIST),origin='https://comparison.fixture.invalid';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff':'font/woff','.woff2':'font/woff2','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.ico':'image/x-icon','.avif':'image/avif','.gif':'image/gif','.webmanifest':'application/manifest+json'};
const html=await readFile(resolve(dist,'index.html'));
const scenarios=[{width:320},{width:390},{width:1280},{width:390,noJS:true}];
for(const {width,noJS=false} of scenarios)test('original comparison '+width+'px '+(noJS?'no script':'scripted'),{timeout:120000},async t=>{
 const browser=await chromium.launch({headless:true,args:['--mute-audio','--blink-settings=defaultFontSize='+(width<500?32:16)]});let ctx;
 t.after(async()=>{try{if(ctx)await ctx.close();}finally{await browser.close();}});
 ctx=await browser.newContext({viewport:{width,height:844},javaScriptEnabled:!noJS,serviceWorkers:'block',reducedMotion:'no-preference'});
 const page=await ctx.newPage(),outside=[],unknown=[],mutations=[],errors=[],blocked=[];
 page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',async route=>{const req=route.request(),u=new URL(req.url()),p=u.pathname;
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(!['GET','HEAD'].includes(req.method())){mutations.push(req.method()+' '+p);return route.abort();}
  if(!noJS&&/^\/art\/ivory-editorial(?:-small)?\.webp$/.test(p)){blocked.push(p);return route.abort();}
  if(req.resourceType()==='media'||/^\/(audio|music|media)\//.test(p))return route.abort();
  if(u.search||!(p==='/'||p==='/site.webmanifest'||/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?|svg|webp|png|jpe?g)$/.test(p)||/^\/(?:art|brand)\/[A-Za-z0-9._-]+\.(?:webp|png|jpe?g|svg|ico|avif|gif)$/.test(p))){unknown.push(p);return route.abort();}
  const f=resolve(dist,p==='/'?'index.html':'.'+p);assert.ok(f.startsWith(dist+sep));
  try{return route.fulfill({body:await readFile(f),contentType:mime[extname(f)]});}catch{unknown.push(p);return route.abort();}
 });
 await page.goto(origin+'/',{waitUntil:'load'});await page.evaluate(()=>document.fonts.ready.then(()=>true));
 assert.equal(await page.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).fontSize)),width<500?32:16);
 const root=page.locator('[data-public-template-comparison]'),form=root.locator('[data-pc-form]'),ls=root.locator('[data-pc-left]'),rs=root.locator('[data-pc-right]'),status=root.locator('[data-pc-status]');
 await expect(root).toBeVisible();
 const card=side=>root.locator('[data-pc-card="'+side+'"]');
 const option=id=>ls.locator('option[value="'+id+'"]');
 const compare=root.getByRole('button',{name:'Compare designs'}),reset=root.getByRole('button',{name:'Reset comparison'});
 const checkCard=async(side,id,decoded=true)=>{let d=await option(id).evaluate(e=>({...e.dataset})),c=card(side),img=c.locator('[data-pc-thumbnail]');
  await c.scrollIntoViewIfNeeded();await expect(c.locator('[data-pc-name]')).toHaveText(d.pcName);await expect(c.locator('[data-pc-title]')).toHaveText(d.pcTitle);await expect(c.locator('[data-pc-date]')).toHaveText(d.pcDateLabel);await expect(c.locator('[data-pc-date]')).toHaveAttribute('datetime',d.pcDate);await expect(c.locator('[data-pc-venue]')).toHaveText(d.pcVenue);await expect(c.locator('[data-pc-link]')).toHaveAttribute('href','/invitations/'+id+'/');
  await expect(img).toHaveAttribute('src',d.pcArtSrc);await expect(img).toHaveAttribute('alt',d.pcArtAlt);await expect(img).toHaveAttribute('srcset',d.pcArtSrc.replace('.webp','-small.webp')+' 380w, '+d.pcArtSrc+' 506w');
  if(decoded){await img.scrollIntoViewIfNeeded();await expect(img).toBeVisible();await expect.poll(()=>img.evaluate(e=>e.complete&&e.naturalWidth>0)).toBe(true);await expect(c.locator('[data-pc-thumbnail-fallback]')).toBeHidden();}
  return d;
 };
 assert.equal(await ls.locator('option').count(),29);assert.equal(await rs.locator('option').count(),29);
 const first=await checkCard('left','naadu'),second=await checkCard('right','panna');
 assert.equal(first.pcTitle,'Anand Menon & Divya Pillai');assert.equal(second.pcTitle,'Rudra Pratap Singh & Vaidehi Chauhan');
 if(noJS){await expect(form).toBeHidden();await expect(root.locator('.pc-static-note')).toBeVisible();}
 else{
  await expect(form).toBeVisible();await expect(ls).toHaveValue('naadu');await expect(rs).toHaveValue('panna');
  await ls.selectOption('deepotsav');await rs.selectOption('midnight-groove');await compare.focus();await compare.press('Enter');
  await checkCard('left','deepotsav');await checkCard('right','midnight-groove');
  await expect(card('left').locator('[data-pc-fields]')).toContainText('three existing ceremony slots');await expect(card('right').locator('[data-pc-fields]')).toContainText('artist (conditional)');
  await rs.selectOption('deepotsav');await compare.click();await expect(rs).toBeFocused();await expect(rs).toHaveAttribute('aria-invalid','true');await expect(status).toContainText('two different designs');
  await checkCard('left','deepotsav');await checkCard('right','midnight-groove');
  await reset.click();await checkCard('left','naadu');await checkCard('right','panna');await expect(rs).not.toHaveAttribute('aria-invalid','true');
  await rs.selectOption('ivory-editorial');await compare.click();await checkCard('right','ivory-editorial',false);
  let failed=card('right').locator('[data-pc-thumbnail]'),fallback=card('right').locator('[data-pc-thumbnail-fallback]');await expect(fallback).toBeVisible();await expect(failed).toBeHidden();assert.ok(blocked.length>0);
  await compare.click();await expect(fallback).toBeVisible();await expect(failed).toBeHidden();await checkCard('left','naadu');
  await ls.selectOption('deepotsav');await compare.click();await checkCard('left','deepotsav');await expect(fallback).toBeVisible();await expect(failed).toBeHidden();
  await reset.click();await checkCard('left','naadu');await checkCard('right','panna');await expect(fallback).toBeHidden();
 }
 const boxes=await root.locator('.pc-card,.pc-card h4,.pc-demo-link').evaluateAll(es=>es.map(e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width};}));
 assert.ok(boxes.every(b=>b.width>0&&b.left>=-1&&b.right<=width+1),JSON.stringify(boxes));
 assert.equal(await page.locator('.invite-grid article[data-category]').count(),29);
 t.diagnostic(JSON.stringify({width,noJS,htmlSha256:createHash('sha256').update(html).digest('hex'),blocked,outside,unknown,mutations,errors,boxes}));
 assert.deepEqual(outside,[]);assert.deepEqual(unknown,[]);assert.deepEqual(mutations,[]);assert.deepEqual(errors,[]);
});

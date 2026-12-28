import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';

// Actual compiled ordinary Customer editor; fictional intercepted owned detail
// responses only. No real account, provider, AI action, media or database.
const origin='http://127.0.0.1:4322',template='classic-ivory';
const owner={id:'fictional-suggestion-status',email:'suggestion-status@example.invalid',emailVerified:true};
const ids=['a','b','c','d','e'].map(x=>x+'1111111-1111-4111-8111-111111111111');
const [a,b,c,d,e]=ids;
const entry=reason=>({available:false,reason});
const marker=(version=3)=>({draftVersion:version,purposes:{wording:entry('disabled'),translation:entry('settings-unavailable'),design:entry('policy-unavailable')}});
const invite=(id,i)=>({id,templateId:template,version:3,draft:{templateId:template,title:'Fictional invitation '+(i+1),description:'Fictional manual message '+(i+1),sections:[]}});
const items=ids.map(invite);
const details=new Map(items.map(item=>[item.id,item]));
details.set(a,{...details.get(a),suggestionStatus:marker()});
details.set(c,{...details.get(c),suggestionStatus:{...marker(),purposes:{...marker().purposes,wording:{available:true,reason:'disabled'}}}});
details.set(d,{...details.get(d),suggestionStatus:marker(2)});
details.set(e,{...details.get(e),suggestionStatus:{draftVersion:3,purposes:{wording:entry('policy-unavailable'),translation:entry('disabled'),design:entry('disabled')}}});
const dist=resolve(process.env.CUSTOMER_NATIVE_DIST||'dist');
const labels=['Wording: Turned off','Translation: Availability couldn’t be checked','Design: Not available'];

for(const width of [320,390])test('Customer optional suggestion saved-status at native default32 width '+width,{timeout:90000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--blink-settings=defaultFontSize=32']});t.after(()=>browser.close());
 const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce',timezoneId:'Asia/Kolkata'});t.after(()=>ctx.close());
 const page=await ctx.newPage(),outside=[],writes=[],unexpected=[],errors=[],reads=[],moduleReads=[];
 let releaseDelayed,observeDelayed;
 const delayed=new Promise(r=>{releaseDelayed=r;});
 const delayedSeen=new Promise(r=>{observeDelayed=r;});
 t.after(()=>releaseDelayed());
 page.on('pageerror',error=>errors.push(error.message));
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(!['GET','HEAD'].includes(req.method())){writes.push(req.method()+' '+p);return route.abort();}
  if(p.startsWith('/preview/')||p.startsWith('/i/')||(/^\/api\//.test(p)&&/\/(?:uploads|media|assets|scene-assets|qr)(?:\/|$)/.test(p))){unexpected.push(req.method()+' '+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p))return route.abort();
  if(p==='/api/auth/capabilities')return json({password:true,google:false});
  if(p==='/api/auth/get-session')return json({user:owner});
  if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return json({},404);
  if(p==='/api/templates')return json({invitationCreateIntentVersion:1,templates:[{id:template,name:'Classic Ivory'}],checkoutEnabled:false,sharedPreviewsEnabled:false});
  // Even a marker on the list is insufficient: only the owned detail can
  // establish a current saved-draft presentation.
  if(p==='/api/invitations')return json({ownerId:owner.id,invitations:items.map(item=>item.id===b?{...item,suggestionStatus:marker()}:item),pageCursor:null,nextCursor:null});
  for(const id of ids){
   const base='/api/invitations/'+id;
   if(p===base){assert.equal(u.search,'');reads.push(id);if(id===e){observeDelayed();await delayed;}return json(details.get(id));}
   if(p===base+'/orders')return json({order:null});
   if(p===base+'/publication')return json({state:'not-published',entitled:false});
   if(p===base+'/previews')return json({previews:[]});
  }
  if(p.startsWith('/api/')){unexpected.push('GET '+p);return json({},404);}
  if(p==='/app/customer-suggestion-status.js')moduleReads.push(p);
  if(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?|svg)$/.test(p)){unexpected.push('static '+p);return route.abort();}
  try{let f=resolve(dist,'.'+decodeURIComponent(p));assert.ok(f.startsWith(dist+sep));if((await stat(f)).isDirectory())f=resolve(f,'index.html');return route.fulfill({path:f});}
  catch{return route.fulfill({status:404,body:''});}
 });
 await page.goto('about:blank');assert.equal(await page.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).fontSize)),32);
 // Start at marker-absent B; opening manual editor must not load projection.
 await page.goto(origin+'/app/?invitation='+b);
 const panel=page.locator('#customer-suggestion-status-panel');
 const message=page.locator('#draft-form textarea[name=description]');
 const open=id=>page.locator('#invite-list button[data-action=open-invite][data-id="'+id+'"]').click();
 const checkMessage=i=>expect(message).toHaveValue('Fictional manual message '+i);
 const checkHidden=async()=>{await expect(panel).toBeHidden();await expect(panel.locator('li')).toHaveCount(0);await expect(message).toBeEditable();};
 await checkMessage(2);await checkHidden();assert.deepEqual(moduleReads,[]);
 await open(a);await checkMessage(1);
 await expect(panel).toBeVisible();await expect(panel.getByRole('heading',{name:'Optional suggestions',exact:true})).toBeVisible();
 await expect(panel.locator('li')).toHaveText(labels);
 await expect(panel.locator('button,a,input,select,textarea,[tabindex]')).toHaveCount(0);
 await expect(message).toBeEditable();await message.focus();await expect(message).toBeFocused();
 assert.ok(moduleReads.length>=1);
 await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
 const geometry=await panel.evaluate(p=>{
  const elements=[p,...p.querySelectorAll('h2,h3,li,ul')],bad=[];
  for(const e of elements){const b=e.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(e);
   if(b.left< -1||b.right>innerWidth+1||e.scrollWidth>e.clientWidth+1)bad.push({tag:e.tagName,box:[b.left,b.right],scroll:e.scrollWidth,client:e.clientWidth});
   for(const r of range.getClientRects())if(r.width&&r.height&&(r.left<b.left-1||r.right>b.right+1||r.left< -1||r.right>innerWidth+1))bad.push({tag:e.tagName,range:[r.left,r.right],box:[b.left,b.right]});
  }
  return {root:parseFloat(getComputedStyle(document.documentElement).fontSize),viewport:innerWidth,document:document.documentElement.scrollWidth,measured:elements.length,bad};
 });
 assert.equal(geometry.root,32);assert.equal(geometry.viewport,width);assert.ok(geometry.measured>=6);assert.ok(geometry.document<=width,JSON.stringify(geometry));assert.deepEqual(geometry.bad,[],JSON.stringify(geometry));
 // Valid prior marker must disappear for malformed, wrong-version, absent.
 for(const [id,i] of [[c,3],[d,4],[b,2]]){await open(id);await checkMessage(i);await checkHidden();}
 // Hold E's actual detail read, then open A. Late E marker never replaces A.
 await open(e);await delayedSeen;await expect(panel).toBeHidden();
 await open(a);await checkMessage(1);await expect(panel.locator('li')).toHaveText(labels);
 const late=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/invitations/'+e);
 releaseDelayed();const lateResponse=await late;assert.equal(await lateResponse.finished(),null);
 await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
 await expect(message).toHaveValue('Fictional manual message 1');await expect(panel.locator('li')).toHaveText(labels);
 assert.deepEqual(reads,[b,a,c,d,b,e,a]);
 // User may still edit manually. Close the disposable tab before its normal
 // debounce sends, with all writes blocked regardless. No fake save ACK.
 await message.fill('Fictional manual edit');
 await expect(panel).toBeHidden();await expect(panel.locator('li')).toHaveCount(0);
 await expect(message).toHaveValue('Fictional manual edit');
 await page.close();
 assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 t.diagnostic(JSON.stringify({geometry,reads:reads.length,projectionModuleReads:moduleReads.length,dirtyHidden:true,latePriorDetailDiscarded:true,writes:0}));
});

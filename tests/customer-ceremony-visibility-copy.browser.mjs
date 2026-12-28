import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';

// Actual compiled ordinary owner editor; only fictional intercepted GETs.
const origin='http://127.0.0.1:4322',id='08400000-0000-4000-8000-000000000001',api='/api/invitations/'+id;
const owner={id:'fictional-ceremony-owner',email:'ceremony@example.invalid',emailVerified:true};
const ceremonies=[
 {id:'first',enabled:true,title:'Fictional welcome',date:'2028-02-29',time:'10:30',timeZone:'Asia/Kolkata',venue:'Fictional hall'},
 {id:'second',enabled:false,title:'Fictional reception',date:'2028-03-01',time:'18:30',timeZone:'UTC',venue:'Fictional garden'},
];
const draft={templateId:'naadu',title:'Fictional celebration',celebrants:'Fictional hosts',description:'Fictional invitation wording',eventDate:'2028-02-29',eventTime:'',venue:'',address:'',mapUrl:'',coverImageAssetId:'',coverImageAlt:'',sections:[],ceremonies};
const record={id,version:3,draft},before=JSON.stringify(record);
const dist=resolve(process.env.CUSTOMER_NATIVE_DIST||'dist');
const copy='Hidden or unnamed ceremonies stay private in this draft. Hiding a ceremony changes the draft only. It does not cancel or postpone the event, update a published invitation, or update saved calendars. Enter a named time zone if you set a time.';
for(const width of [320,390])test('Ordinary owner ceremony visibility guidance at native default32 width '+width,{timeout:90000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--blink-settings=defaultFontSize=32']});
 const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce',timezoneId:'Asia/Kolkata'});
 t.after(async()=>{try{await ctx.close();}finally{await browser.close();}});
 const page=await ctx.newPage(),outside=[],writes=[],unexpected=[],errors=[],reads=[];page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(!['GET','HEAD'].includes(req.method())){writes.push(req.method()+' '+p);return route.abort();}
  if(p.startsWith('/preview/')||p.startsWith('/i/')||/\.ics$/i.test(p)||(/^\/api\//.test(p)&&/\/(?:uploads|media|assets|scene-assets|qr|calendar)(?:\/|$)/.test(p))){unexpected.push(req.method()+' '+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p))return route.abort();
  if(p==='/api/auth/capabilities')return json({password:true,google:false});
  if(p==='/api/auth/get-session')return json({user:owner});
  if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return json({},404);
  if(p==='/api/templates')return json({invitationCreateIntentVersion:1,templates:[{id:'naadu',name:'Naadu'}],checkoutEnabled:false,sharedPreviewsEnabled:false});
  if(p==='/api/invitations')return json({ownerId:owner.id,invitations:[record],pageCursor:null,nextCursor:null});
  if(p===api){reads.push(p);return json(record);}
  if(p===api+'/orders')return json({order:null});
  if(p===api+'/publication')return json({state:'not-published',entitled:false,publicId:null,publicPath:null,url:null,liveGeneration:0,pending:null});
  if(p===api+'/previews')return json({previews:[]});
  if(p.startsWith('/api/')){unexpected.push('GET '+p);return json({},404);}
  if(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?|svg)$/.test(p)){unexpected.push('static '+p);return route.abort();}
  try{let file=resolve(dist,'.'+decodeURIComponent(p));assert.ok(file.startsWith(dist+sep));if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}catch{return route.fulfill({status:404,body:''});}
 });
 await page.goto('about:blank');assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).fontSize),'32px');
 await page.goto(origin+'/app/?invitation='+id);
 await expect(page.locator('#draft-form [name=title]')).toHaveValue(draft.title);
 await expect(page.locator('#save-state')).toHaveText('Saved');
 await expect(page.locator('#editor-draft-version')).toContainText('Saved draft version 3');
 const panel=page.locator('#owner-ceremony-panel');await expect(panel).toBeVisible();
 const rows=panel.locator('#owner-ceremony-list > [data-ceremony]');
 const check=async()=>{
  assert.deepEqual(await rows.evaluateAll(x=>x.map(e=>e.dataset.ceremony)),ceremonies.map(c=>c.id));
  for(const [index,c] of ceremonies.entries()){
   const row=rows.nth(index),toggle=row.locator('[data-field=enabled]');
   await expect(toggle).toHaveAccessibleName('Show ceremony '+(index+1));await expect(toggle).toHaveJSProperty('checked',c.enabled);await expect(toggle).toBeEnabled();
   for(const key of ['title','date','time','timeZone','venue'])await expect(row.locator('[data-field='+key+']')).toHaveValue(c[key]);
  }
 };
 await check();
 const showFirst=rows.first().locator('[data-field=enabled]');await showFirst.focus();await expect(showFirst).toBeFocused();
 const save=panel.getByRole('button',{name:'Save ceremony changes',exact:true});await expect(save).toBeEnabled();
 assert.equal(await save.getAttribute('type'),'submit');assert.equal(await save.getAttribute('form'),'draft-form');
 await save.focus();await expect(save).toBeFocused();
 const note=panel.locator(':scope > p.studio-small').first();await expect(note).toBeVisible();
 // Preserve causal observation before the wording oracle; do not mutate checkbox or save.
 assert.deepEqual(reads,[api]);assert.deepEqual(writes,[]);assert.equal(JSON.stringify(record),before);
 t.diagnostic(JSON.stringify({width,observed:await note.textContent(),reads:reads.length,writes:writes.length}));
 await expect(note).toHaveText(copy);
 await expect(note.locator('a,button,input,select,textarea,[tabindex]')).toHaveCount(0);
 await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
 const geometry=await note.evaluate(e=>{const b=e.getBoundingClientRect(),r=document.createRange();r.selectNodeContents(e);return {root:getComputedStyle(document.documentElement).fontSize,viewport:innerWidth,document:document.documentElement.scrollWidth,left:b.left,right:b.right,clipped:[...r.getClientRects()].some(x=>x.width&&x.height&&(x.left<b.left-1||x.right>b.right+1||x.left< -1||x.right>innerWidth+1))};});
 assert.equal(geometry.root,'32px');assert.equal(geometry.viewport,width);assert.ok(geometry.document<=width&&geometry.left>=-1&&geometry.right<=width+1&&!geometry.clipped,JSON.stringify(geometry));
 await check();await expect(page.locator('#save-state')).toHaveText('Saved');
 assert.deepEqual(reads,[api]);assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.equal(JSON.stringify(record),before);
 t.diagnostic(JSON.stringify({width,geometry,unchanged:true,reads:reads.length,writes:writes.length}));
});

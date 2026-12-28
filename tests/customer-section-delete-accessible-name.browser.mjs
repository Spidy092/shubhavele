import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';

// Actual mounted ordinary Customer editor, fictional intercepted own fixture,
// section delete accessible-name semantics only; no mutation, Worker, actual account or guest.
const origin='http://127.0.0.1:4322',id='a1111111-1111-4111-8111-111111111111';
const owner={id:'fictional-delete-labels',email:'delete-labels@example.invalid',emailVerified:true};
const sections=[{id:'welcome',type:'text',title:'Welcome',text:'Fictional welcome',enabled:true},{id:'private-note',type:'text',title:'Private note',text:'Fictional private note',enabled:false},{id:'closing',type:'text',title:'Closing',text:'Fictional closing',enabled:true}];
const record={id,version:3,draft:{templateId:'classic-ivory',title:'Fictional delete label context',celebrants:'Fictional hosts',sections}};
const before=JSON.stringify(record),api='/api/invitations/'+id,dist=resolve(process.env.CUSTOMER_NATIVE_DIST||'dist');

for(const width of [320,390])test('Existing ordinary section Delete controls identify their own row at native default32 '+width,{timeout:60000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio','--blink-settings=defaultFontSize=32']});
 const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
 t.after(async()=>{try{await ctx.close();}finally{await browser.close();}});
 const page=await ctx.newPage(),outside=[],writes=[],unexpected=[],errors=[],reads=[];page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(!['GET','HEAD'].includes(req.method())){writes.push(req.method()+' '+p);return route.abort();}
  if(p.startsWith('/preview/')||p.startsWith('/i/')||(/^\/api\//.test(p)&&/\/(?:uploads|media|assets|scene-assets|qr|calendar)(?:\/|$)/.test(p))){unexpected.push(req.method()+' '+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/^\/(art|brand|audio|music)\//.test(p))return route.abort();
  if(p==='/api/auth/capabilities')return json({password:true,google:false});
  if(p==='/api/auth/get-session')return json({user:owner});
  if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return json({},404);
  if(p==='/api/templates')return json({invitationCreateIntentVersion:1,templates:[{id:'classic-ivory',name:'Classic Ivory',category:'wedding'}],checkoutEnabled:false,sharedPreviewsEnabled:false});
  if(p==='/api/invitations')return json({ownerId:owner.id,invitations:[record],pageCursor:null,nextCursor:null});
  if(p===api){reads.push(p);return json(record);}
  if(p===api+'/orders')return json({order:null});
  if(p===api+'/publication')return json({state:'not-published',entitled:false,publicId:null,publicPath:null,url:null,liveGeneration:0,pending:null});
  if(p===api+'/previews')return json({previews:[]});
  if(p.startsWith('/api/')){unexpected.push('GET '+p);return json({},404);}
  if(p!=='/app/'&&!/^\/app\/[A-Za-z0-9._-]+\.(?:js|css)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2?|svg)$/.test(p)){unexpected.push('static '+p);return route.abort();}
  try{let file=resolve(dist,'.'+decodeURIComponent(p));assert.ok(file.startsWith(dist+sep));if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}catch{return route.fulfill({status:404,body:''});}
 });
 await page.goto('about:blank');assert.equal(await page.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).fontSize)),32);
 await page.goto(origin+'/app/?invitation='+id);
 await expect(page.locator('#draft-form [name=title]')).toHaveValue(record.draft.title);
 await expect(page.locator('#save-state')).toHaveText('Saved');await expect(page.locator('#editor-draft-version')).toContainText('Saved draft version 3');
 const list=page.locator('#section-list'),rows=list.locator(':scope > [data-section]');
 await expect(rows).toHaveCount(3);assert.deepEqual(await rows.evaluateAll(nodes=>nodes.map(row=>row.dataset.section)),sections.map(s=>s.id));
 const observed=[];
 for(const [i,s] of sections.entries()){
  const row=rows.nth(i),group=row.getByRole('group',{name:'Section '+(i+1)+' actions',exact:true});
  await expect(group).toHaveCount(1);await expect(group).toBeVisible();
  const remove=group.locator('button[data-action=section-remove]'),duplicate=group.getByRole('button',{name:'Duplicate section '+(i+1),exact:true});
  await expect(remove).toHaveCount(1);await expect(remove).toBeVisible();await expect(remove).toBeEnabled();await expect(remove).toHaveText('Delete section');
  await expect(remove).toHaveAttribute('data-id',s.id);await expect(duplicate).toBeEnabled();
  await expect(row.locator('[data-field=title]')).toHaveValue(s.title);await expect(row.locator('[data-field=text]')).toHaveValue(s.text);
  await expect(row.getByRole('checkbox')).toHaveJSProperty('checked',s.enabled);
  // This is focus traversal, never activation or deletion.
  await duplicate.focus();await page.keyboard.press('Tab');await expect(remove).toBeFocused();
  const snapshot=await remove.ariaSnapshot(),match=snapshot.match(/^- button "([^"]+)"/m);assert.ok(match,snapshot);
  const groupSnapshot=await group.ariaSnapshot();
  const geometry=await remove.evaluate(e=>{const b=e.getBoundingClientRect();return {root:parseFloat(getComputedStyle(document.documentElement).fontSize),viewport:innerWidth,document:document.documentElement.scrollWidth,left:b.left,right:b.right,width:b.width,height:b.height};});
  assert.equal(geometry.root,32);assert.equal(geometry.viewport,width);assert.ok(geometry.document<=width+1&&geometry.left>=-1&&geometry.right<=width+1,JSON.stringify(geometry));assert.ok(geometry.width>=44&&geometry.height>=44,JSON.stringify(geometry));
  observed.push({id:s.id,name:match[1],snapshot,groupSnapshot,geometry});
 }
 const counts={};for(const name of new Set(observed.map(x=>x.name)))counts[name]=await list.getByRole('button',{name,exact:true}).count();
 t.diagnostic(JSON.stringify({width,observed,counts,reads:reads.length,writes:writes.length}));
 assert.deepEqual(reads,[api]);assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.equal(JSON.stringify(record),before);
 await expect(page.locator('#save-state')).toHaveText('Saved');await expect(page.locator('#editor-draft-version')).toContainText('Saved draft version 3');
 assert.deepEqual(await rows.evaluateAll(nodes=>nodes.map(row=>row.dataset.section)),sections.map(s=>s.id));
 // Existing row groups already give context; this distinct oracle targets the
 // standalone button names used in a list of controls, not all assistive tech.
 assert.ok(observed.every(x=>x.name.includes('Delete section')));
 assert.equal(new Set(observed.map(x=>x.name)).size,sections.length,'Distinct destructive targets need distinguishable standalone button names');
 assert.ok(Object.values(counts).every(count=>count===1));
});

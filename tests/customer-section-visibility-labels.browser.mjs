import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';

// Actual mounted ordinary Customer editor, fictional intercepted own fixture,
// visibility label semantics only; no mutation, Worker, actual account or guest.
const origin='http://127.0.0.1:4322',id='a1111111-1111-4111-8111-111111111111';
const owner={id:'fictional-visibility-labels',email:'visibility-labels@example.invalid',emailVerified:true};
const sections=[{id:'welcome',type:'text',title:'Welcome',text:'Fictional welcome',enabled:true},{id:'private-note',type:'text',title:'Private note',text:'Fictional private note',enabled:false},{id:'closing',type:'text',title:'Closing',text:'Fictional closing',enabled:true}];
const record={id,version:3,draft:{templateId:'classic-ivory',title:'Fictional section visibility',celebrants:'Fictional hosts',sections}};
const before=JSON.stringify(record),api='/api/invitations/'+id,dist=resolve(process.env.CUSTOMER_VISIBILITY_DIST||'dist');

test('Existing ordinary section visibility checkboxes have distinguishable accessible names',{timeout:60000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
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
 await page.goto(origin+'/app/?invitation='+id);
 await expect(page.locator('#draft-form [name=title]')).toHaveValue(record.draft.title);
 await expect(page.locator('#save-state')).toHaveText('Saved');await expect(page.locator('#editor-draft-version')).toContainText('Saved draft version 3');
 const list=page.locator('#section-list'),rows=list.locator(':scope > [data-section]');
 await expect(rows).toHaveCount(3);assert.deepEqual(await rows.evaluateAll(nodes=>nodes.map(row=>row.dataset.section)),sections.map(s=>s.id));
 const observed=[];
 for(const [i,s] of sections.entries()){
  const row=rows.nth(i),check=row.getByRole('checkbox');await expect(check).toHaveCount(1);await expect(check).toBeVisible();await expect(check).toBeEnabled();await expect(check).toHaveJSProperty('checked',s.enabled);
  await expect(row.locator('[data-field=title]')).toHaveValue(s.title);await expect(row.locator('[data-field=text]')).toHaveValue(s.text);
  await expect(row.locator('label.studio-check')).toHaveText('Show this section');
  await expect(row.locator('[data-field=title]')).toHaveAccessibleName('Section '+(i+1)+' title');
  const snapshot=await check.ariaSnapshot(),match=snapshot.match(/^- checkbox "([^"]+)"/m);assert.ok(match,snapshot);
  observed.push({id:s.id,title:s.title,checked:await check.isChecked(),name:match[1],snapshot});
 }
 const counts={};for(const name of new Set(observed.map(x=>x.name)))counts[name]=await list.getByRole('checkbox',{name,exact:true}).count();
 t.diagnostic(JSON.stringify({observed,counts,reads:reads.length,writes:writes.length}));
 assert.deepEqual(reads,[api]);assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.equal(JSON.stringify(record),before);
 // Preserve the existing visible phrase in the accessible name, without
 // prescribing new naming policy or title-based identifiers.
 assert.ok(observed.every(x=>x.name.includes('Show this section')));
 assert.equal(new Set(observed.map(x=>x.name)).size,sections.length,'Distinct visible section controls need distinguishable accessible names');
 assert.ok(Object.values(counts).every(count=>count===1));
});

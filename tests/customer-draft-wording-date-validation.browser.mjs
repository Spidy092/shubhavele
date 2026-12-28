import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';

// Current ordinary date wording only. All owner/record data is fictional;
// no actual Worker, sign-in, private renderer, guest, save, or locale service.
const origin='http://127.0.0.1:4322',id='a1111111-1111-4111-8111-111111111111';
const owner={id:'fictional-wording',email:'wording@example.invalid',emailVerified:true};
const record={id,version:3,draft:{templateId:'naadu',title:'Fictional draft date wording',celebrants:'Fictional hosts',description:'',eventDate:'',eventTime:'',venue:'',address:'',mapUrl:'',coverImageAlt:'',sections:[],ceremonies:[]}};
const before=JSON.stringify(record),api='/api/invitations/'+id,dist=resolve(process.env.CUSTOMER_WORDING_DIST||'dist');
const width=390;test('Owned auxiliary date wording warns and recovers on actual native date input',{timeout:60000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce',timezoneId:'Asia/Kolkata'});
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
  if(p==='/api/templates')return json({invitationCreateIntentVersion:1,templates:[{id:'naadu',name:'Naadu',category:'wedding'}],checkoutEnabled:false,sharedPreviewsEnabled:false});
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
 const form=page.locator('#draft-form'),date=form.locator('[name=eventDate]'),panel=page.locator('.customer-proof'),paper=panel.locator('#customer-paper');
 const wording=paper.locator('[data-field=eventDate]'),warning='Enter a valid date with a four-digit year (0001–9999), or leave it blank.';
 await expect(form).toBeVisible();await expect(page.locator('#save-state')).toHaveText('Saved');
 await expect(page.locator('#editor-draft-version')).toContainText('Saved draft version 3');
 await expect(page.locator('#chosen-template')).toHaveText('Naadu');
 await expect(date).toHaveValue('');
 const toggle=panel.getByRole('button',{name:'View draft wording',exact:true});await expect(toggle).toBeVisible();
 await expect(paper).toBeHidden();await toggle.focus();await toggle.press('Enter');
 await expect(paper).toBeVisible();await expect(paper.getByText('Draft wording · Not the full invitation',{exact:true})).toBeVisible();
 await expect(wording).toBeHidden();

 // Prior #396 established that Chromium accepts year 10000 in this input.
 // Here the actual auxiliary DOM must not turn that invalid date into valid-looking copy.
 await date.fill('10000-01-01');await expect(date).toHaveValue('10000-01-01');
 await expect(date).toHaveAttribute('aria-invalid','true');await expect(wording).toBeVisible();await expect(wording).toHaveText(warning);
 t.diagnostic('Five-digit date warning: '+await wording.textContent());
 await page.waitForTimeout(1100);assert.deepEqual(writes,[]); // invalid date must not attempt ordinary autosave

 // Blank then partial keyboard entry and the same blank recovery from #396.
 // Each now uses actual native value/validity, not injected properties/events.
 await date.fill('');await expect(wording).toBeHidden();await date.focus();await date.press('1');
 const partial=await date.evaluate(el=>({value:el.value,badInput:el.validity.badInput}));
 assert.deepEqual(partial,{value:'',badInput:true});
 await expect(wording).toBeVisible();await expect(wording).toHaveText(warning);
 await date.press('Delete');
 const cleared=await date.evaluate(el=>({value:el.value,badInput:el.validity.badInput}));
 assert.deepEqual(cleared,{value:'',badInput:false});
 await expect(wording).toBeHidden();await expect(wording).toHaveText('');
 t.diagnostic('Native partial → clear: '+JSON.stringify({partial,cleared}));
 await date.fill('2028-02-29');
 const leap=await date.evaluate(el=>({value:el.value,badInput:el.validity.badInput}));
 assert.deepEqual(leap,{value:'2028-02-29',badInput:false});
 const shown=await wording.textContent(),visible=await wording.isVisible();
 // Close before the ordinary valid-input debounce; no Save, publication or held action.
 await page.close();
 assert.equal(visible,true);assert.equal(shown,new Intl.DateTimeFormat('en-IN',{dateStyle:'full',timeZone:'UTC'}).format(new Date('2028-02-29T00:00:00Z')));
 t.diagnostic('Valid leap date wording: '+shown);
 assert.equal(JSON.stringify(record),before);assert.deepEqual(reads,[api]);assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
});

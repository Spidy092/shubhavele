import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium} from 'playwright';
import {expect} from '@playwright/test';

// Current ordinary ceremony date only. Fictional intercepted REST adapter;
// no real Worker, account, private/guest renderer, publication, provider or locale service.
const origin='http://127.0.0.1:4322',id='a1111111-1111-4111-8111-111111111111';
const owner={id:'fictional-wording',email:'wording@example.invalid',emailVerified:true};
const ceremony={id:'fictional-ceremony',enabled:true,title:'Fictional ceremony',date:'',time:'',timeZone:'',venue:''};
const record={id,version:3,draft:{templateId:'naadu',title:'Fictional ceremony date draft',celebrants:'Fictional hosts',description:'',eventDate:'',eventTime:'',venue:'',address:'',mapUrl:'',coverImageAlt:'',sections:[],ceremonies:[ceremony]}};
const before=JSON.stringify(record),api='/api/invitations/'+id,dist=resolve(process.env.CUSTOMER_CEREMONY_DATE_DIST||'dist');
const width=390;test('Ordinary ceremony date blocks invalid save and resumes exact pending fictional save after native partial recovery',{timeout:60000},async t=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce',timezoneId:'Asia/Kolkata'});
 t.after(async()=>{try{await ctx.close();}finally{await browser.close();}});
 const page=await ctx.newPage(),outside=[],writes=[],unexpected=[],errors=[],reads=[],allowed=[];page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname;
  const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.origin!==origin){outside.push(u.origin);return route.abort();}
  if(!['GET','HEAD'].includes(req.method())){
   if(req.method()==='PUT'&&p===api){
    const sent=req.postDataJSON();writes.push(sent);
    const expected=allowed.shift();
    if(!expected){unexpected.push('unplanned PUT');return route.abort();}
    try{assert.deepEqual(sent,expected);}catch{unexpected.push('wrong PUT body');return route.abort();}
    record.version=sent.version+1;record.draft=JSON.parse(JSON.stringify(sent.draft));return json(record);
   }
   unexpected.push(req.method()+' '+p);return route.abort();
  }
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
 const form=page.locator('#draft-form'),row=page.locator('#owner-ceremony-list [data-ceremony="fictional-ceremony"]'),date=row.locator('[data-field=date]'),title=form.locator('[name=title]');
 const save=page.locator('#draft-save-primary'),state=page.locator('#save-state'),notice=row.locator('[data-ceremony-issue]');
 const warning='Enter a valid date with a four-digit year (0001–9999), or leave it blank.';
 await expect(form).toBeVisible();await expect(state).toHaveText('Saved');await expect(date).toBeVisible();await expect(date).toHaveValue('');
 await expect(page.locator('#editor-draft-version')).toContainText('Saved draft version 3');
 await expect(form.locator('[name=eventDate]')).toHaveValue('');
 await expect(notice).toBeHidden();
 const initial=JSON.parse(before),changedTitle='Fictional unrelated pending title';
 await date.fill('10000-01-01');await expect(date).toHaveValue('10000-01-01');
 await expect(date).toHaveAttribute('aria-invalid','true');await expect(notice).toBeVisible();await expect(notice).toHaveText(warning);
 assert.equal(await date.getAttribute('aria-describedby'),await notice.getAttribute('id'));
 await title.fill(changedTitle);
 await page.waitForTimeout(1100);assert.deepEqual(writes,[]);assert.equal(JSON.stringify(record),before);
 await save.click();await expect(date).toBeFocused();assert.deepEqual(writes,[]);
 await expect(state).toHaveText('Not saved');

 // Native keyboard date segments can expose blank before/after clearing, but validity changes.
 await date.fill('');await date.focus();await date.press('1');
 const partial=await date.evaluate(el=>({value:el.value,badInput:el.validity.badInput}));
 assert.deepEqual(partial,{value:'',badInput:true});await expect(date).toHaveAttribute('aria-invalid','true');await expect(notice).toHaveText(warning);
 await page.waitForTimeout(1100);assert.deepEqual(writes,[]);assert.equal(JSON.stringify(record),before);
 assert.equal(await title.inputValue(),changedTitle);
 allowed.push({version:3,draft:{...initial.draft,title:changedTitle}});
 await date.press('Delete');
 const cleared=await date.evaluate(el=>({value:el.value,badInput:el.validity.badInput}));
 assert.deepEqual(cleared,{value:'',badInput:false});await expect(date).not.toHaveAttribute('aria-invalid','true');
 await expect(notice).toBeHidden();await expect(state).toHaveText('Saved',{timeout:10000});
 assert.equal(writes.length,1);assert.equal(record.version,4);assert.deepEqual(record.draft,{...initial.draft,title:changedTitle});
 await expect(form.locator('[name=eventDate]')).toHaveValue('');
 t.diagnostic(JSON.stringify({partial,cleared,version:record.version}));

 // A valid leap date is still a normal ordinary change, with no top-level date alteration.
 allowed.push({version:4,draft:{...record.draft,ceremonies:[{...record.draft.ceremonies[0],date:'2028-02-29'}]}});
 await date.fill('2028-02-29');await expect(date).toHaveValue('2028-02-29');await expect(notice).toBeHidden();
 await expect(state).toHaveText('Saved',{timeout:10000});assert.equal(record.version,5);assert.equal(writes.length,2);
 assert.equal(record.draft.ceremonies[0].date,'2028-02-29');assert.equal(record.draft.eventDate,'');assert.equal(record.draft.title,changedTitle);
 assert.deepEqual(allowed,[]);assert.deepEqual(reads,[api]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
});

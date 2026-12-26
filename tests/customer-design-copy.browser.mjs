import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat,mkdir} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {chromium,expect} from '@playwright/test';
import {emptyInvitation,INVITATION_TEMPLATES} from '../workers/shared/invitations.mjs';

// Actual compiled Customer UI only; all auth/data/API responses fictional and
// intercepted. Separate native QA verifies actual authority/DB. No provider,
// payment, media, external request or actual publication.
const dist=resolve(process.env.DESIGN_COPY_STATIC_DIST||'dist');
const oldDist=process.env.DESIGN_COPY_LEGACY_DIST&&resolve(process.env.DESIGN_COPY_LEGACY_DIST);
const captures=process.env.DESIGN_COPY_CAPTURES;
const origin='http://127.0.0.1:19993',owner='fictional-source-owner',otherOwner='fictional-other-owner';
const sourceId='00000000-0000-4000-8000-000000000001',copyId='00000000-0000-4000-8000-000000000002';
const sourcePath='/api/invitations/'+sourceId,copyRoute=sourcePath+'/design-copy',target='classic-ivory';
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
let browser;
test.before(async()=>{assert.ok(process.env.LOCAL_CHROMIUM);browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--mute-audio']});});
test.after(async()=>browser?.close());

async function fixture(t,{marker=true,cached=false,holdFirst=false}={}){
 const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});t.after(()=>ctx.close());
 assert.ok(!cached||oldDist,'exact prior compiled shell required');
 const source={id:sourceId,templateId:'naadu',version:1,draft:{...emptyInvitation('naadu'),title:'Fictional original invitation',celebrants:'Fictional names',description:'Fictional wording',
  sections:[{id:'text-one',type:'text',enabled:true,title:'Fictional greeting',text:'Fictional text',imageAssetId:'',imageAlt:'',images:[]},{id:'media-text',type:'text',enabled:false,title:'Fictional media-associated section',text:'Fictional retained text',imageAssetId:'fictional-metadata-only',imageAlt:'Fictional metadata',images:[]}],
  ceremonies:[{id:'ceremony-one',enabled:true,title:'Fictional ceremony',date:'',time:'',timeZone:'',venue:''}]}};
 const copied={id:copyId,templateId:target,version:1,draft:{...emptyInvitation(target),title:'Fictional separate copied draft',celebrants:'Fictional names'}};
 let currentOwner=owner,created=false,firstPost=true;
 const calls=[],errors=[],unexpected=[],holds=[];
 let gate=holdFirst?deferred():null;if(gate)holds.push(gate);
 t.after(()=>holds.forEach(x=>x.resolve()));
 const plan=()=>({sourceId,sourceVersion:source.version,sourceTemplateId:'naadu',targetTemplateId:target,targetPins:{schema:1,template:1,renderer:1},
  planRef:(source.version===1?'a':'b').repeat(64),
  willCopy:{fields:['title','description','celebrants'],sections:[{id:'text-one',type:'text',enabled:true}]},
  staysInOriginal:{fields:[],sections:[{id:'media-text',type:'text',enabled:false}],ceremonies:[{id:'ceremony-one',enabled:true}]}});
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),method=req.method(),p=u.pathname;
  const json=(value,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(value)});
  if(u.origin!==origin){unexpected.push(method+' '+u.origin+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||p.startsWith('/brand/')||p.startsWith('/api/save-date/scene-assets/'))return route.abort();
  if(p.startsWith('/api/')){
   if(method==='GET'){
    if(p==='/api/auth/capabilities')return json({password:true,google:false});
    if(p==='/api/auth/get-session')return json({user:{id:currentOwner,email:'fictional@example.invalid',emailVerified:true}});
    if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return json({},404);
    if(p==='/api/templates')return json({templates:Object.values(INVITATION_TEMPLATES),invitationCreateIntentVersion:1,checkoutEnabled:false,paymentCheckEnabled:false,sharedPreviewsEnabled:false});
    if(p==='/api/invitations')return json({ownerId:currentOwner,invitations:currentOwner===owner?[source,...(created?[copied]:[])]:[]});
    if(p===sourcePath&&currentOwner===owner)return json({...source,...(marker?{designCopy:{targetTemplateId:target,sourceVersion:source.version}}:{})});
    if(p==='/api/invitations/'+copyId&&currentOwner===owner&&created)return json(copied);
    if(p===copyRoute&&currentOwner===owner){
     calls.push({method,query:u.search,version:source.version});const response=plan();
     assert.deepEqual([...u.searchParams.entries()],[['draftVersion',String(source.version)],['targetTemplateId',target]]);
     if(gate){const pending=gate;gate=null;await pending.promise;}
     return json(response);
    }
    if([sourcePath,'/api/invitations/'+copyId].some(base=>p===base+'/orders'||p===base+'/publication')&&currentOwner===owner)
     return json(p.endsWith('/orders')?{order:null}:{state:'not-published',entitled:false});
   }
   if(method==='PUT'&&p===sourcePath&&currentOwner===owner){
    const data=req.postDataJSON();assert.equal(data.version,source.version);source.version++;source.draft=data.draft;return json(source);
   }
   if(method==='POST'&&p===copyRoute&&currentOwner===owner){
    const body=req.postDataJSON();calls.push({method,body});
    if(firstPost){firstPost=false;created=true;return json({error:'fictional_lost_ack'},503);}
    assert.deepEqual(body,calls.find(c=>c.method==='POST').body);
    return json({invitationId:copyId,version:1,replayed:true});
   }
   unexpected.push(method+' '+p);return json({},404);
  }
  if(method!=='GET'){unexpected.push(method+' '+p);return route.abort();}
  try{
   // Exact older compiled HTML, current stable app JS and new module; no
   // guessed markup subtraction. Old hashed text assets may still be cached.
   let file=resolve(cached&&p==='/app/'?oldDist:dist,'.'+decodeURIComponent(p));
   if(!file.startsWith((cached&&p==='/app/'?oldDist:dist)+sep))return route.abort();
   if((await stat(file)).isDirectory())file=resolve(file,'index.html');
   return route.fulfill({status:200,contentType:mime[extname(file)]||'application/octet-stream',body:await readFile(file)});
  }catch{
   if(cached&&p.startsWith('/_astro/')){
    try{const file=resolve(oldDist,'.'+p);assert.ok(file.startsWith(oldDist+sep));return route.fulfill({status:200,contentType:mime[extname(file)]||'application/octet-stream',body:await readFile(file)});}catch{}
   }
   return route.fulfill({status:404,body:''});
  }
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(20000);
 await page.goto(origin+'/app/?invitation='+sourceId);
 await expect(page.locator('#draft-form [name=title]')).toHaveValue(source.draft.title);
 return {page,source,calls,unexpected,errors,release:()=>holds.forEach(x=>x.resolve()),changeOwner:()=>{currentOwner=otherOwner;}};
}
const done=f=>{assert.deepEqual(f.unexpected,[]);assert.deepEqual(f.errors,[]);};
const panel=p=>p.locator('#design-copy-panel');
const review=p=>p.locator('#design-copy-review');
const confirm=p=>p.locator('#design-copy-confirm');
const cancel=p=>p.locator('#design-copy-cancel');
const pendingKey='shv:design-copy-intent:v1:'+encodeURIComponent(owner)+':'+sourceId;

test('default-off current shell and exact cached pre-copy shell never probe or offer the new draft action',{timeout:60000},async t=>{
 const off=await fixture(t,{marker:false});
 await expect(panel(off.page)).toBeHidden();assert.deepEqual(off.calls,[]);done(off);
 const cached=await fixture(t,{cached:true,marker:true});
 await expect(panel(cached.page)).toHaveCount(0);await expect(cached.page.locator('#draft-form')).toBeVisible();assert.deepEqual(cached.calls,[]);done(cached);
});

test('review cancellation ignores the late plan and an edited saved source cannot confirm an old plan',{timeout:60000},async t=>{
 const f=await fixture(t,{holdFirst:true}),p=f.page;
 await expect(review(p)).toBeVisible();
 await review(p).click();await expect(cancel(p)).toBeVisible();
 await cancel(p).click();f.release();await expect(review(p)).toBeVisible();
 await expect(p.locator('#design-copy-plan')).toBeHidden();
 assert.equal(f.calls.filter(x=>x.method==='POST').length,0);
 assert.equal(await p.evaluate(k=>sessionStorage.getItem(k),pendingKey),null);
 await review(p).click();await expect(p.locator('#design-copy-plan')).toBeVisible();
 await expect(p.locator('#design-copy-will')).toContainText('Invitation title');
 await expect(p.locator('#design-copy-stays')).toContainText('Ceremony programme entry');
 await expect(p.locator('#design-copy-will')).toContainText('Section 1: Custom text');
 await expect(p.locator('#design-copy-stays')).toContainText('Section 2: Custom text (hidden)');
 if(captures){await mkdir(captures,{recursive:true});await panel(p).screenshot({path:resolve(captures,'copy-review-390.png')});}
 await p.locator('#draft-form [name=title]').fill('Fictional revised original');
 await expect(p.locator('#design-copy-plan')).toBeHidden();
 await expect(p.locator('#save-state')).toHaveText('Saved');
 await expect(review(p)).toBeHidden();
 await expect(p.locator('#design-copy-status')).toContainText('Reload selected draft');
 assert.equal(f.calls.filter(x=>x.method==='POST').length,0);
 await p.getByRole('button',{name:'Reload selected draft'}).click();
 await expect(review(p)).toBeVisible();await review(p).click();await expect(confirm(p)).toBeEnabled();
 await cancel(p).click();assert.equal(f.calls.filter(x=>x.method==='POST').length,0);
 assert.equal(await p.evaluate(k=>sessionStorage.getItem(k),pendingKey),null);done(f);
});

test('ambiguous copy response retains only the same explicit reviewed intent across reload and opens only confirmed new draft',{timeout:60000},async t=>{
 const f=await fixture(t),p=f.page;
 await review(p).click();await expect(confirm(p)).toBeEnabled();
 assert.equal(f.calls.filter(x=>x.method==='POST').length,0);
 await confirm(p).click();
 const retry=p.locator('#design-copy-retry'),open=p.locator('#design-copy-open');
 await expect(retry).toBeVisible();await expect(open).toBeHidden();
 const first=f.calls.find(x=>x.method==='POST').body;
 assert.deepEqual(Object.keys(first).sort(),['copyIntentId','draftVersion','expectedOwnerId','planRef','reviewed','targetTemplateId']);
 assert.equal(first.expectedOwnerId,owner);assert.equal(first.draftVersion,1);assert.equal(first.targetTemplateId,target);assert.equal(first.reviewed,true);assert.match(first.copyIntentId,/^[a-f0-9-]{36}$/);
 assert.equal(await p.locator('#draft-form [name=title]').inputValue(),'Fictional original invitation');
 const storage=await p.evaluate(k=>sessionStorage.getItem(k),pendingKey),pending=JSON.parse(storage);
 assert.deepEqual(Object.keys(pending).sort(),['copyIntentId','planRef','sourceId','sourceVersion','targetTemplateId']);
 assert.equal(pending.copyIntentId,first.copyIntentId);assert.equal(pending.sourceId,sourceId);assert.equal(pending.sourceVersion,1);assert.equal(pending.planRef,first.planRef);
 await p.reload();await expect(retry).toBeVisible();assert.equal(f.calls.filter(x=>x.method==='POST').length,1);
 await retry.focus();await p.keyboard.press('Enter');await expect(open).toBeVisible();
 assert.deepEqual(f.calls.filter(x=>x.method==='POST').map(x=>x.body),[first,first]);
 assert.equal(await p.evaluate(k=>sessionStorage.getItem(k),pendingKey),null);
 await expect(p.locator('#draft-form [name=title]')).toHaveValue('Fictional original invitation');
 await open.click();await expect(p.locator('#draft-form [name=title]')).toHaveValue('Fictional separate copied draft');
 await expect(p.getByRole('button',{name:'Fictional original invitation',exact:true})).toBeVisible();done(f);
});

test('verified owner change while a copy plan is in flight cannot display or submit the previous review',{timeout:60000},async t=>{
 const f=await fixture(t,{holdFirst:true}),p=f.page;
 await review(p).click();await expect(cancel(p)).toBeVisible();
 f.changeOwner();await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(p.locator('#editor')).toBeHidden();f.release();
 await expect(panel(p)).toBeHidden();assert.equal(f.calls.filter(x=>x.method==='POST').length,0);
 assert.equal(await p.evaluate(k=>sessionStorage.getItem(k),pendingKey),null);done(f);
});

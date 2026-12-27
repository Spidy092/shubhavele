import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {chromium,expect} from '@playwright/test';
// Existing compiled Customer UI; exact agreed fictional intercepted DTOs.
// Actual native backend/owner/policy and D1 integration are separate peers.
const dist=resolve(process.env.REGISTRATION_STATIC_DIST||'dist'),oldDist=process.env.REGISTRATION_LEGACY_DIST&&resolve(process.env.REGISTRATION_LEGACY_DIST);
const origin='http://127.0.0.1:19998',owner='fictional-organizer-owner';
const ids=['00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002'];
const registrationId='00000000-0000-4000-8000-000000000011',registrationId2='00000000-0000-4000-8000-000000000012';
const config='a'.repeat(64),limits={currency:'INR',precision:2,minTicketMinor:100,maxTicketMinor:100000,maxCapacity:10,quantityLimit:2,feeMinor:50,feePayer:'organizer',feeBasis:'per_registration',reservationTtlMs:60000,maxDeadlineHorizonMs:604800000,nameLimit:40,maxEvents:3,allowDuplicateNames:false};
const baseCap={available:true,state:'draft-disabled',registrationEnabled:false,configRef:config,limits:{...limits,maxDeadlineHorizonMs:3*366*86400000}};
const template='classic-ivory',dto=i=>({id:ids[i],templateId:template,version:1,draft:{templateId:template,title:i?'Second invitation':'Organizer invitation',sections:[]}});
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
let browser;
test.before(async()=>{assert.ok(process.env.LOCAL_CHROMIUM);browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});});
test.after(async()=>browser?.close());
async function fixture(t,{marker=true,cached=false,width=390,zoneAvailable=true,stored=null}={}){
 const cap={...baseCap,...(zoneAvailable?{deadlineZoneAvailable:true}:{})};
 const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce',timezoneId:'America/Los_Angeles'});t.after(()=>context.close());
 assert.ok(!cached||oldDist,'exact prior shell required');
 const page=await context.newPage(),calls=[],unexpected=[],errors=[],rows=new Map(),intents=new Map();
 let hold=null,detailHold=null,failDetail=false;
 rows.set(registrationId,{id:registrationId,name:'Fictional zoned event',initial:'Fictional zoned event',nameVersion:1,draft:stored});
 rows.set(registrationId2,{id:registrationId2,name:'Fictional second event',initial:'Fictional second event',nameVersion:1,draft:null});
 const base='/api/invitations/'+ids[0]+'/registration-drafts',singular='/api/invitations/'+ids[0]+'/registration-draft/';
 const desc=r=>({registrationId:r.id,name:r.name,nameVersion:r.nameVersion,draftVersion:r.draft?.version??0});
 const full=r=>({...cap,eventKey:r.id,version:r.draft?.version??0,draft:r.draft??null});
 page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url()),p=u.pathname,m=req.method();
  const json=(v,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(v)});
  if(u.origin!==origin){unexpected.push(m+' '+u.origin+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||p.startsWith('/brand/'))return route.abort();
  if(p.startsWith('/api/')){
   if(m==='GET'){
    if(p==='/api/auth/capabilities')return json({password:true,google:false});
    if(p==='/api/auth/get-session')return json({user:{id:owner,email:'fictional@example.invalid',emailVerified:true}});
    if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return json({},404);
    if(p==='/api/templates')return json({templates:[{id:template,name:'Classic Ivory'}],checkoutEnabled:false,sharedPreviewsEnabled:false});
    if(p==='/api/invitations')return json({ownerId:owner,invitations:[dto(0),dto(1)]});
    for(let i=0;i<2;i++){
     const root='/api/invitations/'+ids[i];
     if(p===root)return json({...dto(i),...(i===0&&marker?{registrationDraft:cap}:{})});
     if(p===root+'/orders')return json({order:null});
     if(p===root+'/publication')return json({state:'not-published',entitled:false});
     if(p===root+'/previews')return json({previews:[]});
    }
   }
   if(p===base&&m==='GET'){
    calls.push({m,p});assert.equal(u.search,'');
    const value={...cap,registrations:[...rows.values()].map(desc)};
    if(hold){const h=hold;hold=null;h.started.resolve();await h.release.promise;}
    return json(value);
   }
   if(p.startsWith(singular)&&m==='GET'){
    calls.push({m,p});const r=rows.get(p.slice(singular.length));if(!r)return json({},404);
    if(detailHold){const h=detailHold;detailHold=null;h.started.resolve();await h.release.promise;}
    if(failDetail){failDetail=false;return json({error:'fictional_read_failure'},503);}
    return json(full(r));
   }
   unexpected.push(m+' '+p);return json({},404);
  }
  if(m!=='GET'||(p!=='/app/'&&!/^\/app\/(?:studio\.(?:js|css)|formal-invitation-editor\.js|razorpay-test-checkout\.js|design-copy\.js|customer-planning\.js|customer-registration-drafts\.js|customer-registration-presentation\.js)$/.test(p)&&!/^\/_astro\/[A-Za-z0-9_.-]+\.(?:js|css)$/.test(p)))return route.abort();
  const dir=cached&&p==='/app/'?oldDist:dist;let file=resolve(dir,'.'+p);if(!file.startsWith(dir+sep))return route.abort();
  try{if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({contentType:mime[extname(file)],body:await readFile(file)});}catch{return route.abort();}
 });
 await page.goto(origin+'/app/?invitation='+ids[0]);await expect(page.locator('#editor-title')).toBeVisible();
 const panel=page.locator('#customer-registration-panel');
 const button=id=>page.locator('#registration-'+id);
 return {page,panel,calls,rows,intents,errors,unexpected,base,button,status:button('drafts-status'),fail:()=>{failDetail=true;},holdDetail:()=>{const h={started:deferred(),release:deferred()};detailHold=h;t.after(()=>h.release.resolve());return h;},
  start:()=>button('drafts-open').click(),hold:()=>{const h={started:deferred(),release:deferred()};hold=h;t.after(()=>h.release.resolve());return h;}};
}

function clean(f){assert.deepEqual(f.errors,[]);assert.deepEqual(f.unexpected,[]);assert.ok(f.calls.every(c=>c.m==='GET'));}
const first=f=>f.panel.getByRole('button',{name:'Open Fictional zoned event · draft 1',exact:true});
const second=f=>f.panel.getByRole('button',{name:'Open Fictional second event · draft 2',exact:true});
async function ready(f){await f.start();await expect(first(f)).toBeVisible();await expect(second(f)).toBeVisible();}
const heading=f=>f.page.locator('#registration-detail-heading');
test('keyboard opening a named registration moves focus to its loaded heading and stays private/read-only',{timeout:60000},async t=>{
 const f=await fixture(t,{width:320});await ready(f);
 await first(f).focus();await expect(first(f)).toBeFocused();await first(f).press('Enter');
 await expect(heading(f)).toHaveText('Fictional zoned event');await expect(heading(f)).toBeVisible();
 await expect(heading(f)).toBeFocused();
 await f.page.keyboard.press('Tab');await expect(f.panel.getByLabel('Registration name',{exact:true})).toBeFocused();
 assert.equal(f.calls.filter(c=>c.p.endsWith('/'+registrationId)).length,1);clean(f);
});
test('slow named registration read never steals focus deliberately moved elsewhere',{timeout:60000},async t=>{
 const f=await fixture(t,{width:390});await ready(f);const h=f.holdDetail();
 await second(f).focus();await second(f).press('Enter');await h.started.promise;
 const title=f.page.locator('#editor [name="title"]');await title.focus();await expect(title).toBeFocused();
 h.release.resolve();await expect(heading(f)).toHaveText('Fictional second event');await expect(title).toBeFocused();
 clean(f);
});
test('failed keyboard open returns focus to the originating named draft for explicit retry',{timeout:60000},async t=>{
 const f=await fixture(t,{width:390});await ready(f);f.fail();
 await first(f).focus();await first(f).press('Enter');
 await expect(f.status).toContainText('Could not check registration drafts');
 await expect(first(f)).toBeVisible();await expect(first(f)).toBeFocused();
 await first(f).press('Enter');await expect(heading(f)).toHaveText('Fictional zoned event');await expect(heading(f)).toBeFocused();
 clean(f);
});

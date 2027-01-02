import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium,expect} from '@playwright/test';

// Actual compiled ordinary customer app, but entirely intercepted fictional
// GET DTOs. No actual session/provider/checkout/guest/media or write.
const dist=resolve(process.env.CUSTOMER_PUBLICATION_STATIC_DIST||'dist');
const origin='http://fixture.invalid';
const ids=['demo-invitation','demo-second'];
const titles=['Sample invitation','Second fictional invitation'];
const publicIds=['00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002'];
const guest=publicIds.map(id=>'/i/'+id+'/');
const user={id:'demo-user',name:'Example Host',email:'host@example.invalid',emailVerified:true};
const draft=i=>({templateId:'classic-ivory',title:titles[i],sections:[]});
const dto=i=>({id:ids[i],version:1,draft:draft(i)});
const publication=i=>({state:'live',entitled:true,publicId:publicIds[i],publicPath:guest[i],url:guest[i],liveGeneration:1,pending:null,qrAvailable:true});
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};

async function fixture(t,{continuous=false,phase='active'}={}) {
  assert.ok(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,'Use existing designated Chromium');
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  t.after(()=>context.close());
  const page=await context.newPage(),requests=[],writes=[],outside=[],pageErrors=[],blocked=[];
  const base=Date.now(),day=86400000;
  const paid=phase==='active'?base+60_000:base+60_000-15*day,cutoff=paid+15*day;
  const timing=(currentPhase,observedAtMs)=>({contract:'hosting-guest-access/v1',paidTermEndsAtMs:paid,guestAccessEndsAtMs:cutoff,graceDays:15,phase:currentPhase,observedAtMs});
  const currentTiming=timing(phase,base);
  await page.addInitScript(()=>{let value='',writes=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{async writeText(text){value=String(text);writes.push(value);},async readText(){return value;}}});Object.defineProperty(window,'fixtureClipboardWrites',{value:writes});});
  if(continuous)await page.clock.install({time:new Date(base)});else await page.clock.setFixedTime(new Date(base));
  let failure=null,held=null,patch={hostingExpiresAt:paid,hostingGuestAccess:currentTiming};
  page.on('pageerror',error=>pageErrors.push(error.message));
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),p=url.pathname,method=req.method();
    if(url.origin!==origin){outside.push(url.origin);return route.abort();}
    if(method!=='GET'){writes.push({p,method});return route.abort();}
    // Record attempted guest/QR navigation locally, but never fulfill or send it.
    if(p.startsWith('/i/')||/^\/api\/invitations\/[^/]+\/qr$/.test(p)){blocked.push(p);return route.abort();}
    if(p.startsWith('/api/')){
      requests.push(p);
      const reply=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
      if(p==='/api/auth/capabilities')return reply({google:false,password:true});
      if(p==='/api/auth/get-session')return reply({user,session:{}});
      if(p==='/api/templates')return reply({templates:[{id:'classic-ivory',name:'Classic Ivory'}],checkoutEnabled:false});
      if(p==='/api/invitations'){assert.equal(req.headers()['x-invitation-context'],encodeURIComponent(user.id));return reply({ownerId:user.id,invitations:ids.map((_,i)=>dto(i))});}
      for(let i=0;i<ids.length;i++){
        const path='/api/invitations/'+ids[i];
        if(p===path)return reply(dto(i));
        if(p===path+'/previews')return reply({previews:[]});
        if(p===path+'/orders')return reply({order:null});
        if(p===path+'/publication'){
          if(i===0&&held){const h=held;held=null;h.started.resolve();await h.release.promise;return reply({error:'temporary_failure'},503);}
          if(i===0&&failure==='network')return route.abort('failed');
          if(i===0&&failure==='malformed')return reply({state:'not-a-real-state'});
          if(i===0&&failure!==null)return reply({error:'publication-status-unavailable'},failure);
          return reply({...publication(i),hostingExpiresAt:cutoff,...(i===0&&patch?patch:{})});
        }
      }
      return reply({error:'not_found'},404);
    }
    // No guest link, QR, media, font or external request is followed.
    if(p!=='/app/'&&!/^\/app\/(?:studio\.(?:js|css)|formal-invitation-editor\.js|design-copy\.js|invitation-list-cards\.js|customer-(?:planning|registration-drafts|registration-presentation|hosting-presentation|payment-presentation|public-offer)\.js)$/.test(p)&&!/^\/_astro\/[a-zA-Z0-9_.-]+\.(?:js|css)$/.test(p))return route.abort();
    const file=resolve(dist,'.'+(p==='/app/'?'/app/index.html':p));
    assert.ok(file.startsWith(dist+sep));
    try{return route.fulfill({contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html',body:await readFile(file)});}
    catch{return route.abort();}
  });
  await page.goto(origin+'/app/?invitation='+ids[0]);
  const current=page.getByRole('link',{name:'Open permanent invitation'}), last=page.getByRole('link',{name:'Open last known guest link'});
  const qr=page.getByRole('link',{name:'Download invitation QR'}),publish=page.getByRole('button',{name:'Republish saved changes'});
  const check=page.getByRole('button',{name:'Check publishing status'}),status=page.locator('#publication-status'),error=page.locator('#studio-error');
  await expect(current).toHaveAttribute('href',origin+guest[0]);
  await expect(current).toBeVisible();
  await expect(qr).toBeVisible();if(phase==='active')await expect(publish).toBeVisible();else await expect(publish).toHaveCount(0);
  const checkAgain=async()=>{await check.click();await expect(check).toBeEnabled();};
  const snapshot=async()=>({
    current:await current.isVisible(),lastKnown:await last.isVisible(),qr:await qr.isVisible(),republish:await publish.isVisible(),
    status:await status.textContent(),error:await error.textContent(),
    href:await page.locator('#publication-link a').evaluateAll(a=>a.map(x=>x.getAttribute('href')))
  });
  return {page,context,current,last,qr,publish,check,status,error,checkAgain,snapshot,requests,writes,outside,pageErrors,blocked,paid,cutoff,timing,currentTiming,
    patch:value=>{patch=value},fail:value=>{failure=value},hold:()=>{const h={started:deferred(),release:deferred()};held=h;return h}};
}


const copyControl=p=>p.locator('#publication-link').getByRole('button',{name:'Copy link',exact:true});
async function controlsOff(f){
 await expect(f.current).toHaveCount(0);await expect(f.qr).toHaveCount(0);await expect(copyControl(f.page)).toHaveCount(0);
 await expect(f.publish).toHaveCount(0);
}
const noOps=(f,before)=>{assert.deepEqual(f.requests,before);assert.deepEqual(f.writes,[]);assert.deepEqual(f.blocked,[]);assert.deepEqual(f.outside,[]);assert.deepEqual(f.pageErrors,[]);};

test('confirmed paid-end timer does not cancel the already observed final guest cutoff or invent grace; explicit fresh grace then labels it',{timeout:90000},async t=>{
 const f=await fixture(t,{continuous:true}),p=f.page,copy=copyControl(p);
 await expect(f.status).toContainText('Paid hosting ends');await expect(f.status).toContainText('recorded guest access cutoff');
 await expect(f.publish).toBeVisible();
 const before=f.requests.slice();
 await p.clock.pauseAt(new Date(f.paid-1));await expect(f.current).toBeVisible();await expect(copy).toBeVisible();await expect(f.qr).toBeVisible();
 await p.clock.runFor(1);
 await expect(f.current).toBeVisible();await expect(copy).toBeVisible();await expect(f.qr).toBeVisible();
 await expect(f.publish).toHaveCount(0);await expect(f.status).toContainText('Check hosting status to confirm the current phase');
 await expect(f.status).not.toContainText('recorded grace-period cutoff');
 await expect(f.status).toContainText('Renewal availability is not confirmed here');
 noOps(f,before);
 // Only this explicit current GET may certify grace; no automatic request.
 f.patch({hostingExpiresAt:f.paid,hostingGuestAccess:f.timing('grace',f.paid)});
 await f.checkAgain();await expect(f.status).toContainText('recorded grace-period cutoff');
 await expect(f.current).toBeVisible();await expect(copy).toBeVisible();await expect(f.qr).toBeVisible();await expect(f.publish).toHaveCount(0);
 assert.equal(f.requests.filter(x=>x.endsWith('/publication')).length,before.filter(x=>x.endsWith('/publication')).length+1);
 assert.deepEqual(f.writes,[]);assert.deepEqual(f.blocked,[]);assert.deepEqual(f.outside,[]);assert.deepEqual(f.pageErrors,[]);
});

test('server-confirmed grace canonical controls expire at final observed guest cutoff, without a local expired-state claim',{timeout:90000},async t=>{
 const f=await fixture(t,{continuous:true,phase:'grace'}),p=f.page,copy=copyControl(p);
 await expect(f.status).toContainText('recorded grace-period cutoff');
 const before=f.requests.slice();
 await p.clock.pauseAt(new Date(f.cutoff-1));await expect(f.current).toBeVisible();await expect(copy).toBeVisible();await expect(f.qr).toBeVisible();
 await p.clock.runFor(1);assert.equal(await p.evaluate(()=>Date.now()),f.cutoff);
 await controlsOff(f);await expect(f.status).toContainText('The current guest link is not confirmed');
 await expect(f.status).not.toContainText('Guest access ended');
 await expect(f.check).toBeVisible();noOps(f,before);
 // Fresh server-observed expired is different from elapsed local clock.
 f.patch({state:'expired',publicPath:null,publicId:null,url:null,hostingExpiresAt:f.paid,hostingGuestAccess:f.timing('expired',f.cutoff)});
 await f.checkAgain();await expect(f.status).toContainText('Guest access ended');
 await expect(f.status).toContainText('Paid hosting ended');await controlsOff(f);
});

for(const mode of ['copy','open','qr','middle'])test('grace final cutoff with paused render does not activate stale '+mode,{timeout:90000},async t=>{
 const f=await fixture(t,{phase:'grace'}),p=f.page,copy=copyControl(p);
 await p.evaluate(()=>navigator.clipboard.writeText('fictional clipboard sentinel'));
 const before=f.requests.slice();
 let popups=0,downloads=0;p.on('popup',()=>popups++);p.on('download',()=>downloads++);
 await p.clock.setFixedTime(new Date(f.cutoff));
 const control=mode==='copy'?copy:mode==='qr'?f.qr:f.current;
 if(await control.count())await control.click(mode==='middle'?{button:'middle'}:{});
 await new Promise(r=>setTimeout(r,100));
 assert.equal(await p.evaluate(()=>navigator.clipboard.readText()),'fictional clipboard sentinel');
 assert.deepEqual(await p.evaluate(()=>window.fixtureClipboardWrites.slice()),['fictional clipboard sentinel']);
 assert.equal(popups,0);assert.equal(downloads,0);
 await controlsOff(f);noOps(f,before);
});

test('stale republish control cannot submit after recorded paid boundary even if render timer is paused',{timeout:90000},async t=>{
 const f=await fixture(t,{phase:'active'}),p=f.page;
 await expect(f.publish).toBeVisible();const before=f.requests.slice();
 await p.clock.setFixedTime(new Date(f.paid));
 await f.publish.click();
 await expect(f.publish).toHaveCount(0);
 await expect(f.error).toContainText('paid hosting term is not confirmed as active');
 await expect(f.current).toBeVisible();await expect(copyControl(p)).toBeVisible();await expect(f.qr).toBeVisible();
 noOps(f,before);
});

test('malformed explicit grace receipt suppresses canonical controls, no legacy fallback',{timeout:90000},async t=>{
 const f=await fixture(t,{phase:'active'});
 // Legacy paid expiry is still in the future, so fallback would wrongly allow.
 f.patch({hostingExpiresAt:f.paid,hostingGuestAccess:{...f.currentTiming,guestAccessEndsAtMs:f.paid}});
 await f.checkAgain();await controlsOff(f);await expect(f.status).toContainText('The current guest link is not confirmed');
 assert.deepEqual(f.writes,[]);assert.deepEqual(f.blocked,[]);assert.deepEqual(f.outside,[]);assert.deepEqual(f.pageErrors,[]);
});

for(const mode of ['last-known','withdrawal-pending'])test('explicit grace '+mode+' link remains view-only then expires at final cutoff',{timeout:90000},async t=>{
 const f=await fixture(t,{continuous:true,phase:'grace'}),p=f.page;
 if(mode==='last-known')f.fail(503);
 else f.patch({hostingExpiresAt:f.paid,hostingGuestAccess:f.currentTiming,pending:{kind:'tombstone',generation:2}});
 await f.checkAgain();
 const link=p.getByRole('link',{name:mode==='last-known'?'Open last known guest link':'Open current guest link (view only)',exact:true});
 await expect(link).toBeVisible();await expect(copyControl(p)).toHaveCount(0);await expect(f.qr).toHaveCount(0);
 if(mode==='last-known'){await expect(f.status).not.toContainText('recorded grace-period cutoff');await expect(f.status).not.toContainText('Renewal availability');}
 const before=f.requests.slice();
 await p.clock.pauseAt(new Date(f.cutoff-1));await expect(link).toBeVisible();await p.clock.runFor(1);
 await expect(link).toHaveCount(0);await controlsOff(f);noOps(f,before);
});

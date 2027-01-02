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

async function fixture(t,{continuous=false}={}) {
  assert.ok(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,'Use existing designated Chromium');
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  t.after(()=>context.close());
  const page=await context.newPage(),requests=[],writes=[],outside=[],pageErrors=[],blocked=[];
  const base=Date.now(),cutoff=base+60_000;
  await page.addInitScript(()=>{let value='',writes=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{async writeText(text){value=String(text);writes.push(value);},async readText(){return value;}}});Object.defineProperty(window,'fixtureClipboardWrites',{value:writes});});
  if(continuous)await page.clock.install({time:new Date(base)});else await page.clock.setFixedTime(new Date(base));
  let failure=null,held=null,patch=null;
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
  await expect(qr).toBeVisible();await expect(publish).toBeVisible();
  const checkAgain=async()=>{await check.click();await expect(check).toBeEnabled();};
  const snapshot=async()=>({
    current:await current.isVisible(),lastKnown:await last.isVisible(),qr:await qr.isVisible(),republish:await publish.isVisible(),
    status:await status.textContent(),error:await error.textContent(),
    href:await page.locator('#publication-link a').evaluateAll(a=>a.map(x=>x.getAttribute('href')))
  });
  return {page,context,current,last,qr,publish,check,status,error,checkAgain,snapshot,requests,writes,outside,pageErrors,blocked,cutoff,
    patch:value=>{patch=value},fail:value=>{failure=value},hold:()=>{const h={started:deferred(),release:deferred()};held=h;return h}};
}

// Each test uses its own real compiled browser shell and no contact with
// a guest or QR endpoint. Separate verdicts preserve the actual failing seam.
for(const mode of ['continuous-boundary','delayed-copy','delayed-open','delayed-qr','delayed-middle'])test('canonical hosting cutoff: '+mode+' never advertises or activates stale controls',{timeout:90000},async t=>{
 const f=await fixture(t,{continuous:mode==='continuous-boundary'}),p=f.page;
 const copy=p.locator('#publication-link').getByRole('button',{name:'Copy link',exact:true});
 const open=f.current,qr=f.qr;
 const offered=async()=>{
  await expect(open).toBeVisible();await expect(open).toHaveAttribute('href',origin+guest[0]);
  await expect(copy).toBeVisible();await expect(qr).toBeVisible();
 };
 const read=async()=>({links:await p.locator('#publication-link a').evaluateAll(a=>a.map(x=>({label:x.textContent,href:x.getAttribute('href')}))),
  copies:await copy.count(),qr:await qr.count(),status:await f.status.textContent(),
  clipboard:await p.evaluate(()=>navigator.clipboard.readText()),clipboardWrites:await p.evaluate(()=>window.fixtureClipboardWrites.slice())});
 await offered();
 assert.ok(await p.evaluate(()=>Date.now())<f.cutoff,'fictional cutoff must still be future');
 await copy.click();
 await expect(p.locator('#studio-status')).toHaveText('Link copied.');
 assert.equal(await p.evaluate(()=>navigator.clipboard.readText()),origin+guest[0]);
 await p.evaluate(()=>navigator.clipboard.writeText('fictional clipboard sentinel'));
 const before=await read(),requests=f.requests.slice(),writesBefore=f.writes.slice();
 assert.deepEqual(before.clipboardWrites,[origin+guest[0],'fictional clipboard sentinel']);
 assert.deepEqual(f.blocked,[]);assert.deepEqual(writesBefore,[]);
 let popups=0,downloads=0;
 p.on('popup',()=>popups++);p.on('download',()=>downloads++);
 if(mode==='continuous-boundary'){
  // Native page clock executes scheduled JS timers before and at the exact
  // finite canonical cutoff. No status re-read or fixture patch occurs.
  await p.clock.pauseAt(new Date(f.cutoff-1));await offered();
  await p.clock.runFor(1);
 }else{
  // Wall clock changes, timers are deliberately not advanced. A stale DOM
  // control, if still rendered, must not perform its former capability.
  await p.clock.setFixedTime(new Date(f.cutoff));
  const control=mode==='delayed-copy'?copy:mode==='delayed-qr'?qr:open;
  if(await control.count())await control.click(mode==='delayed-middle'?{button:'middle'}:{});
  // Only allow the local aborted navigation/clipboard microtask to settle.
  // No age or authoritative status is inferred from this short observation.
  // Node-side delay permits the intercepted local request/popup event to be
  // observed without advancing the page clock or using a network response.
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 assert.equal(await p.evaluate(()=>Date.now()),f.cutoff,'exact fictional cutoff');
 const after=await read();
 t.diagnostic('CUTOFF '+JSON.stringify({mode,before,after,blocked:f.blocked,popups,downloads,requestsBefore:requests,requestsAfter:f.requests}));
 // Collect effects first so a failed control-count assertion does not erase
 // evidence of stale clipboard/navigation/QR attempts on old runtime.
 assert.deepEqual(f.blocked,[],mode+': no stale guest or QR activation attempt');
 assert.equal(popups,0,mode+': no stale popup');assert.equal(downloads,0,mode+': no stale download');
 assert.equal(after.clipboard,'fictional clipboard sentinel',mode+': stale copy never changes clipboard');
 assert.deepEqual(after.clipboardWrites,before.clipboardWrites,mode+': no stale write attempt');
 assert.deepEqual(after.links,[],mode+': no stale link');
 assert.equal(after.copies,0,mode+': no stale copy');
 assert.equal(after.qr,0,mode+': no stale QR');
 assert.match(after.status,/The current guest link is not confirmed\. Check publishing status before sharing\./i,mode);
 await expect(f.check).toBeVisible();
 assert.deepEqual(f.requests,requests,mode+': no automatic authoritative status request');
 assert.deepEqual(f.writes,writesBefore);assert.deepEqual(f.outside,[]);assert.deepEqual(f.pageErrors,[]);
});

// Current view-only links remain usable until the same already-confirmed
// finite cutoff, but then the same controls are removed without a new read.
for(const mode of ['last-known','withdrawal-pending'])test('canonical hosting cutoff: '+mode+' view-only link also disappears at cutoff',{timeout:90000},async t=>{
 const f=await fixture(t,{continuous:true}),p=f.page;
 if(mode==='last-known')f.fail(503);else f.patch({pending:{kind:'tombstone',generation:2}});
 await f.checkAgain();
 const link=p.getByRole('link',{name:mode==='last-known'?'Open last known guest link':'Open current guest link (view only)',exact:true});
 await expect(link).toBeVisible();await expect(link).toHaveAttribute('href',origin+guest[0]);
 await expect(p.locator('#publication-link').getByRole('button',{name:'Copy link'})).toHaveCount(0);await expect(f.qr).toHaveCount(0);
 const requests=f.requests.slice();
 await p.clock.pauseAt(new Date(f.cutoff-1));await expect(link).toBeVisible();await p.clock.runFor(1);
 await expect(link).toHaveCount(0);assert.equal(await p.locator('#publication-link a').count(),0);
 await expect(f.check).toBeVisible();assert.deepEqual(f.requests,requests);assert.deepEqual(f.writes,[]);assert.deepEqual(f.blocked,[]);assert.deepEqual(f.outside,[]);assert.deepEqual(f.pageErrors,[]);
});

// Existing busy() defers the Copy job. An already-marked previous row that
// has been removed before that job runs must not become an unrelated link.
test('detached permanent Copy control never writes the clipboard from deferred job',{timeout:90000},async t=>{
 const f=await fixture(t),p=f.page;
 const copy=p.locator('#publication-link').getByRole('button',{name:'Copy link',exact:true});
 await expect(copy).toBeVisible();await p.evaluate(()=>navigator.clipboard.writeText('fixture detached sentinel'));
 const beforeRequests=f.requests.slice();
 await p.evaluate(()=>{
  const button=document.querySelector('#publication-link li[data-permanent-publication] button[data-action="copy"]');
  if(!button)throw Error('expected marked permanent copy');
  queueMicrotask(()=>button.closest('li[data-permanent-publication]').remove());
  button.click();
 });
 await expect(copy).toBeVisible();
 assert.equal(await p.evaluate(()=>navigator.clipboard.readText()),'fixture detached sentinel');
 assert.deepEqual(await p.evaluate(()=>window.fixtureClipboardWrites.slice()),['fixture detached sentinel']);
 assert.deepEqual(f.requests,beforeRequests);assert.deepEqual(f.writes,[]);assert.deepEqual(f.blocked,[]);assert.deepEqual(f.outside,[]);assert.deepEqual(f.pageErrors,[]);
});

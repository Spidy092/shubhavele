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
const captureDir=process.env.CUSTOMER_PUBLICATION_CAPTURE_DIR;
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};

async function fixture(t) {
  assert.ok(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,'Use existing designated Chromium');
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  t.after(()=>context.close());
  const page=await context.newPage(),requests=[],writes=[],outside=[],pageErrors=[];
  let failure=null,held=null,patch=null;
  page.on('pageerror',error=>pageErrors.push(error.message));
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),p=url.pathname,method=req.method();
    if(url.origin!==origin){outside.push(url.origin);return route.abort();}
    if(method!=='GET'){writes.push({p,method});return route.abort();}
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
          return reply({...publication(i),...(i===0&&patch?patch:{})});
        }
      }
      return reply({error:'not_found'},404);
    }
    // No guest link, QR, media, font or external request is followed.
    if(p!=='/app/'&&!/^\/app\/(?:studio\.(?:js|css)|formal-invitation-editor\.js|design-copy\.js|customer-(?:planning|registration-drafts|registration-presentation|hosting-presentation|payment-presentation|public-offer)\.js)$/.test(p)&&!/^\/_astro\/[a-zA-Z0-9_.-]+\.(?:js|css)$/.test(p))return route.abort();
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
  return {page,current,last,qr,publish,check,status,error,checkAgain,snapshot,requests,writes,outside,pageErrors,
    patch:value=>{patch=value},fail:value=>{failure=value},hold:()=>{const h={started:deferred(),release:deferred()};held=h;return h}};
}

test('Canonical owner readback requires exact current returned tuple before advertising a guest link',{timeout:90000},async t=>{
 const f=await fixture(t),observations=[];
 const links=()=>f.page.locator('#publication-link a').evaluateAll(a=>a.map(x=>({label:x.textContent,href:x.getAttribute('href')})));
 const copy=f.page.getByRole('button',{name:'Copy link'});
 const controls=async()=>({links:await links(),copy:await copy.count(),qr:await f.qr.count(),status:await f.status.textContent()});
 const first=await controls();assert.equal(first.links[0].href,origin+guest[0]);assert.equal(first.qr,1);assert.equal(first.copy,1);
 for(const [name,patch] of [
  ['non-invitation URL',{url:'/app/'}],['mismatched publicPath',{publicPath:guest[1]}],['mismatched publicId',{publicId:publicIds[1]}],
  ['query suffix',{url:guest[0]+'?other=1'}],['invalid generation',{liveGeneration:0}],['older pending',{pending:{kind:'live',generation:1}}],
  ['invalid expiry',{hostingExpiresAt:'not-an-epoch'}],['elapsed expiry',{hostingExpiresAt:Date.now()-1000}],
  ['nonlive contradiction',{state:'expired'}]]){
  f.patch(patch);await f.checkAgain();const observed=await controls();observations.push({name,observed});
  f.patch(null);await f.checkAgain();assert.deepEqual(await controls(),first,'explicit valid status restores exact current links');
 }
 // Existing valid withdrawal remains view only; no QR or Copy.
 f.patch({pending:{kind:'tombstone',generation:2}});await f.checkAgain();const withdrawal=await controls();assert.equal(withdrawal.links[0].href,origin+guest[0]);assert.equal(withdrawal.copy,0);assert.equal(withdrawal.qr,0);
 // Existing valid pending-live status retains current link and QR.
 f.patch({pending:{kind:'live',generation:2}});await f.checkAgain();const updating=await controls();assert.equal(updating.links[0].href,origin+guest[0]);assert.equal(updating.copy,1);assert.equal(updating.qr,1);
 assert.deepEqual(f.writes,[]);assert.deepEqual(f.outside,[]);assert.deepEqual(f.pageErrors,[]);
 t.diagnostic(JSON.stringify(observations));
 for(const {name,observed} of observations){assert.deepEqual(observed.links,[],name);assert.equal(observed.copy,0,name);assert.equal(observed.qr,0,name);assert.match(observed.status,/link is not confirmed/i,name);}
});

// Independent review residual: a failed refresh must not turn an invalid
// previously withheld pending receipt into a last-known shareable URL.
test('Malformed pending readback stays withheld after failed refresh',{timeout:90000},async t=>{
 const f=await fixture(t),links=()=>f.page.locator('#publication-link a').evaluateAll(a=>a.map(x=>({label:x.textContent,href:x.getAttribute('href')})));
 const copy=f.page.getByRole('button',{name:'Copy link'});
 const read=async()=>({links:await links(),copy:await copy.count(),qr:await f.qr.count()});
 f.patch({pending:{kind:'live',generation:1}});await f.checkAgain();const malformed=await read();
 assert.deepEqual(malformed,{links:[],copy:0,qr:0});
 f.fail(503);await f.checkAgain();const failed=await read();
 f.fail(null);f.patch(null);await f.checkAgain();const restored=await read();assert.equal(restored.links[0].href,origin+guest[0]);assert.equal(restored.copy,1);assert.equal(restored.qr,1);
 f.fail(503);await f.checkAgain();const known=await read();assert.equal(known.links[0].label,'Open last known guest link');assert.equal(known.links[0].href,origin+guest[0]);assert.equal(known.copy,0);assert.equal(known.qr,0);
 assert.deepEqual(f.writes,[]);assert.deepEqual(f.outside,[]);assert.deepEqual(f.pageErrors,[]);
 t.diagnostic(JSON.stringify({malformed,failed,restored,known}));
 assert.deepEqual(failed,malformed,'failed refresh cannot re-expose a never-confirmed link');
});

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
const guest=['/i/example-permalink/','/i/second-fictional/'];
const user={id:'demo-user',name:'Example Host',email:'host@example.invalid',emailVerified:true};
const draft=i=>({templateId:'classic-ivory',title:titles[i],sections:[]});
const dto=i=>({id:ids[i],version:1,draft:draft(i)});
const publication=i=>({state:'live',entitled:true,publicId:guest[i].split('/')[2],publicPath:guest[i],url:guest[i],liveGeneration:1,pending:null,qrAvailable:true});
const captureDir=process.env.CUSTOMER_PUBLICATION_CAPTURE_DIR;
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};

async function fixture(t) {
  assert.ok(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,'Use existing designated Chromium');
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  t.after(()=>context.close());
  const page=await context.newPage(),requests=[],writes=[],outside=[],pageErrors=[];
  let failure=null,held=null,publicationOverride=null;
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
          return reply(i===0&&publicationOverride ? publicationOverride : publication(i));
        }
      }
      return reply({error:'not_found'},404);
    }
    // No guest link, QR, media, font or external request is followed.
    if(p!=='/app/'&&!['/app/formal-invitation-editor.js','/app/design-copy.js','/app/customer-planning.js','/app/customer-registration-drafts.js','/app/customer-registration-presentation.js','/app/customer-hosting-presentation.js','/app/customer-payment-presentation.js'].includes(p)&&!/^\/app\/studio\.(?:js|css)$/.test(p)&&!/^\/_astro\/[a-zA-Z0-9_.-]+\.(?:js|css)$/.test(p))return route.abort();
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
    href:await (await last.isVisible()?last:current).getAttribute('href')
  });
  return {page,current,last,qr,publish,check,status,error,checkAgain,snapshot,requests,writes,outside,pageErrors,
    override:value=>{publicationOverride=value},fail:value=>{failure=value},hold:()=>{const h={started:deferred(),release:deferred()};held=h;return h}};
}
const known=(i=0)=>({current:true,lastKnown:false,qr:true,republish:true,status:'',error:'',href:origin+guest[i]});
const heldExpected={current:false,lastKnown:true,qr:false,republish:false,
  status:'The current publishing status is not confirmed. Check it again before sharing or retrying.',
  error:'Publishing status is still unavailable. Check again before sharing or retrying.',href:origin+guest[0]};

test('explicit failed publication readback holds prior live link as last known until a fresh successful GET',{timeout:90000},async t=>{
  const f=await fixture(t),observations=[];
  assert.deepEqual(await f.snapshot(),known());
  const start=f.requests.filter(p=>p.endsWith('/publication')).length;
  for(const failure of [409,503,'network','malformed']){
    f.fail(failure);
    await f.checkAgain();
    const observed=await f.snapshot();observations.push(observed);
    t.diagnostic(JSON.stringify({failure,observed}));
    if(captureDir&&failure===409){
      await f.check.scrollIntoViewIfNeeded();
      await f.page.screenshot({path:resolve(captureDir,'failed-409.png')});
    }
    f.fail(null);
    await f.checkAgain();
    assert.deepEqual(await f.snapshot(),known());
  }
  assert.equal(f.requests.filter(p=>p.endsWith('/publication')).length-start,8);
  if(captureDir)await f.page.screenshot({path:resolve(captureDir,'confirmed-again.png')});
  // Authentication/not-found behavior is unchanged by this ordinary readback
  // correction; do not infer denial, disappearance or publication from failure.
  for(const [code,message] of [[401,'Sign in again to continue.'],[403,'This action isn’t available for your account. Check whether your email is verified.'],[404,'']]){
    f.fail(code);await f.checkAgain();
    assert.deepEqual(await f.snapshot(),{...known(),error:message});
    f.fail(null);await f.checkAgain();
  }
  assert.deepEqual(f.writes,[]);assert.deepEqual(f.outside,[]);assert.deepEqual(f.pageErrors,[]);
  assert.deepEqual(observations,Array(4).fill(heldExpected));
});

test('late failed read for prior selection does not change a newly confirmed fictional invitation',{timeout:45000},async t=>{
  const f=await fixture(t),h=f.hold();
  await f.check.click();
  await h.started.promise;
  // Changing selection is an existing GET-only invitation list action.
  // Existing invitation object fence must prevent the held earlier read from
  // arming uncertainty or changing the new editor's confirmed link.
  try {
    await f.page.getByRole('button',{name:titles[1],exact:true}).click();
    await expect(f.current).toHaveAttribute('href',origin+guest[1]);
  } finally {h.release.resolve();}
  await expect(f.check).toBeEnabled();
  assert.deepEqual(await f.snapshot(),known(1));
  assert.deepEqual(f.writes,[]);assert.deepEqual(f.outside,[]);assert.deepEqual(f.pageErrors,[]);
});

test('manual link controls hold queued withdrawal and malformed or elapsed status without asserting new access',{timeout:90000},async t=>{
 const f=await fixture(t),copy=f.page.locator('#publication-link [data-action=copy]'),viewOnly=f.page.getByRole('link',{name:'Open current guest link (view only)'});
 await expect(copy).toHaveCount(1);
 f.override({...publication(0),pending:{generation:2,kind:'tombstone',work_state:'queued'}});
 await f.checkAgain();
 await expect(viewOnly).toHaveAttribute('href',origin+guest[0]);
 await expect(f.status).toContainText('take the invitation offline is pending');
 await expect(f.page.locator('#publication-link')).toContainText('Do not share this link');
 await expect(copy).toHaveCount(0);await expect(f.qr).toHaveCount(0);
 for(const value of [{...publication(0),url:'/app/'},{...publication(0),state:'expired'},{...publication(0),hostingExpiresAt:Date.now()-1}]){
  f.override(value);await f.checkAgain();
  await expect(f.current).toHaveCount(0);await expect(viewOnly).toHaveCount(0);await expect(copy).toHaveCount(0);await expect(f.qr).toHaveCount(0);
  await expect(f.status).toContainText('not confirmed');
 }
 f.override(publication(0));await f.checkAgain();await expect(f.current).toHaveAttribute('href',origin+guest[0]);await expect(copy).toHaveCount(1);
 f.fail(503);await f.checkAgain();await expect(f.last).toHaveAttribute('href',origin+guest[0]);await expect(copy).toHaveCount(0);await expect(f.qr).toHaveCount(0);
 f.fail(null);
 await f.page.getByRole('button',{name:titles[1],exact:true}).click();
 await expect(f.current).toHaveAttribute('href',origin+guest[1]);await expect(copy).toHaveCount(1);
 assert.deepEqual(f.writes,[]);assert.deepEqual(f.outside,[]);assert.deepEqual(f.pageErrors,[]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium,expect} from '@playwright/test';

// Current compiled Customer app; all session/publication reads intercepted
// synthetic DTOs. No actual native server/user, guest navigation, media or mutation.
const dist=resolve(process.env.CUSTOMER_PUBLICATION_STATIC_DIST);
const origin='http://fixture.invalid';
const ids=['fictional-invitation-one','fictional-invitation-two','fictional-invitation-three'];
const titles=['Fictional invitation one','Fictional invitation two','Fictional other account invitation'];
const publicIds=['fictional-guest-one','fictional-guest-two','fictional-guest-three'];
const path=i=>'/api/invitations/'+ids[i],pub=i=>path(i)+'/publication';
const guest=i=>'/i/'+publicIds[i]+'/';
const users=[{id:'fictional-owner-one',name:'Fictional host',email:'one@example.invalid',emailVerified:true},{id:'fictional-owner-two',name:'Fictional other host',email:'two@example.invalid',emailVerified:true}];
const dto=i=>({id:ids[i],version:1,draft:{templateId:'classic-ivory',title:titles[i],sections:[]}});
const live=i=>({state:'live',entitled:true,publicId:publicIds[i],publicPath:guest(i),url:guest(i),liveGeneration:1,pending:null,qrAvailable:true});
const withdrawal=i=>({...live(i),pending:{kind:'tombstone',work_state:'queued',generation:2}});
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};

async function fixture(t){
  assert.ok(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,'Exact existing Chromium required');
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});t.after(()=>context.close());
  const page=await context.newPage(),reads=[],writes=[],outside=[],unexpected=[],pageErrors=[];
  let owner=0,hold=null,latest=null;
  page.on('pageerror',e=>pageErrors.push(e.message));
  await context.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url()),p=u.pathname,method=req.method();
    if(u.origin!==origin){outside.push(u.origin);return route.abort();}
    if(method!=='GET'){writes.push({p,method});return route.abort();}
    if(['image','media','font'].includes(req.resourceType())||/^\/(art|brand|music|audio)\//.test(p))return route.abort();
    if(p.startsWith('/api/')){
      const reply=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
      if(p==='/api/auth/capabilities')return reply({google:false,password:true});
      if(p==='/api/auth/get-session')return reply({user:users[owner],session:{}});
      if(p==='/api/templates')return reply({templates:[{id:'classic-ivory',name:'Classic Ivory'}],checkoutEnabled:false});
      const owned=owner===0?[0,1]:[2];
      if(p==='/api/invitations'){assert.equal(req.headers()['x-invitation-context'],encodeURIComponent(users[owner].id));return reply({ownerId:users[owner].id,invitations:owned.map(dto),pageCursor:null,nextCursor:null});}
      for(const i of owned){
        if(p===path(i))return reply(dto(i));
        if(p===path(i)+'/previews')return reply({previews:[]});
        if(p===path(i)+'/orders')return reply({order:null});
        if(p===pub(i)){
          const h=hold;
          if(h?.i===i){hold=null;reads.push({i,receipt:'held'});h.started.resolve();await h.release.promise;try{return await reply(h.receipt);}finally{h.finished.resolve();}}
          const data=latest?.i===i?latest.receipt:live(i);reads.push({i,receipt:data.pending?.kind??'live'});return reply(data);
        }
      }
      return reply({error:'not_found'},404);
    }
    if(p.startsWith('/i/')||p.includes('/qr')){unexpected.push(p);return route.abort();}
    // Only exact ordinary compiled HTML/current JS/CSS; no media bytes read.
    if(p!=='/app/'&&!/^\/app\/(?:studio\.(?:js|css)|formal-invitation-editor\.js|design-copy\.js|customer-(?:planning|registration-drafts|registration-presentation)\.js)$/.test(p)&&!/^\/_astro\/[a-zA-Z0-9_.-]+\.(?:js|css)$/.test(p))return route.abort();
    const file=resolve(dist,'.'+(p==='/app/'?'/app/index.html':p));assert.ok(file.startsWith(dist+sep));
    try{return await route.fulfill({contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html',body:await readFile(file)});}
    catch{return route.abort();}
  });
  const current=page.getByRole('link',{name:'Open permanent invitation'});
  const copy=page.locator('#publication-link').getByRole('button',{name:'Copy link',exact:true});
  const qr=page.getByRole('link',{name:'Download invitation QR'}),republish=page.getByRole('button',{name:'Republish saved changes'});
  const check=page.getByRole('button',{name:'Check publishing status'}),status=page.locator('#publication-status');
  const title=page.locator('#draft-form [name=title]');
  await page.goto(origin+'/app/?invitation='+ids[0]);
  await expect(title).toHaveValue(titles[0]);await expect(current).toHaveAttribute('href',origin+guest(0));await expect(copy).toBeVisible();await expect(qr).toBeVisible();
  function holdRead(i,receipt){assert.equal(hold,null);const h={i,receipt,started:deferred(),release:deferred(),finished:deferred()};hold=h;t.after(()=>h.release.resolve());return h;}
  async function release(h){const response=page.waitForResponse(r=>new URL(r.url()).pathname===pub(h.i)&&r.request().method()==='GET');h.release.resolve();await h.finished.promise;await (await response).finished();await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));}
  const audit=()=>{assert.deepEqual(writes,[]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(pageErrors,[]);};
  return {page,reads,current,copy,qr,republish,check,status,title,holdRead,release,audit,setLatest:(i,receipt)=>{latest={i,receipt}},switchOwner:()=>{owner=1}};
}

test('same selected invitation: older automatic live receipt cannot overwrite later explicit withdrawal read',{timeout:60000},async t=>{
  const f=await fixture(t),h=f.holdRead(1,live(1));
  await f.page.getByRole('button',{name:titles[1],exact:true}).click();
  await h.started.promise;await expect(f.title).toHaveValue(titles[1]);await expect(f.check).toBeVisible();
  f.setLatest(1,withdrawal(1));
  const newer=f.page.waitForResponse(r=>new URL(r.url()).pathname===pub(1)&&r.request().method()==='GET');
  await f.check.click();assert.equal((await newer).status(),200);
  const withdrawalView=f.page.getByRole('link',{name:'Open current guest link (view only)',exact:true});
  await expect(withdrawalView).toHaveAttribute('href',origin+guest(1));
  await expect(f.status).toHaveText('Your request to take the invitation offline is pending.');
  await expect(f.current).toBeHidden();await expect(f.copy).toBeHidden();await expect(f.qr).toBeHidden();await expect(f.republish).toBeHidden();
  const currentSharingPresentation={link:await withdrawalView.isVisible(),copy:await f.copy.isVisible()};
  assert.deepEqual(f.reads.filter(r=>r.i===1).map(r=>r.receipt),['held','tombstone']);
  await f.release(h);
  t.diagnostic(JSON.stringify({afterOldReceipt:{status:await f.status.textContent(),link:await withdrawalView.isVisible(),copy:await f.copy.isVisible(),qr:await f.qr.isVisible(),republish:await f.republish.isVisible()},reads:f.reads}));
  f.audit();
  await expect(f.title).toHaveValue(titles[1]);await expect(withdrawalView).toHaveAttribute('href',origin+guest(1));await expect(f.status).toHaveText('Your request to take the invitation offline is pending.');
  assert.deepEqual({link:await withdrawalView.isVisible(),copy:await f.copy.isVisible()},currentSharingPresentation);
  await expect(f.current).toBeHidden();await expect(f.copy).toBeHidden();await expect(f.qr).toBeHidden();await expect(f.republish).toBeHidden();
  f.audit();
});

test('old account successful publication receipt cannot repaint newly selected current account',{timeout:60000},async t=>{
  const f=await fixture(t),h=f.holdRead(0,live(0));
  await f.check.click();await h.started.promise;
  f.switchOwner();await f.page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await f.page.getByRole('button',{name:titles[2],exact:true}).click();
  await expect(f.title).toHaveValue(titles[2]);await expect(f.current).toHaveAttribute('href',origin+guest(2));
  await f.release(h);
  await expect(f.title).toHaveValue(titles[2]);await expect(f.current).toHaveAttribute('href',origin+guest(2));await expect(f.copy).toBeVisible();await expect(f.qr).toBeVisible();
  f.audit();
});

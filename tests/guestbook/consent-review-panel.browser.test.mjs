// Existing guestbook panel, fictional response adapter only. No actual guest
// endpoint, Worker, DB, identity, policy write, submission or publication.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { expect } from '@playwright/test';

const origin='http://127.0.0.1:4322';
const shell='/fictional-panel';
const adapter='/fictional-guestbook';
const files=new Map([
  ['/src/lib/guestbook/panel.mjs','text/javascript'],
  ['/src/lib/guestbook/locales.mjs','text/javascript'],
  ['/workers/shared/locales.mjs','text/javascript'],
  ['/src/styles/guestbook/panel.css','text/css'],
]);
const read=path=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');
const notices={
  a:{version:1,noticeRef:'a'.repeat(64),consent:'Fictional notice A: select consent to send these sample wishes for host review.'},
  b:{version:2,noticeRef:'b'.repeat(64),consent:'Fictional notice B: review this different sample notice before choosing consent again.'}
};

test('Guestbook fictional panel requires deliberate current consent and does not present pending wishes as approved',{timeout:60_000},async t=>{
  assert.ok(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,'Use existing designated Chromium');
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
  t.after(()=>context.close());
  const page=await context.newPage(),outside=[],unexpected=[],errors=[],reads=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));
  // The descriptor switch below changes only the mock response. It is neither
  // an authorization decision, a real policy writer nor an actual withdrawal.
  let current=notices.a,acceptedMock=0;
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!==origin){outside.push(url.origin);return route.abort();}
    if(req.method()==='GET'&&url.pathname===shell)return route.fulfill({contentType:'text/html',body:
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="icon" href="data:,"><link rel="stylesheet" href="/src/styles/guestbook/panel.css"><main><section id="panel"></section></main><script type="module">import {mountGuestbook} from "/src/lib/guestbook/panel.mjs";mountGuestbook(document.querySelector("#panel"),{endpoint:"/fictional-guestbook",locale:"en",subscribe:()=>()=>{}})</script></html>'});
    if(req.method()==='GET'&&files.has(url.pathname))return route.fulfill({contentType:files.get(url.pathname),body:read(url.pathname.slice(1))});
    if(url.pathname!==adapter){unexpected.push(req.method()+' '+url.pathname);return route.abort();}
    if(req.method()==='GET'){
      reads.push(current.noticeRef);
      return route.fulfill({json:{...current,max:180,items:[],next:null}});
    }
    if(req.method()==='POST'){
      const body=req.postDataJSON();posts.push(body);
      if(body.noticeRef!==current.noticeRef||body.version!==current.version)
        return route.fulfill({status:409,json:{}});
      if(body.consent!==true||!body.body){unexpected.push('unexpected mock submission');return route.fulfill({status:400,json:{}});}
      acceptedMock++;
      return route.fulfill({status:202,json:{received:true}});
    }
    unexpected.push(req.method()+' '+url.pathname);return route.abort();
  });
  await page.goto(origin+shell);
  const field=page.getByRole('textbox',{name:'Your message'});
  const checkbox=page.getByRole('checkbox');
  const send=page.getByRole('button',{name:'Send wishes',exact:true});
  const status=page.getByRole('status');
  await expect(page.getByRole('heading',{name:'Guestbook',exact:true})).toBeVisible();
  await expect(page.getByText('Share your wishes. Only messages approved by the host will appear here.',{exact:true})).toBeVisible();
  await expect(page.getByText(notices.a.consent,{exact:true})).toBeVisible();
  await expect(field).toBeVisible();await expect(checkbox).not.toBeChecked();
  // Existing mount refresh + pageshow may both read the initial same notice.
  const initialReads=[...reads];
  assert.ok(initialReads.length>=1&&initialReads.length<=2&&initialReads.every(ref=>ref===notices.a.noticeRef));
  t.diagnostic('Initial same-notice mock readiness reads: '+initialReads.length);
  const unsent='Fictional unsent wishes';
  await field.fill(unsent);
  await checkbox.check();await expect(checkbox).toBeChecked();
  await checkbox.uncheck();await expect(checkbox).not.toBeChecked();
  // Choosing to withdraw *before* sending leaves the text editable; no POST.
  await send.click();
  await expect(status).toHaveText('Enter a message within the limit and confirm consent.');
  await expect(checkbox).toBeFocused();await expect(field).toHaveValue(unsent);
  assert.deepEqual(reads,initialReads);assert.deepEqual(posts,[]);assert.equal(acceptedMock,0);
  await checkbox.check();
  current=notices.b;
  await send.click(); // A deliberate old-notice request receives a fictional 409.
  await expect(status).toHaveText('Changed since opening. Review again.');
  await expect(page.getByText(notices.b.consent,{exact:true})).toBeVisible();
  await expect(page.getByText(notices.a.consent,{exact:true})).toHaveCount(0);
  await expect(field).toHaveValue('');await expect(checkbox).not.toBeChecked();
  assert.equal(posts.length,1);assert.equal(acceptedMock,0);
  const [old]=posts;
  assert.match(old.key,/^[0-9a-f-]{36}$/);
  assert.deepEqual(old,{body:unsent,key:old.key,consent:true,version:1,noticeRef:notices.a.noticeRef});
  assert.deepEqual(reads,[...initialReads,notices.b.noticeRef]);
  const revised='Fictional revised wishes for review';
  await field.fill(revised);await send.click(); // Current notice must be checked afresh.
  await expect(status).toHaveText('Enter a message within the limit and confirm consent.');
  await expect(field).toHaveValue(revised);await expect(checkbox).toBeFocused();
  assert.equal(posts.length,1);assert.equal(acceptedMock,0);
  await checkbox.check();await checkbox.press('Tab');await expect(send).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(status).toHaveText('Message received for review.');
  await expect(field).toHaveValue('');await expect(checkbox).not.toBeChecked();
  await expect(page.getByText('No messages yet',{exact:true})).toBeVisible();
  await expect(page.getByText(revised,{exact:true})).toHaveCount(0);
  await expect(page.getByRole('article')).toHaveCount(0);
  assert.equal(posts.length,2);assert.equal(acceptedMock,1);
  const fresh=posts[1];assert.match(fresh.key,/^[0-9a-f-]{36}$/);assert.notEqual(fresh.key,old.key);
  assert.deepEqual(fresh,{body:revised,key:fresh.key,consent:true,version:2,noticeRef:notices.b.noticeRef});
  assert.deepEqual(reads,[...initialReads,notices.b.noticeRef,notices.b.noticeRef]);
  assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
  t.diagnostic('Existing panel, mocked notices only: pre-send unchecked consent retains text/no POST; stale notice clears draft/consent; explicit fresh consent shows received for review, no approved message.');
});

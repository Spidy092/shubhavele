import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { fixture, read } from "./harness.mjs";
import { copy } from "../../src/lib/guestbook/locales.mjs";

test("mounted local guestbook requires fresh explicit consent against the genuine route and D1", { timeout: 60000 }, async t => {
  const { origin, call, db } = await fixture(t);
  const owner = "/api/invitations/a/guestbook", guest = "/i/card-a/guestbook";
  const pagePath = "/fixture-guestbook-consent";
  const modules = [
    "/src/lib/guestbook/mount.mjs", "/src/lib/guestbook/panel.mjs",
    "/src/lib/guestbook/locales.mjs", "/workers/shared/locales.mjs",
    "/src/styles/guestbook/panel.css",
  ];
  const { text } = copy("en");
  const rows = async () => (await db.prepare("SELECT site,generation,revision,policy,body,state FROM gb_messages ORDER BY seq").all()).results;
  const baseline = await rows();
  assert.deepEqual(baseline, []);
  // Existing local fixture's fictional owner explicitly enables the private rehearsal book.
  assert.equal((await call(owner, { enabled:true, generation:1, version:0, key:crypto.randomUUID() })).status, 200);
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    headless:true, args:["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const reads=[], posts=[], unexpected=[], errors=[];
  try {
    const page=await browser.newPage();
    page.setDefaultTimeout(15000);
    page.on("pageerror", error => errors.push(error.message));
    await page.context().addCookies([{url:origin,name:"pass",value:"yes"}]);
    await page.route("**/*", async route => {
      const req=route.request(), url=new URL(req.url());
      if(url.origin!==origin){unexpected.push(req.url());return route.abort();}
      if(req.method()==="GET"&&url.pathname===pagePath)
        return route.fulfill({contentType:"text/html",body:`<!doctype html><html lang="en"><meta charset="utf-8"><link rel="icon" href="data:,"><link rel="stylesheet" href="/src/styles/guestbook/panel.css"><main></main><script type="module">import {mountInvitationGuestbook} from "/src/lib/guestbook/mount.mjs";mountInvitationGuestbook(document.querySelector("main"),{view:"guest",id:"card-a",locale:"en",subscribe:()=>()=>{}});</script></html>`});
      if(req.method()==="GET"&&modules.includes(url.pathname))
        return route.fulfill({contentType:url.pathname.endsWith(".css")?"text/css":"text/javascript",body:read(url.pathname.slice(1))});
      if(url.pathname===guest&&["GET","POST"].includes(req.method())){
        const response=await route.fetch({maxRedirects:0});
        if(req.method()==="GET") reads.push({ status:response.status(), ...(await response.json()) });
        else posts.push({ status:response.status(), data:JSON.parse(req.postData()) });
        return route.fulfill({response});
      }
      unexpected.push(req.method()+" "+url.pathname);return route.abort();
    });
    const status=page.getByRole("status");
    const field=page.getByRole("textbox",{name:text.label});
    const box=page.getByRole("checkbox");
    const send=page.getByRole("button",{name:text.send,exact:true});
    const wish="Fictional current-consent rehearsal wish";
    await page.goto(origin+pagePath);
    await page.getByText(text.empty,{exact:true}).waitFor();
    // Initial mount and pageshow can both request the identical current notice.
    const initialReads=reads.length;
    assert.ok(initialReads>=1&&initialReads<=2);
    const old=reads.at(-1);
    for(const initial of reads)assert.deepEqual(initial,old);
    assert.deepEqual(posts,[]);
    assert.deepEqual(await rows(),baseline);
    assert.equal(old.status,200);
    assert.match(old.noticeRef,/^[a-f0-9]{64}$/);
    assert.equal(old.version,1);
    assert.equal(await box.isChecked(),false);
    await field.fill(wish);
    await box.check();
    await box.uncheck();
    await send.click();
    await page.getByText(text.invalid,{exact:true}).waitFor();
    assert.equal(await status.textContent(),text.invalid);
    assert.deepEqual(posts,[]);
    assert.deepEqual(await rows(),baseline);

    await box.check();
    // Inert local fixture revision changes between display and submit.
    // Same version, generation and policy: only the synthetic revision differs.
    // No actual publication, policy editor, owner change or production path.
    await db.batch([
      db.prepare("UPDATE publication_live SET revision_id='r2' WHERE invitation_id='a'"),
      db.prepare("UPDATE gb_books SET revision='r2' WHERE site='a'"),
    ]);
    await send.click();
    await page.getByText(text.stale,{exact:true}).waitFor();
    assert.equal(await status.textContent(),text.stale);
    await page.getByText(text.empty,{exact:true}).waitFor();
    assert.equal(posts.length,1);
    assert.equal(posts[0].status,409);
    assert.equal(posts[0].data.version,old.version);
    assert.equal(posts[0].data.noticeRef,old.noticeRef);
    assert.equal(posts[0].data.consent,true);
    assert.equal(reads.length,initialReads+1);
    const fresh=reads.at(-1);
    assert.equal(fresh.status,200);
    assert.equal(fresh.version,old.version);
    assert.notEqual(fresh.noticeRef,old.noticeRef);
    assert.equal(fresh.consent,old.consent);
    assert.equal(await box.isChecked(),false);
    assert.equal(await field.inputValue(),"");
    assert.deepEqual(await rows(),baseline);

    await field.fill(wish);
    await send.click();
    await page.getByText(text.invalid,{exact:true}).waitFor();
    assert.equal(await status.textContent(),text.invalid);
    assert.equal(posts.length,1);
    assert.deepEqual(await rows(),baseline);
    await box.check();
    await send.click();
    await page.getByText(text.received,{exact:true}).waitFor();
    assert.equal(await status.textContent(),text.received);
    await page.getByText(text.empty,{exact:true}).waitFor();
    assert.equal(posts.length,2);
    assert.equal(posts[1].status,202);
    assert.equal(posts[1].data.noticeRef,fresh.noticeRef);
    assert.equal(posts[1].data.consent,true);
    assert.notEqual(posts[1].data.key,posts[0].data.key);
    assert.deepEqual(await rows(),[{site:"a",generation:1,revision:"r2",policy:"DEMO-01",body:wish,state:"pending"}]);
    assert.deepEqual(reads.at(-1).items,[]);
    assert.equal(await page.getByText(wish,{exact:true}).count(),0);
    assert.equal(await box.isChecked(),false);
    assert.equal(await field.inputValue(),"");
    assert.deepEqual(unexpected,[]);
    assert.deepEqual(errors,[]);
    t.diagnostic("Actual mounted panel + local Miniflare route and D1; stale notice 409, fresh deliberate consent 202, one pending synthetic row.");
  } finally {
    await browser.close();
  }
});

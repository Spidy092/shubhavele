import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { fixture, read } from "./harness.mjs";
import { copy } from "../../src/lib/guestbook/locales.mjs";

test("two local owner views resolve stale approval after rejection without exposing rejected text", {timeout:60000}, async t=>{
  const { origin, call, db }=await fixture(t);
  const owner="/api/invitations/a/guestbook", guest="/i/card-a/guestbook";
  const fixturePath="/fixture-guestbook-owner-moderation";
  const {text}=copy("en");
  const wish="Fictional pending moderation conflict message";
  const messages=async()=> (await db.prepare("SELECT id,site,state,version,body FROM gb_messages ORDER BY seq").all()).results;
  const events=async()=> (await db.prepare("SELECT site,message,actor,prior,state FROM gb_events ORDER BY seq").all()).results;
  assert.deepEqual(await messages(),[]);
  assert.deepEqual(await events(),[]);
  // Existing isolated owner/synthetic guest fixture, not actual publication or guest.
  assert.equal((await call(owner,{enabled:true,generation:1,version:0,key:crypto.randomUUID()})).status,200);
  const notice=await call(guest);
  assert.equal((await call(guest,{body:wish,consent:true,version:notice.version,noticeRef:notice.noticeRef,key:crypto.randomUUID()})).status,202);
  const [pending]=await messages();
  assert.deepEqual(pending,{id:pending.id,site:"a",state:"pending",version:1,body:wish});
  assert.deepEqual(await events(),[{site:"a",message:pending.id,actor:null,prior:null,state:"pending"}]);
  const modules=[
    "/src/lib/guestbook/mount.mjs","/src/lib/guestbook/panel.mjs",
    "/src/lib/guestbook/locales.mjs","/workers/shared/locales.mjs",
    "/src/styles/guestbook/panel.css",
  ];
  const launch=()=>chromium.launch({
    executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    headless:true,args:["--no-sandbox","--disable-dev-shm-usage"],
  });
  const browsers=[];
  const unexpected=[],errors=[];
  async function view(){
    // Separate browser processes prevent visibility-triggered refresh between views.
    const browser=await launch();browsers.push(browser);
    const context=await browser.newContext();
    await context.addCookies([{url:origin,name:"pass",value:"yes"}]);
    const page=await context.newPage();
    page.setDefaultTimeout(15000);
    page.on("pageerror",e=>errors.push(e.message));
    const reads=[],posts=[];
    await page.route("**/*",async route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.origin!==origin){unexpected.push(req.url());return route.abort();}
      if(req.method()==="GET"&&url.pathname===fixturePath)
        return route.fulfill({contentType:"text/html",body:`<!doctype html><html lang="en"><meta charset="utf-8"><link rel="icon" href="data:,"><link rel="stylesheet" href="/src/styles/guestbook/panel.css"><main></main><script type="module">import {mountInvitationGuestbook} from "/src/lib/guestbook/mount.mjs";mountInvitationGuestbook(document.querySelector("main"),{view:"owner",id:"a",account:"user-a",invitation:"Fictional local invitation",locale:"en",subscribe:()=>()=>{}});</script></html>`});
      if(req.method()==="GET"&&modules.includes(url.pathname))
        return route.fulfill({contentType:url.pathname.endsWith(".css")?"text/css":"text/javascript",body:read(url.pathname.slice(1))});
      if(url.pathname===owner&&["GET","POST"].includes(req.method())){
        const response=await route.fetch({maxRedirects:0});
        const header=(await req.allHeaders())["x-invitation-context"];
        if(req.method()==="GET")reads.push({status:response.status(),state:url.searchParams.get("state"),header,data:await response.json()});
        else posts.push({status:response.status(),header,data:JSON.parse(req.postData())});
        return route.fulfill({response});
      }
      unexpected.push(req.method()+" "+url.pathname);return route.abort();
    });
    await page.goto(origin+fixturePath);
    await page.getByText(wish,{exact:true}).waitFor();
    assert.ok(reads.length>=1&&reads.length<=2);
    for(const r of reads){
      assert.equal(r.status,200);assert.equal(r.state,"pending");assert.equal(r.header,"user-a");
      assert.equal(r.data.items.length,1);
      assert.equal(r.data.items[0].id,pending.id);
      assert.equal(r.data.items[0].version,1);
      assert.equal(r.data.items[0].state,"pending");
      assert.equal(r.data.items[0].body,wish);
    }
    assert.deepEqual(posts,[]);
    return {context,page,reads,posts};
  }
  try{
    const first=await view(), stale=await view();
    const countFirst=first.reads.length, countStale=stale.reads.length;
    // Two actual independent pages hold the exact same previously read pending version.
    first.page.once("dialog",dialog=>dialog.accept());
    await first.page.getByRole("button",{name:text.reject,exact:true}).click();
    await first.page.getByText(text.saved,{exact:true}).waitFor();
    await first.page.getByText(text.empty,{exact:true}).waitFor();
    assert.equal(first.reads.length,countFirst+1);
    assert.deepEqual(first.reads.at(-1).data.items,[]);
    assert.equal(first.posts.length,1);
    assert.equal(first.posts[0].status,200);
    assert.equal(first.posts[0].header,"user-a");
    assert.equal(first.posts[0].data.state,"rejected");
    assert.equal(first.posts[0].data.id,pending.id);
    assert.equal(first.posts[0].data.expected,1);
    const rejected={...pending,state:"rejected",version:2,body:null};
    assert.deepEqual(await messages(),[rejected]);
    const expectedEvents=[
      {site:"a",message:pending.id,actor:null,prior:null,state:"pending"},
      {site:"a",message:pending.id,actor:"user-a",prior:"pending",state:"rejected"},
    ];
    assert.deepEqual(await events(),expectedEvents);
    // The unrelated page has not been refreshed or edited; it attempts its stale action.
    assert.equal(await stale.page.getByText(wish,{exact:true}).count(),1);
    await stale.page.getByRole("button",{name:text.approve,exact:true}).click();
    await stale.page.getByText(text.stale,{exact:true}).waitFor();
    await stale.page.getByText(text.empty,{exact:true}).waitFor();
    assert.equal(stale.reads.length,countStale+1);
    assert.deepEqual(stale.reads.at(-1).data.items,[]);
    assert.equal(stale.posts.length,1);
    assert.equal(stale.posts[0].status,409);
    assert.equal(stale.posts[0].header,"user-a");
    assert.equal(stale.posts[0].data.state,"approved");
    assert.equal(stale.posts[0].data.id,pending.id);
    assert.equal(stale.posts[0].data.expected,1);
    assert.deepEqual(await messages(),[rejected]);
    assert.deepEqual(await events(),expectedEvents);

    for(const v of [first,stale]){
      await v.page.getByRole("button",{name:text.history,exact:true}).click();
      const article=v.page.getByRole("article");
      await article.waitFor();
      assert.equal(await article.count(),1);
      assert.match(await article.textContent(),/Rejected/);
      assert.equal(await v.page.getByText(wish,{exact:true}).count(),0);
      assert.equal(await article.locator("p").count(),0);
      for(const label of [text.approve,text.reject,text.remove])assert.equal(await article.getByRole("button",{name:label,exact:true}).count(),0);
      const history=v.reads.at(-1);
      assert.equal(history.status,200);assert.equal(history.state,"history");
      assert.deepEqual(history.data.items.map(({id,state,version,body})=>({id,state,version,body})),[{id:pending.id,state:"rejected",version:2,body:null}]);
      assert.equal(v.posts.length,1);
    }
    const publicView=await call(guest);
    assert.equal(publicView.status,200);
    assert.deepEqual(publicView.items,[]);
    assert.deepEqual(await messages(),[rejected]);
    assert.deepEqual(await events(),expectedEvents);
    assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
    t.diagnostic("Two mounted local owner views; reject 200, stale approve 409, history metadata only, one moderation event; no approved guest text.");
  }finally{
    await Promise.all(browsers.map(browser=>browser.close()));
  }
});

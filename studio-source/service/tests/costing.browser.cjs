const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { test } = require("node:test");
const { Miniflare, convertV4MiniflareOptions } = require("miniflare");
const { chromium } = require("playwright");

const svc=path.resolve(__dirname,".."), name="costing-fixture";
const account="fixture-costing-owner",member="fixture-costing-member",foreign="fixture-other-owner";
const studio="studio-costing",other="studio-other";
const label="ಕನ್ನಡ ವಿವಾಹ · Fixture wedding and family celebration studio";
const day=offset=>new Date(Date.now()+offset*86400000).toISOString().slice(0,16);
const target=process.env.STUDIO_COSTING_CAPTURE_DIR;

test("Event costing uses the authorized Studio calculation and recovers safely", {timeout:90000}, async()=>{
  let worker,browser;
  const errors=[];
  try{
    const modules=await Promise.all(["index.mjs","worker.mjs","costing-pilot.mjs","commercial-review.mjs","review.mjs","images.mjs","recipient.mjs","desk.mjs","owner-activation.mjs"].map(async p=>({
      type:"ESModule",path:p,contents:p==="index.mjs"?
        "import {createPhotoStudioWorker} from './worker.mjs';import {costingPilot} from './costing-pilot.mjs';export default createPhotoStudioWorker({costingPilot});":
        await fs.readFile(path.join(svc,p),"utf8")
    })));
    worker=new Miniflare(convertV4MiniflareOptions({host:"127.0.0.1",workers:[
      {name,compatibilityDate:"2026-12-01",modules,d1Databases:["DB"],r2Buckets:["PROOFS"],bindings:{STUDIO_COSTING:"enabled",AUTH_ORIGIN:"https://fixture.invalid"},outboundService:"offline",serviceBindings:{
        IDENTITY(req){
          const actor=req.headers.get("cookie")?.match(/(?:^|;\s*)synthetic=([^;]+)/)?.[1];
          return Response.json(actor&&actor!=="no-session"?{user:{id:actor,emailVerified:true},session:{userId:actor,expiresAt:new Date(Date.now()+3600000).toISOString()}}:null);
        }
      }},
      {name:"offline",compatibilityDate:"2026-12-01",modules:true,script:'export default {fetch(){return new Response("offline",{status:503})}}'}
    ]}));
    const db=await worker.getD1Database("DB",name);
    for(const file of ["0001_photo_studio.sql","0002_private_review.sql"]){
      const sql=await fs.readFile(path.join(svc,"migrations",file),"utf8");
      await db.batch(sql.replace(/^\s*--.*$/gm,"").split(/;[ \t]*(?:\r?\n|$)/).map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
    }
    const at=new Date().toISOString();
    for(const [id,owner,title] of [[studio,account,label],[other,foreign,"Other private fixture studio"]]){
      // Existing legacy purchased workspace fixture; no billing or public service.
      await db.prepare("INSERT INTO photo_verified_purchases VALUES(?,?,1)").bind("purchase-"+id,owner).run();
      await db.prepare("INSERT INTO photo_studios VALUES(?,?,?,?,?,?)").bind(id,title,"purchase-"+id,owner,"fixture-operator",at).run();
      await db.prepare("INSERT INTO photo_studio_memberships VALUES(?,?,1,?,?)").bind(id,owner,"fixture-operator",at).run();
    }
    await db.prepare("INSERT INTO photo_studio_memberships VALUES(?,?,1,?,?)").bind(studio,member,"fixture-operator",at).run();
    const origin=(await worker.ready).origin;
    browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:["--no-sandbox","--disable-dev-shm-usage","--renderer-process-limit=2"]});
    async function visit(actor,width=390){
      const context=await browser.newContext({viewport:{width,height:850}});
      await context.addCookies([{name:"synthetic",value:actor,url:origin}]);
      await context.route("**/brand/brand-symbol.webp",r=>r.fulfill({status:200,contentType:"image/webp",path:path.resolve(svc,"../../public/brand/brand-symbol.webp")}));
      const p=await context.newPage();p.setDefaultTimeout(8000);
      p.on("pageerror",e=>errors.push(e.message));
      await p.goto(origin+"/desk/costing/");return p;
    }
    const p=await visit(account);
    await p.locator("#workspace").waitFor();
    assert.equal(await p.locator("#workspace").inputValue(),studio);
    async function capture(page,prefix,widths){
      if(!target)return;
      await fs.mkdir(target,{recursive:true});
      for(const width of widths){
        await page.setViewportSize({width,height:850});await page.evaluate(()=>{document.activeElement?.blur();window.scrollTo(0,0)});
        await page.screenshot({path:path.join(target,prefix+"-"+width+".png"),fullPage:true});
        if(prefix==="estimated"){await page.locator("#summary-heading").scrollIntoViewIfNeeded();await page.screenshot({path:path.join(target,"result-viewport-"+width+".png")});}
      }
    }
    await capture(p,"blank",[320,360,390,768,1440]);
    await p.getByLabel("Currency code").fill("INR");
    await p.getByLabel("Rate sheet reference").fill("Synthetic input · rate revision 1");
    await p.getByLabel("Overage treatment").fill("Pause for owner approval; no spend");
    await p.getByLabel("Valid from (UTC)").fill(day(-1));
    await p.getByLabel("Valid until (UTC)").fill(day(1));
    for(const rate of await p.locator("#rates input[type=number]").all())await rate.fill("0");
    await p.getByLabel("Per concurrent gateway slot").fill("1000000");
    await p.getByLabel("Original storage per GB-month").fill("500000");
    await p.getByRole("button",{name:"Add event",exact:true}).click();
    for(const e of await p.locator("#events fieldset").all()){
      await e.getByLabel("Start (UTC)").fill(day(0));
      await e.getByLabel("End (UTC)").fill(day(1));
      for(const f of await e.locator("input[type=number]").all())await f.fill("1");
      await e.getByLabel("Original bytes per photo").fill("1000000000");
    }
    await p.getByRole("button",{name:"Calculate estimate",exact:true}).click();
    await p.getByRole("heading",{name:"Estimated total INR 3.000000"}).waitFor();
    await p.getByText("2 simultaneous gateway slots").waitFor();
    await capture(p,"estimated",[320,360,390,768,1440]);
    for(const width of [320,360,390,768,1440]){
      await p.setViewportSize({width,height:850});
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"overflow "+width);
      for(const control of [p.locator("#calculate"),p.locator("#add"),p.locator("#mode"),p.locator("#workspace")]){
        const box=await control.boundingBox();assert.ok(box&&box.height>=44&&box.x>=0&&box.x+box.width<=width+1,JSON.stringify({width,box}));
      }
    }
    const rate=p.locator('[name=gatewaySlots]'),original=p.locator('[name=originalGBMonth]');
    await p.getByRole("button",{name:"Enter currency units instead"}).click();
    assert.equal(await rate.inputValue(),"1.000000");assert.equal(await original.inputValue(),"0.500000");
    assert.equal(await p.getByRole("heading",{name:/Estimated total/}).count(),0);
    await p.getByRole("button",{name:"Calculate estimate",exact:true}).click();
    await p.getByRole("heading",{name:"Estimated total INR 3.000000"}).waitFor();
    await p.getByRole("button",{name:"Enter millionths instead"}).click();
    assert.equal(await rate.inputValue(),"1000000");assert.equal(await original.inputValue(),"500000");
    assert.equal(await p.getByRole("heading",{name:/Estimated total/}).count(),0);
    // Delayed valid response cannot reappear after an edit.
    let release,received,finished;
    const receivedPost=new Promise(resolve=>received=resolve);
    const hold=new Promise(resolve=>release=resolve);const delivered=new Promise(resolve=>finished=resolve);
    await p.route("**/api/costing/"+studio,async route=>{const r=await route.fetch();assert.equal(r.status(),200);received();await hold;await route.fulfill({response:r});finished();},{times:1});
    await p.getByRole("button",{name:"Calculate estimate",exact:true}).click();
    await receivedPost;await rate.fill("2000000");release();await delivered;
    await p.getByText("Inputs changed. Calculate estimate when ready.",{exact:true}).waitFor();
    assert.equal(await p.getByRole("heading",{name:/Estimated total/}).count(),0);
    // Actual transport failure retains inputs and never treats quote as spend.
    await p.route("**/api/costing/"+studio,r=>r.abort("failed"),{times:1});
    await p.getByRole("button",{name:"Calculate estimate",exact:true}).click();
    await p.getByText("Could not calculate. Check the connection and calculate again; your inputs are retained.",{exact:true}).waitFor();
    assert.equal(await rate.inputValue(),"2000000");
    assert.equal(await p.getByRole("heading",{name:/Estimated total/}).count(),0);
    await p.getByRole("button",{name:"Calculate estimate",exact:true}).click();
    await p.getByRole("heading",{name:"Estimated total INR 5.000000"}).waitFor();
    await p.getByLabel("Valid until (UTC)").fill(day(-2));await p.getByLabel("Valid from (UTC)").fill(day(-3));
    await p.getByRole("button",{name:"Calculate estimate",exact:true}).click();
    await p.getByText("Check the dated rate sheet",{exact:false}).first().waitFor();
    assert.equal(await rate.inputValue(),"2000000");
    assert.equal(await p.getByRole("heading",{name:/Estimated total/}).count(),0);
    await capture(p,"invalid",[390,1440]);
    await p.getByLabel("Valid from (UTC)").fill(day(-1));await p.getByLabel("Valid until (UTC)").fill(day(1));
    const m=await visit(member);
    await m.getByText("Event costing requires an active Studio owner workspace.",{exact:false}).waitFor();
    assert.equal(await m.locator("#planner").isVisible(),false);
    const denied=await m.evaluate(async ({studio,member})=>(await fetch("/api/costing/"+studio,{method:"POST",headers:{"Content-Type":"application/json","x-studio-context":member},body:"{}"})).status,{studio,member});
    assert.equal(denied,404);
    const f=await visit(foreign);
    await f.locator("#workspace").waitFor();
    assert.equal(await f.locator("#workspace").inputValue(),other);
    assert.equal(await f.locator("#workspace option").count(),2);
    const signedOut=await visit("no-session");
    await signedOut.getByRole("link",{name:"Sign in to your account"}).waitFor();
    assert.equal(await signedOut.locator("#planner").isVisible(),false);
    const changed=await visit(account);
    await changed.getByLabel("Currency code").fill("INR");
    await changed.context().addCookies([{name:"synthetic",value:foreign,url:origin}]);
    await changed.locator("#refresh").click();
    await changed.waitForFunction(id=>document.querySelector("#workspace").value===id&&!document.querySelector("#planner").hidden,other);
    assert.equal(await changed.getByLabel("Currency code").inputValue(),"");
    // Real D1 authorization revoked: no new estimate or stale form data.
    await db.prepare("UPDATE photo_studio_memberships SET active=0 WHERE studio_id=? AND subject=?").bind(studio,account).run();
    await p.getByRole("button",{name:"Calculate estimate",exact:true}).click();
    await p.getByText("Workspace access is no longer available. Refresh access.",{exact:true}).waitFor();
    assert.equal(await p.locator("#planner").isVisible(),false);
    assert.equal(await rate.inputValue(),"");
    await p.locator("#retry").click();
    await p.getByText("Event costing requires an active Studio owner workspace.",{exact:false}).waitFor();
    assert.deepEqual(errors,[]);

  }finally{await browser?.close();await worker?.dispose();}
});

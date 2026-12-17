import fs from "node:fs/promises";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { build } from "esbuild";
import { Miniflare,convertV4MiniflareOptions } from "miniflare";
import { chromium } from "@playwright/test";

const origin = "https://pilot.example.test";
const c = await build({stdin:{resolveDir:process.cwd(),contents:`
  import app from "./workers/owner-pilot/worker.mjs";
  import { env as fixtureEnv } from "cloudflare:workers";
  globalThis.fetch=async(input,init)=>{
    if(String(input)!=="https://api.resend.com/emails") throw new Error("Unexpected mock provider target");
    await fixtureEnv.CAPTURE_MAIL.put("message",init.body);
    return Response.json({id:"test-resend"});
  };
  export default { async fetch(req,env,ctx){
    const pending=[];
    const result=await app.fetch(req,env,{waitUntil(p){pending.push(p)}});
    await Promise.all(pending);
    return result;
  }};
`},bundle:true,write:false,platform:"browser",format:"esm",conditions:["workerd","worker","module"],external:["node:*","cloudflare:*"]});
const mf = new Miniflare(convertV4MiniflareOptions({workers:[{name:"owner-pilot",compatibilityDate:"2026-12-01",compatibilityFlags:["nodejs_compat"],
modules:[{type:"ESModule",path:"pilot.mjs",contents:c.outputFiles[0].text}],
bindings:{APP_ORIGIN:origin,APP_ENV:"staging",AUTH_ACCESS_MODE:"owner-pilot",AUTH_FROM:"verify@shubhavele.life",AUTH_PILOT_OWNER_EMAIL:"owner@example.test",AUTH_PILOT_BOOTSTRAP_TOKEN:"Fictional_Operator_Secret_Not_For_Live_use1",RESEND_API_KEY:"fixture-resend",BETTER_AUTH_SECRET:"fixture-session-signing-secret-over-32-chars-long",AUTH_EMAIL_OUTBOX_KEY:"fixture-separate-mail-secret-over-32-characters"},
assets:{routerConfig:{has_user_worker:true},directory:resolve("dist-owner-studio"),run_worker_first:["/","/api/*","/preview/*","/share-preview/*"],assetConfig:{html_handling:"force-trailing-slash",not_found_handling:"none"}},
d1Databases:["DB"],r2Buckets:["DRAFTS","PUBLISHED_HTML","PUBLIC_ASSETS","CAPTURE_MAIL"]}]}));
let browser;
try {
  const db=await mf.getD1Database("DB","owner-pilot");
  for(const name of (await fs.readdir("workers/application/migrations")).sort()){
    const sql=(await fs.readFile("workers/application/migrations/"+name,"utf8")).replace(/^\s*--.*$/gm,"");
    await db.batch(sql.split(";").map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
  }
  const fetch = (path, init) => mf.dispatchFetch(new URL(path,origin),{redirect:"manual",...init});

  const owner="owner@example.test", password="Fictional password for editor tests 214";
  const authBody={email:owner,password};
  const submit = (path,data,extra={}) => fetch(path,{method:"POST",headers:{origin,"content-type":"application/json","CF-Connecting-IP":"192.0.2.12",...extra},body:JSON.stringify(data)});
  const signup=await submit("/api/auth/sign-up/email",{...authBody,name:"Test studio owner"},{"x-shubhavele-owner-bootstrap":"Fictional_Operator_Secret_Not_For_Live_use1"});
  assert.equal(signup.status,200,await signup.text());
  const captured=await (await mf.getR2Bucket("CAPTURE_MAIL","owner-pilot")).get("message");
  const email=await captured.json();
  assert.deepEqual(email.to,[owner]);
  const verifyURL=email.text.split("\n").find(l=>l.startsWith(origin+"/api/auth/"));
  const verified=await fetch(verifyURL);
  assert.ok([200,301,302,303].includes(verified.status),await verified.text());
  const templates=(await (await fetch("/api/templates")).json()).templates;
  assert.equal(templates.length,28);

  browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]});
  const context=await browser.newContext({viewport:{width:390,height:900}});
  const page=await context.newPage();
  const errors=[], failures=[];
  context.on("page",p=>p.on("pageerror",e=>errors.push(e.message)));
  page.on("pageerror",e=>errors.push(e.message));
  await context.route("**/*",async route=>{
    const request=route.request();
    if(!request.url().startsWith(origin+"/")){failures.push("External: "+request.url());await route.abort();return;}
    const result=await mf.dispatchFetch(request.url(),{method:request.method(),redirect:"manual",headers:{...(await request.allHeaders()),"CF-Connecting-IP":"192.0.2.12"},body:request.postDataBuffer()});
    if(result.status>=400 && !request.url().endsWith("favicon.ico")) failures.push(result.status+" "+request.url());
    const setCookies=result.headers.getSetCookie();
    if(setCookies.length>0){
      for(const cookie of setCookies){
        const pair=cookie.split(";")[0];
        const index=pair.indexOf("=");
        if(index>0) await context.addCookies([{name:pair.slice(0,index),value:pair.slice(index+1),url:origin,secure:true,httpOnly:true,sameSite:"Lax"}]);
      }
    }
    await route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:Buffer.from(await result.arrayBuffer())});
  });
  await page.goto(origin+"/app/");
  await page.getByLabel("Email",{exact:true}).fill(owner);
  await page.getByLabel("Password",{exact:true}).fill(password);
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await page.getByRole("heading",{name:"Your invitations",exact:true}).waitFor();
  assert.equal(await page.locator('#template-select option[value]:not([value=""])').count(),templates.length);
  let n=0;
  for(const template of templates){
    const title="Synthetic studio proof "+(++n);
    await page.getByLabel("Invitation template").selectOption(template.id);
    const [draft]=await Promise.all([
      page.waitForResponse(r=>new URL(r.url()).pathname==="/api/invitations"&&r.request().method()==="POST"&&r.status()===201),
      page.getByRole("button",{name:"Create a draft"}).click()
    ]);
    const record=await draft.json();
    await page.waitForFunction(id=>document.querySelector("#private-preview")?.getAttribute("href")==="/preview/"+id+"/",record.id);
    await page.getByLabel("Invitation title").fill(title);
    await page.getByLabel("Venue",{exact:true}).fill("Fictional local venue");
    await page.getByRole("button",{name:"Save changes"}).click();
    await page.getByRole("button",{name:title,exact:true}).waitFor();
    const [preview]=await Promise.all([
      page.waitForEvent("popup"), page.getByRole("link",{name:"Open private preview"}).click()
    ]);
    await preview.getByRole("heading",{name:title,exact:true}).first().waitFor();
    assert.equal(await preview.getByText("Fictional local venue",{exact:true}).first().isVisible(),true);
    assert.equal((await fetch("/preview/"+record.id+"/")).status,401);
    assert.equal(await page.getByRole("button",{name:"Continue to payment"}).count(),0);
    await preview.close();
  }
  await page.reload();
  await page.getByRole("button",{name:"Synthetic studio proof 28",exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('input[name="title"]').value==="Synthetic studio proof 28");
  assert.deepEqual(errors,[]);
  assert.deepEqual(failures,[]);
  console.log("Owner mock verification and Chromium sign in, all 28 template selections/drafts/saves/private guest preview entrypoints, unsigned preview block, and reload persistence passed on real Workerd+D1/R2 (390px).");
} finally { await browser?.close(); await mf.dispose(); }

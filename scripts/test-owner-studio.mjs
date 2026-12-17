import fs from "node:fs/promises";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { build } from "esbuild";
import { Miniflare,convertV4MiniflareOptions } from "miniflare";
import { chromium } from "@playwright/test";

const origin = "https://pilot.example.test";
const c = await build({entryPoints:["workers/owner-pilot/worker.mjs"],bundle:true,write:false,platform:"browser",format:"esm",conditions:["workerd","worker","module"],external:["node:*","cloudflare:*"]});
const mf = new Miniflare(convertV4MiniflareOptions({workers:[{name:"owner-pilot",compatibilityDate:"2026-12-01",compatibilityFlags:["nodejs_compat"],
modules:[{type:"ESModule",path:"pilot.mjs",contents:c.outputFiles[0].text}],
bindings:{APP_ORIGIN:origin,APP_ENV:"staging",AUTH_ACCESS_MODE:"owner-pilot",AUTH_FROM:"verify@shubhavele.life",AUTH_PILOT_OWNER_EMAIL:"owner@example.test",RESEND_API_KEY:"fixture-resend",BETTER_AUTH_SECRET:"fixture-session-signing-secret-over-32-chars-long",AUTH_EMAIL_OUTBOX_KEY:"fixture-separate-mail-secret-over-32-characters"},
assets:{routerConfig:{has_user_worker:true},directory:resolve("dist-owner-studio"),run_worker_first:["/","/api/*","/preview/*","/share-preview/*"],assetConfig:{html_handling:"force-trailing-slash",not_found_handling:"none"}},
d1Databases:["DB"],r2Buckets:["DRAFTS","PUBLISHED_HTML","PUBLIC_ASSETS"]}]}));
let browser;
try {
  const db=await mf.getD1Database("DB","owner-pilot");
  for(const name of (await fs.readdir("workers/application/migrations")).sort()){
    const sql=(await fs.readFile("workers/application/migrations/"+name,"utf8")).replace(/^\s*--.*$/gm,"");
    await db.batch(sql.split(";").map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
  }
  const fetch = (path, init) => mf.dispatchFetch(new URL(path,origin),{redirect:"manual",...init});
  let report = [];
  for (const path of ["/", "/app"]) {
    const r=await fetch(path);assert.ok([301,302,303,307,308].includes(r.status),path+" status "+r.status+(r.status>=500?" "+await r.clone().text():""));
    assert.equal(new URL(r.headers.get("location"),origin).pathname,"/app/");
  }
  const html=await fetch("/app/");
  assert.equal(html.status,200);
  assert.match(html.headers.get("x-robots-tag"),/noindex/);
  assert.doesNotMatch(await html.text(),/data-auth-mode="signup"/);
  const caps=await fetch("/api/auth/capabilities");
  assert.deepEqual(await caps.json(),{google:false,password:true});
  const templates=await fetch("/api/templates");
  const registry=await templates.json();
  assert.equal(registry.templates.length,28);
  assert.equal(registry.sharedPreviewsEnabled,false);
  assert.equal(registry.checkoutEnabled,false);
  for (const [path, expected] of [["/api/nonexistent",401],["/preview/unused_example_id/",401],["/share-preview/unused_example_id/",404],["/invitations/classic-ivory/",404],["/api/webhooks/cashfree",404]]) {
    const r=await fetch(path);assert.equal(r.status,expected,path+" status "+r.status+(r.status>=500?" "+await r.clone().text():""));
  }
  const unauthorized=await fetch("/api/auth/sign-up/email",{method:"POST",headers:{"origin":origin,"content-type":"application/json","CF-Connecting-IP":"192.0.2.12"},body:JSON.stringify({email:"owner@example.test",password:"Fictional user test example 123",name:"Owner fixture"})});
  assert.equal(unauthorized.status,403);
  report.push("Workerd production-style static and API router passed: /app, local assets, 28 templates, blocked signup and disabled integrations.");
  browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]});
  for(const width of [320,390,1440]){
    const page = await browser.newPage({viewport:{width,height:900}});
    const errors=[], failures=[];page.on("pageerror",e=>errors.push(e.message));
    await page.route("**/*",async route=>{
      const request=route.request();
      if(!request.url().startsWith(origin+"/")){failures.push("External: "+request.url());await route.abort();return;}
      const result=await mf.dispatchFetch(request.url(),{method:request.method(),redirect:"manual",headers:request.headers(),body:request.postDataBuffer()});
      if (result.status >= 400 && !request.url().endsWith("favicon.ico")) failures.push(result.status+" "+request.url());
      await route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:Buffer.from(await result.arrayBuffer())});
    });
    await page.goto(origin+"/app/");
    await page.getByRole("heading",{name:"Sign in",exact:true}).waitFor();
    await page.getByRole("button",{name:"Sign in",exact:true}).waitFor();
    assert.equal(await page.getByRole("button",{name:"Create an account"}).count(),0);
    assert.equal(await page.getByRole("button",{name:"Continue with Google"}).isVisible(),false);
    assert.equal(await page.locator(".studio-wordmark img").evaluate(i=>i.complete && i.naturalWidth>0),true);
    await page.evaluate(()=>document.fonts.ready);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth > innerWidth),false);
    assert.deepEqual(errors,[]);
    assert.deepEqual(failures,[]);
    await page.getByRole("button",{name:"Forgot password?"}).click();
    assert.equal(await page.getByRole("button",{name:"Send recovery email"}).isVisible(),true);
    await page.close();
    report.push(`Chromium owner sign-in and reset controls passed at ${width}px, no page errors, external requests or overflow.`);
  }
  console.log(report.join("\n"));
} finally { await browser?.close(); await mf.dispose(); }

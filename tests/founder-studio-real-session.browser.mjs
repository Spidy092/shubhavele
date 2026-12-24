import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,mkdirSync} from 'node:fs';
import {dirname,extname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {hashPassword} from 'better-auth/crypto';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=fileURLToPath(new URL('..',import.meta.url)),origin='https://shubhavele.life';
const P='/desk/founder-qa/',A='a'.repeat(32),owner='synthetic-exact-owner',other='synthetic-unrelated-account';
const password='Synthetic-only-password-2026!';
const appHtml=process.env.STUDIO_APP_HTML||join(root,'dist/app/index.html'),dist=dirname(dirname(appHtml));
const schema=file=>JSON.parse(execFileSync('python3',['-c','import sqlite3,sys,json\nout=[];s=""\nfor l in sys.stdin:\n s+=l\n if sqlite3.complete_statement(s):out.append(s.strip());s=""\nassert not s.strip();print(json.dumps(out))'],{input:readFileSync(join(root,file)),encoding:'utf8'}));
const migrate=async(db,files)=>{for(const path of files)for(const sql of schema(path))await db.prepare(sql).run();};
const types={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.mjs':'text/javascript;charset=utf-8','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
async function fixture(t) {
 const [studio,auth]=await Promise.all([
 build({entryPoints:[join(root,'studio-source/service/production-entry.mjs')],bundle:true,write:false,platform:'browser',format:'esm'}),
 build({stdin:{contents:"import {handleAuth} from './workers/application/auth.mjs';export default {fetch(req,env){return handleAuth(req,env)}}",resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']})
 ]);
 const egress=[];
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[
 {name:'route',modules:true,script:"export default {fetch(req,env){return new URL(req.url).pathname.startsWith('/api/auth/')?env.AUTH.fetch(req):env.STUDIO.fetch(req)}}",compatibilityDate:'2026-12-10',serviceBindings:{AUTH:'identity',STUDIO:'studio'}},
 {name:'identity',modules:true,script:auth.outputFiles[0].text,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],bindings:{APP_ENV:'production',APP_ORIGIN:origin,AUTH_PRODUCTION_APPROVED:'true',BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),RESEND_API_KEY:'synthetic-no-external-mail',AUTH_FROM:'synthetic@example.invalid'},outboundService:'denied'},
 {name:'studio',modules:true,script:studio.outputFiles[0].text,compatibilityDate:'2026-12-10',d1Databases:['DB','FOUNDER_STUDIO_DB'],r2Buckets:['PROOFS'],bindings:{STUDIO_ENV:'production',AUTH_ORIGIN:origin,STUDIO_AUTH_UI:'enabled',STUDIO_FOUNDER_QA:'enabled',STUDIO_FOUNDER_SUBJECT:owner},serviceBindings:{IDENTITY:'identity'},outboundService:'denied'},
 {name:'denied',modules:true,script:'export default{fetch(req,env){return env.RECORD.fetch(req)}}',compatibilityDate:'2026-12-10',serviceBindings:{RECORD(req){egress.push(new URL(req.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 t.after(async()=>{await mf.dispose();assert.deepEqual(egress,[])});
 const authDb=await mf.getD1Database('DB','identity'),studioDb=await mf.getD1Database('DB','studio'),founderDb=await mf.getD1Database('FOUNDER_STUDIO_DB','studio');
 await migrate(authDb,['workers/application/migrations/0001_auth.sql']);
 await migrate(studioDb,['studio-source/service/migrations/0001_photo_studio.sql','studio-source/service/migrations/0002_private_review.sql']);
 for(const id of [owner,other]){
  await authDb.prepare('INSERT INTO user(id,email,name,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)').bind(id,id+'@example.invalid','Synthetic account',Date.now(),Date.now()).run();
  await authDb.prepare('INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)').bind(randomUUID(),id,'credential',id,await hashPassword(password),Date.now(),Date.now()).run();
 }
 // Existing legacy paid schema fixture ONLY. It is a distinct synthetic ordinary
 // Studio membership, not the founder grant, and no purchase is fabricated.
 await studioDb.prepare("INSERT INTO photo_studios VALUES('ordinary-fixture','Fictional Photography Studio','historical-fixture-reference',?,'fixture','test')").bind(owner).run();
 await studioDb.prepare("INSERT INTO photo_studio_memberships VALUES('ordinary-fixture',?,1,'fixture','test')").bind(owner).run();
 await migrate(studioDb,['studio-source/service/migrations/0003_owner_activation.sql']);
 await studioDb.prepare("INSERT INTO photo_clients VALUES('fictional-client','ordinary-fixture','Ananya & Vikram (fictional)','test')").run();
 await studioDb.prepare("INSERT INTO photo_projects(id,studio_id,client_id,name,created_at) VALUES('fictional-project','ordinary-fixture','fictional-client','Wedding weekend (fictional)','test')").run();
 await studioDb.prepare("INSERT INTO photo_galleries(id,studio_id,project_id,name,created_at) VALUES('fictional-gallery','ordinary-fixture','fictional-project','Ceremony (fictional)','test')").run();
 await migrate(founderDb,['studio-source/service/optional/founder-qa/0013_founder_qa.sql','studio-source/service/optional/founder-qa/0014_founder_workspace.sql']);
 await founderDb.prepare("INSERT INTO founder_qa_grants(id,kind,owner_subject,issued_by,decision_ref,starts_at,expires_at,max_edits,max_workspace_actions,max_payload_bytes) VALUES(?,'founder_qa',?,'fixture','synthetic-only',unixepoch()-5,unixepoch()+600,40,100,16384)").bind(A,owner).run();
 const requests=[],errors=[],external=[];
 const browser=await chromium.launch({executablePath:process.env.STUDIO_CHROMIUM_PATH||undefined}); t.after(()=>browser.close());
 async function newPage(){
  const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  t.after(()=>context.close());
  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());if(url.origin!==origin){external.push(url.origin);return route.abort();}
   if(url.pathname==='/app/'||url.pathname==='/app/studio.js'||/^\/(?:_astro|brand|app)\/[A-Za-z0-9_.-]+$/.test(url.pathname)){
    const f=url.pathname==='/app/'?appHtml:url.pathname==='/app/studio.js'?join(root,'public/app/studio.js'):join(dist,url.pathname.slice(1));
    if(existsSync(f))return route.fulfill({status:200,body:readFileSync(f),contentType:types[extname(f)]||'application/octet-stream'});
    return route.fulfill({status:404,body:''});
   }
   if(!/^\/(?:api|desk|activate)\//.test(url.pathname))return route.fulfill({status:404,body:''});
   requests.push([req.method(),url.pathname]);const post=req.postDataBuffer();
   const response=await mf.dispatchFetch(url,{method:req.method(),headers:await req.allHeaders(),redirect:'manual',...(post?{body:post}:{})});
   const h=Object.fromEntries(response.headers);
   // On this local synthetic sign-in, preserve the literal secure session cookie.
   const cookie=response.headers.getSetCookie().find(x=>x.startsWith('__Secure-better-auth.session_token='));
   if(cookie){h['set-cookie']=cookie;assert.match(cookie,/;\s*Secure/i);assert.match(cookie,/;\s*HttpOnly/i);assert.match(cookie,/;\s*Path=\//i);assert.doesNotMatch(cookie,/;\s*Domain=/i)}
   return route.fulfill({status:response.status,headers:h,body:Buffer.from(await response.arrayBuffer())});
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));return page;
 }
 t.after(()=>{assert.deepEqual(external,[]);assert.deepEqual(errors,[])});
 return {mf,authDb,studioDb,founderDb,newPage,requests};
}
async function signIn(page,who,to){
 await page.locator('#auth-form input[name=email], #auth input[name=email]').first().fill(who+'@example.invalid',{timeout:9000});
 await page.locator('#auth-form input[name=password], #auth input[name=password]').first().fill(password);
 await page.locator('#auth-submit').click();
 await page.waitForURL(origin+to,{timeout:20000});
}
test('real Better Auth HTTPS fixture logs in via fixed account-return, verifies session and founder identity across Workers; wrong and expired accounts denied',{timeout:120000},async t=>{
 assert.ok(existsSync(appHtml),'Build the repo app or provide STUDIO_APP_HTML');
 const x=await fixture(t),page=await x.newPage();
 assert.equal((await page.goto(origin+P)).status(),401);
 await page.getByRole('link',{name:'Sign in and return to Studio'}).click();
 await page.waitForURL(origin+'/app/?entry=founder-qa');
 await signIn(page,owner,P);
 await page.getByRole('heading',{name:'Try an album layout'}).waitFor();
 const cookies=await page.context().cookies(origin);const c=cookies.find(c=>c.name==='__Secure-better-auth.session_token');
 assert.equal(c.domain,'shubhavele.life');assert.equal(c.path,'/');assert.ok(c.secure&&c.httpOnly);assert.equal(c.sameSite,'Lax');
 const session=await page.evaluate(async()=>await (await fetch('/api/auth/get-session')).json());
 assert.equal(session.user.id,owner);assert.equal(session.user.emailVerified,true);assert.equal(session.session.userId,owner);assert.ok(session.session.id);
 assert.equal((await x.authDb.prepare('SELECT count(*) AS n FROM session WHERE id=? AND userId=?').bind(session.session.id,owner).first()).n,1);
 await page.goto(origin+'/app/?entry=studio');await page.waitForURL(origin+'/desk/home/');await page.getByRole('heading',{name:'Studio dashboard'}).waitFor();
 const capture=process.env.STUDIO_CAPTURE_DIR;if(capture){mkdirSync(capture,{recursive:true});for(const w of [1440,768,390,360,320]){await page.setViewportSize({width:w,height:844});await page.screenshot({path:join(capture,'home-'+w+'.png'),fullPage:true});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}}
 const bad=await x.newPage();await bad.goto(origin+P);await bad.getByRole('link',{name:'Sign in and return to Studio'}).click();await signIn(bad,other,P);await bad.getByRole('heading',{name:'Workspace unavailable'}).waitFor();
 await x.authDb.prepare('UPDATE session SET expiresAt=0 WHERE id=?').bind(session.session.id).run();
 assert.equal((await page.goto(origin+P)).status(),401);await page.getByRole('link',{name:'Sign in and return to Studio'}).waitFor();
});

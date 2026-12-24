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
const owner='synthetic-exact-owner',other='synthetic-unrelated-account';
const password='Synthetic-only-password-2026!';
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
 {name:'studio',modules:true,script:studio.outputFiles[0].text,compatibilityDate:'2026-12-10',d1Databases:['DB'],r2Buckets:['PROOFS'],bindings:{STUDIO_ENV:'production',AUTH_ORIGIN:origin,STUDIO_AUTH_UI:'enabled',STUDIO_PROOF_ALLOWANCE:'enabled',STUDIO_ALBUM_EDITOR:'enabled'},serviceBindings:{IDENTITY:'identity',ALBUM_UI:'album-assets'},outboundService:'denied'},
 {name:'album-assets',modules:true,script:"export default{fetch(){return new Response('<title>Fixture album asset</title>',{headers:{'content-type':'text/html'}})}}",compatibilityDate:'2026-12-10'},
 {name:'denied',modules:true,script:'export default{fetch(req,env){return env.RECORD.fetch(req)}}',compatibilityDate:'2026-12-10',serviceBindings:{RECORD(req){egress.push(new URL(req.url).hostname);return new Response(null,{status:502});}}}
 ]}));

 const authDb=await mf.getD1Database('DB','identity'),studioDb=await mf.getD1Database('DB','studio');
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
 await migrate(studioDb,['studio-source/service/migrations/0003_owner_activation.sql','studio-source/service/proposed/0011_proof_allowance.sql','ops/cloudflare/studio-production/migrations/0012_production_proof_guard.sql']);
 await studioDb.prepare("INSERT INTO photo_proof_allowances(studio_id,offer_version,max_bytes,expires_at) VALUES('ordinary-fixture','synthetic-test-allowance',1000000000,unixepoch()+3600)").run();
 await studioDb.prepare("INSERT INTO photo_clients VALUES('fictional-client','ordinary-fixture','Ananya & Vikram (fictional)','test')").run();
 await studioDb.prepare("INSERT INTO photo_projects(id,studio_id,client_id,name,created_at) VALUES('fictional-project','ordinary-fixture','fictional-client','Wedding weekend (fictional)','test')").run();
 await studioDb.prepare("INSERT INTO photo_galleries(id,studio_id,project_id,name,created_at) VALUES('fictional-gallery','ordinary-fixture','fictional-project','Ceremony (fictional)','test')").run();
 const requests=[],errors=[],external=[],reviewRequests=[];let albumCapabilityOverride=null;
 const browser=await chromium.launch({executablePath:process.env.STUDIO_CHROMIUM_PATH||undefined});
 async function newPage(trial=false){
  const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});

  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());if(url.origin!==origin){external.push(url.origin);return route.abort();}
   if(/^\/brand\/[A-Za-z0-9_.-]+$/.test(url.pathname)){
    const f=join(root,'public',url.pathname);
    const found=existsSync(f)?f:null;
    if(found&&existsSync(found))return route.fulfill({status:200,body:readFileSync(found),contentType:types[extname(found)]||'application/octet-stream'});
    return route.fulfill({status:404,body:''});
   }
   if(!/^\/(?:api|desk|activate|review)\//.test(url.pathname))return route.fulfill({status:404,body:''});
   requests.push([req.method(),url.pathname]);const post=req.postDataBuffer(),headers=await req.allHeaders();
   if(url.pathname.startsWith('/api/review'))reviewRequests.push({path:url.pathname,query:url.search,cookie:!!headers.cookie,bearer:!!headers.authorization});
   if(url.pathname==='/desk/album-capabilities'&&albumCapabilityOverride!==null){
    return route.fulfill({status:albumCapabilityOverride===503?503:200,contentType:'application/json',body:JSON.stringify({albumEditor:false,albumReview:false})});
   }
   const response=await mf.dispatchFetch(url,{method:req.method(),headers,redirect:'manual',...(post?{body:post}:{})});
   const h=Object.fromEntries(response.headers);
   // On this local synthetic sign-in, preserve the literal secure session cookie.
   const cookie=response.headers.getSetCookie().find(x=>x.startsWith('__Secure-better-auth.session_token='));
   if(cookie){h['set-cookie']=cookie;assert.match(cookie,/;\s*Secure/i);assert.match(cookie,/;\s*HttpOnly/i);assert.match(cookie,/;\s*Path=\//i);assert.doesNotMatch(cookie,/;\s*Domain=/i)}
   const raw=Buffer.from(await response.arrayBuffer());
   // This optional browser-only DTO adapter exercises the contract while the
   // independent evaluation entitlement implementation is reviewed separately.
   // Identity, normal Studio mutation and proof serving remain native Workers.
   if(trial&&response.ok&&url.pathname==='/api/session'){
     const session=JSON.parse(raw);session.evaluation={offerVersion:'owner-evaluation-v1',maxBytes:1000000000,maxPhotos:100,expiresAt:Math.floor(Date.now()/1000)+3600,guestAccess:false,publicEvents:false,privateReview:trial!=='closed'};
     return route.fulfill({status:response.status,headers:h,body:JSON.stringify(session)});
   }
   if(trial&&response.ok&&url.pathname==='/api/studios/ordinary-fixture/galleries'&&url.search==='?usage'){
     return route.fulfill({status:200,headers:h,body:JSON.stringify({allowance:{offerVersion:'owner-evaluation-v1',storedBytes:0,reservedBytes:0,limitBytes:1000000000,storedPhotos:0,reservedPhotos:0,limitPhotos:100,expiresAt:Math.floor(Date.now()/1000)+3600}})});
   }
   return route.fulfill({status:response.status,headers:h,body:raw});
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));return page;
 }
 t.after(async()=>{await browser.close();await mf.dispose();assert.deepEqual(egress,[]);assert.deepEqual(external,[]);assert.deepEqual(errors,[])});
 return {mf,authDb,studioDb,newPage,requests,reviewRequests,albumUnavailable(value){albumCapabilityOverride=value}};
}

async function login(page,subject=owner){
 await page.goto(origin+'/desk/sign-in/');
 await page.locator('#password input[name=email]').fill(subject+'@example.invalid');
 await page.locator('#password input[name=password]').fill(password);
 await page.locator('#password button').click();
}
async function capture(page,name){
 const dir=process.env.STUDIO_CAPTURE_DIR;
 for(const w of [1440,768,390,360,320]){
   await page.setViewportSize({width:w,height:844});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"document overflow at "+w);
   assert.ok(await page.evaluate(()=>[...document.querySelectorAll('.studio-product main button:not([hidden]), .studio-product main select')].filter(e=>!e.closest('[hidden]')).every(e=>{const r=e.getBoundingClientRect();return r.width===0||r.height>=44&&r.right<=innerWidth+1&&r.left>=-1;})),"control bounds at "+w);
   await page.evaluate(()=>window.scrollTo(0,0));
   if(dir){mkdirSync(dir,{recursive:true});await page.screenshot({path:join(dir,name+'-'+w+'.png'),fullPage:true});}
 }
}
test('normal Studio workspace: authentic native session, real project, real proof upload and preview, explicit selection and revocation', {timeout:120000}, async t=>{
 const x=await fixture(t),page=await x.newPage();
 await login(page);await page.waitForURL(origin+'/desk/home/');
 const project=page.getByRole('link',{name:'Open project Wedding weekend (fictional)'});
 await project.waitFor();assert.equal(await page.locator('#count-clients').textContent(),'1');assert.equal(await page.locator('#count-projects').textContent(),'1');assert.equal(await page.locator('#count-galleries').textContent(),'1');
 await page.waitForFunction(()=>document.querySelector('.studio-brand img').naturalWidth>0);
 await page.locator('#project-search').fill('absent search');await page.getByText('No projects match this search.').waitFor();assert.equal(await project.isVisible(),false);
 await page.locator('#project-search').fill('Vikram');assert.equal(await project.isVisible(),true);await page.locator('#project-search').fill('');
 assert.match(await page.locator('#new-project').getAttribute('href'),/start=project/);
 const newProjectTarget=new URL(await page.locator('#new-project').getAttribute('href'),origin);
 await page.goto(newProjectTarget.href);await page.waitForFunction(()=>document.activeElement.id==='client');
 await page.locator('#client').selectOption('fictional-client');await page.waitForFunction(()=>!document.getElementById('workspace').inert);await page.locator('#new-project').fill('Second fictional project');await page.getByRole('button',{name:'Add project'}).click();try{await page.getByText('Created project.',{exact:true}).waitFor({timeout:7000});}catch(error){throw Error('Create project status: '+await page.locator('#status').textContent()+'; requests: '+JSON.stringify(x.requests.slice(-8)),{cause:error});}
 assert.equal((await x.studioDb.prepare("SELECT count(*) n FROM photo_projects WHERE name='Second fictional project' AND client_id='fictional-client'").first()).n,1);
 await page.goto(origin+'/desk/home/');await project.waitFor();await capture(page,'home');
 await project.click();await page.waitForFunction(()=>document.getElementById('project').value==='fictional-project'&&!document.getElementById('studio-tools').hidden);
 assert.equal(await page.locator('#studio-context-details').getAttribute('open'),null);assert.equal(await page.locator('#studio').inputValue(),'ordinary-fixture');assert.equal(await page.locator('#client').inputValue(),'fictional-client');assert.equal(await page.locator('#gallery').inputValue(),'');
 await page.selectOption('#gallery','fictional-gallery');await page.getByRole('link',{name:'Import photos'}).waitFor();await page.getByText('No proof photos yet.').waitFor();
 const photos=await page.evaluate(()=>{
  return [0,1,2].map(i=>{const cv=document.createElement('canvas');cv.width=600;cv.height=420;const c=cv.getContext('2d');c.fillStyle=['#c7bb99','#728e82','#ab846f'][i];c.fillRect(0,0,600,420);c.fillStyle=['#30463a','#68705a','#70413e'][i];c.fillRect(100,66,400,289);c.fillStyle='#f7f4e8';c.font='bold 48px sans-serif';c.fillText('Sample '+(i+1),170,220);return cv.toDataURL('image/png').split(',')[1];});
 });
 await page.locator('#ceremony').fill('Mehendi');
 await page.locator('#files').setInputFiles(photos.map((data,i)=>({name:'synthetic-sample-'+(i+1)+'.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')})));
 await page.getByRole('button',{name:'Import proofs'}).click();
 try{await page.waitForFunction(()=>document.getElementById('status').textContent.includes('3 proofs ready'),undefined,{timeout:10000});}catch(error){throw Error('Proof import: '+await page.locator('#status').textContent()+'; '+await page.locator('#import-issues').textContent(),{cause:error});}
 await page.waitForFunction(()=>document.querySelectorAll('#proof-grid img').length===3&&[...document.querySelectorAll('#proof-grid img')].every(i=>i.naturalWidth===600));
 assert.equal((await x.studioDb.prepare('SELECT count(*) n FROM photo_proofs').first()).n,3);
 assert.match(await page.locator('#summary').textContent(),/Revision 3.*3 photos/);assert.equal(await page.locator('#proof-grid figcaption').count(),3);await capture(page,'desk');
 // The ordinary signed-in staff browser opens the bearer-only paid recipient
 // review; its API must still omit the existing account session cookie.
 await page.locator('#role').selectOption('couple');await page.getByRole('button',{name:'Create review pass'}).click();
 await page.locator('#outlabel').waitFor();const paidReview=await page.locator('#out').inputValue();
 await page.goto(paidReview);await page.waitForFunction(()=>document.querySelectorAll('#grid img').length===3);
 const pick=page.locator('#grid .proof').first();await pick.click();await page.waitForFunction(()=>document.querySelector('#grid .proof').getAttribute('aria-pressed')==='true');
 page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Approve final list'}).click();await page.getByText('Approved. Your studio can now see this exact selection.').waitFor();
 assert.ok(x.reviewRequests.length>=4);assert.ok(x.reviewRequests.every(r=>r.query===''&&!r.cookie&&r.bearer));
 const chosen=new URL('/desk/?studio=ordinary-fixture&client=fictional-client&project=fictional-project&gallery=fictional-gallery',origin);
 await page.goto(chosen.href);const album=page.getByRole('link',{name:'Design album from approved originals'});await album.waitFor();
 assert.match(await album.getAttribute('href'),/revision=3/);
 x.albumUnavailable(false);await page.getByRole('button',{name:'Refresh review status'}).click();await page.getByText('The album editor is unavailable right now.',{exact:false}).waitFor();assert.equal(await album.isVisible(),false);assert.equal(await page.locator('#album-entry').getAttribute('href'),null);
 x.albumUnavailable(503);await page.getByRole('button',{name:'Refresh review status'}).click();await page.waitForFunction(()=>!document.getElementById('workspace').inert);assert.equal(await album.isVisible(),false);
 x.albumUnavailable(null);await page.getByRole('button',{name:'Refresh review status'}).click();await album.waitFor();
 // A second unrelated verified account cannot open a normal project or list.
 const unauthorized=await x.newPage();await login(unauthorized,'synthetic-unrelated-account');
 await unauthorized.getByText('Your account has no active Studio workspace.',{exact:false}).waitFor();
 assert.equal(await unauthorized.locator('#workspace-details').isVisible(),false);
 // Withdraw the membership, refresh, confirm all prior project/proof UI disappears.
 await x.studioDb.prepare('UPDATE photo_studio_memberships SET active=0 WHERE subject=?').bind(owner).run();
 await page.getByRole('button',{name:'Refresh studio access'}).click();
 await page.getByText('Your account has no active studio access.',{exact:false}).waitFor();
 assert.equal(await page.locator('#proof-grid img').count(),0);assert.equal(await page.locator('#workspace').isVisible(),false);
});
test('evaluation UI contract displays exact photo and byte limits and retains private review handoff; no guest-access claim', {timeout:120000},async t=>{
 const x=await fixture(t),page=await x.newPage(true);
 await login(page);await page.waitForURL(origin+'/desk/home/');
 await page.getByRole('link',{name:'Open project Wedding weekend (fictional)'}).waitFor();
 assert.match(await page.locator('#evaluation-info').textContent(),/100 proof photos, 1 GB/);
 assert.match(await page.locator('#workspace-usage').textContent(),/0 of 100 photos/);
 assert.equal(await page.locator('#studio-nav [data-module="events"]').isVisible(),false);
 await page.getByRole('link',{name:'Open project Wedding weekend (fictional)'}).click();await page.waitForFunction(()=>!document.getElementById('studio-tools').hidden);
 await page.locator('#gallery').selectOption('fictional-gallery');
 assert.match(await page.locator('#evaluation-notice').textContent(),/100 proof photos, 1 GB/);assert.match(await page.locator('#review-restriction').textContent(),/Do not send links to clients/);
 assert.equal(await page.getByRole('button',{name:'Create private evaluation review'}).isVisible(),true);
 const sample=await page.evaluate(()=>{const cv=document.createElement('canvas');cv.width=120;cv.height=80;const c=cv.getContext('2d');c.fillStyle='#416b56';c.fillRect(0,0,120,80);return cv.toDataURL('image/png').split(',')[1]});
 await page.locator('#files').setInputFiles({name:'evaluation-synthetic.png',mimeType:'image/png',buffer:Buffer.from(sample,'base64')});
 await page.getByRole('button',{name:'Import proofs'}).click();await page.waitForFunction(()=>document.getElementById('status').textContent.includes('1 proof ready'));
 await page.locator('#role').selectOption('couple');await page.getByRole('button',{name:'Create private evaluation review'}).click();
 const link=page.getByRole('link',{name:'Open private evaluation review'});await link.waitFor();
 assert.match(await link.getAttribute('href'),/^https:\/\/shubhavele\.life\/review\/\?evaluation=1#review=ps1_/);
 assert.equal(await page.locator('#outlabel').isVisible(),false);
 await capture(page,'evaluation-desk');
 await link.click();await page.waitForFunction(()=>document.querySelectorAll('#grid img').length===1);
 assert.equal(new URL(page.url()).search,'?evaluation=1');assert.equal(new URL(page.url()).hash,'');
 await page.locator('#grid .proof').first().click();await page.waitForFunction(()=>document.querySelector('#grid .proof').getAttribute('aria-pressed')==='true');
 page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Approve final list'}).click();await page.getByText('Approved. Your studio can now see this exact selection.').waitFor();
 assert.ok(x.reviewRequests.length>=4);assert.ok(x.reviewRequests.every(r=>r.query==='?evaluation=1'&&r.cookie&&r.bearer));
 await page.getByRole('button',{name:'Close private review'}).click();await page.waitForURL(origin+'/desk/');
 const closed=await x.newPage('closed');await login(closed);await closed.waitForURL(origin+'/desk/home/');
 await closed.getByRole('link',{name:'Open project Wedding weekend (fictional)'}).click();
 await closed.getByText('Private evaluation review is not available right now.',{exact:false}).waitFor();
 assert.equal(await closed.locator('#issue').isVisible(),false);assert.equal(await closed.locator('#issue').isDisabled(),true);
 // The fixture-only DTO test runs real normal worker APIs, not a real evaluation
 // grant or the independently reviewed owner-only marker server guard.
 // This UI contract adapter does not exercise or enable the separately implemented entitlement.
});

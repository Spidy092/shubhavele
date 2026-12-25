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
async function fixture(t,operations=false,eventRecords=false) {
 if(eventRecords&&!operations)throw Error("Evaluation event records require the prior 0018 schema.");
 const [studio,auth,albumBundle]=await Promise.all([
 build({entryPoints:[join(root,'studio-source/service/production-entry.mjs')],bundle:true,write:false,platform:'browser',format:'esm'}),
 build({stdin:{contents:"import {handleAuth} from './workers/application/auth.mjs';export default {fetch(req,env){return handleAuth(req,env)}}",resolveDir:root},bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']}),
 build({entryPoints:[join(root,'studio-source/album/desk-entry.mjs')],bundle:true,write:false,platform:'browser',format:'esm'})
 ]);
 const assetMap={'/desk/album/': [readFileSync(join(root,'studio-source/album/desk-entry.html'),'utf8'),'text/html'], '/desk/album/editor.js':[albumBundle.outputFiles[0].text,'text/javascript'], '/desk/album/style.css':[readFileSync(join(root,'studio-source/album/style.css'),'utf8'),'text/css']};
 const egress=[];
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[
 {name:'route',modules:true,script:"export default {fetch(req,env){return new URL(req.url).pathname.startsWith('/api/auth/')?env.AUTH.fetch(req):env.STUDIO.fetch(req)}}",compatibilityDate:'2026-12-10',serviceBindings:{AUTH:'identity',STUDIO:'studio'}},
 {name:'identity',modules:true,script:auth.outputFiles[0].text,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],bindings:{APP_ENV:'production',APP_ORIGIN:origin,AUTH_PRODUCTION_APPROVED:'true',BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),RESEND_API_KEY:'synthetic-no-external-mail',AUTH_FROM:'synthetic@example.invalid'},outboundService:'denied'},
 {name:'studio',modules:true,script:studio.outputFiles[0].text,compatibilityDate:'2026-12-10',d1Databases:['DB','EVALUATION_STUDIO_DB'],r2Buckets:['PROOFS','EVALUATION_STUDIO_PROOFS'],bindings:{STUDIO_ENV:'production',AUTH_ORIGIN:origin,STUDIO_AUTH_UI:'enabled',STUDIO_PROOF_ALLOWANCE:'enabled',STUDIO_OWNER_EVALUATION:'enabled',STUDIO_EVALUATION_SUBJECT:owner,STUDIO_EVALUATION_SHARED_ALBUM_QUOTA:'enabled',STUDIO_EVALUATION_REVIEW_ONLY:'enabled',STUDIO_ALBUM_EDITOR:'enabled',STUDIO_EVALUATION_HOSTED_ALBUM_LAYOUT:'enabled',...(operations?{STUDIO_EVALUATION_BOOKINGS:'enabled',STUDIO_EVALUATION_DIRECTORY_ONLY:'enabled'}:{}),...(eventRecords?{STUDIO_EVALUATION_EVENT_RECORDS_ONLY:'enabled'}:{})},serviceBindings:{IDENTITY:'identity',ALBUM_UI:'album-assets'},outboundService:'denied'},
 {name:'album-assets',modules:true,script:'const files='+JSON.stringify(assetMap)+';export default{fetch(req){const f=files[new URL(req.url).pathname];return f?new Response(f[0],{headers:{"content-type":f[1]}}):new Response(null,{status:404})}}',compatibilityDate:'2026-12-10',outboundService:'denied'},
 {name:'denied',modules:true,script:'export default{fetch(req,env){return env.RECORD.fetch(req)}}',compatibilityDate:'2026-12-10',serviceBindings:{RECORD(req){egress.push(new URL(req.url).hostname);return new Response(null,{status:502});}}}
 ]}));

 const authDb=await mf.getD1Database('DB','identity'),studioDb=await mf.getD1Database('EVALUATION_STUDIO_DB','studio'),paidDb=await mf.getD1Database('DB','studio');
 await migrate(authDb,['workers/application/migrations/0001_auth.sql']);
 const normal=['studio-source/service/migrations/0001_photo_studio.sql','studio-source/service/migrations/0002_private_review.sql','studio-source/service/migrations/0003_owner_activation.sql','studio-source/service/proposed/0011_proof_allowance.sql','ops/cloudflare/studio-production/migrations/0012_production_proof_guard.sql'];
 await migrate(paidDb,normal);await migrate(studioDb,[...normal,'studio-source/service/proposed/0009_album_delivery.sql','studio-source/service/optional/hosted-album/0013_shared_album_storage.sql','studio-source/service/optional/owner-evaluation/0015_evaluation.sql','studio-source/service/optional/hosted-album/0016_refresh_evaluation_album_views.sql','studio-source/service/optional/hosted-album-layout/0017_hosted_album_layout.sql',...(operations?['studio-source/service/optional/owner-evaluation/0018_evaluation_booking_directory.sql']:[]),...(eventRecords?['studio-source/service/optional/owner-evaluation/0019_evaluation_event_records.sql']:[])]);
 for(const id of [owner,other]){
  await authDb.prepare('INSERT INTO user(id,email,name,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)').bind(id,id+'@example.invalid','Synthetic account',Date.now(),Date.now()).run();
  await authDb.prepare('INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)').bind(randomUUID(),id,'credential',id,await hashPassword(password),Date.now(),Date.now()).run();
 }
 await studioDb.prepare("INSERT INTO photo_studios VALUES('ordinary-fixture','Fictional Photography Studio','owner-evaluation:ordinary-fixture',?,'fixture','test')").bind(owner).run();
 await studioDb.prepare("INSERT INTO photo_evaluation_grants(studio_id,owner_subject,granted_by,issued_at,expires_at,max_bytes,max_photos) VALUES('ordinary-fixture',?,'fixture',unixepoch(),unixepoch()+604800,1000000000,100)").bind(owner).run();
 assert.equal((await studioDb.prepare('SELECT count(*) n FROM photo_verified_purchases').first()).n,0);
 const requests=[],errors=[],external=[];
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
   // Cloudflare route matching includes query strings. Trial review uses
   // only /review/* and /api/review/*; the unmarked paid base is unchanged.
   // Emulate the different application fallback on a nonmatching marked URL.
   if(url.searchParams.has('evaluation')&&/^\/(?:review|api\/review)(?:\/|$)/.test(url.pathname)
       && !['/review/','/api/review/'].some(prefix=>url.pathname.startsWith(prefix)))
     return route.fulfill({status:404,body:'Unmatched application route'});

   // Newly attached directory route is exactly /api/directory/*, not a
   // broad prefix or query-fragile unslashed exact base.
   if(operations&&url.pathname==='/api/directory')return route.fulfill({status:404,body:'Unmatched application route'});
   if(eventRecords&&url.pathname==='/api/events')return route.fulfill({status:404,body:'Unmatched application route'});
   requests.push([req.method(),url.pathname]);const post=req.postDataBuffer();
   const response=await mf.dispatchFetch(url,{method:req.method(),headers:await req.allHeaders(),redirect:'manual',...(post?{body:post}:{})});
   const h=Object.fromEntries(response.headers);
   // On this local synthetic sign-in, preserve the literal secure session cookie.
   const cookie=response.headers.getSetCookie().find(x=>x.startsWith('__Secure-better-auth.session_token='));
   if(cookie){h['set-cookie']=cookie;assert.match(cookie,/;\s*Secure/i);assert.match(cookie,/;\s*HttpOnly/i);assert.match(cookie,/;\s*Path=\//i);assert.doesNotMatch(cookie,/;\s*Domain=/i)}
   const raw=Buffer.from(await response.arrayBuffer());
   return route.fulfill({status:response.status,headers:h,body:raw});
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));return page;
 }
 t.after(async()=>{await browser.close();await mf.dispose();assert.deepEqual(egress,[]);assert.deepEqual(external,[]);assert.deepEqual(errors,[])});
 return {mf,authDb,studioDb,paidDb,newPage,requests,browser};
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
test('true owner evaluation: real native password session, fresh client/project/gallery, proof approval and protected album editor', {timeout:120000}, async t=>{
 const x=await fixture(t),page=await x.newPage();
 await login(page);await page.waitForURL(origin+'/desk/home/');
 await page.getByText('Start your first project').waitFor();
 assert.match(await page.locator('#evaluation-info').textContent(),/100 proof photos, 1 GB/);
 assert.match(await page.locator('#workspace-usage').textContent(),/0 of 100 photos/);
 await capture(page,'real-eval-empty-home');
 await page.getByRole('link',{name:'Create your first project'}).click();
 await page.waitForFunction(()=>!document.getElementById('studio-tools').hidden);
 await page.locator('#new-client').fill('Synthetic client');await page.getByRole('button',{name:'Add client'}).click();
 await page.getByText('Created client.',{exact:true}).waitFor();
 await page.locator('#new-project').fill('Synthetic project');await page.getByRole('button',{name:'Add project'}).click();
 await page.getByText('Created project.',{exact:true}).waitFor();
 await page.locator('#new-gallery').fill('Synthetic gallery');await page.getByRole('button',{name:'Add gallery'}).click();
 await page.getByText('Created gallery.',{exact:true}).waitFor();
 assert.equal((await x.studioDb.prepare('SELECT count(*) n FROM photo_clients').first()).n,1);
 assert.equal((await x.studioDb.prepare('SELECT count(*) n FROM photo_projects').first()).n,1);
 assert.equal((await x.studioDb.prepare('SELECT count(*) n FROM photo_galleries').first()).n,1);
 assert.equal((await x.paidDb.prepare('SELECT count(*) n FROM photo_studios').first()).n,0);
 const photos=await page.evaluate(()=>[0,1,2].map(i=>{const cv=document.createElement('canvas');cv.width=600;cv.height=420;const c=cv.getContext('2d');c.fillStyle=['#c7bb99','#728e82','#ab846f'][i];c.fillRect(0,0,600,420);c.fillStyle=['#30463a','#68705a','#70413e'][i];c.fillRect(100,66,400,289);c.fillStyle='#f7f4e8';c.font='bold 48px sans-serif';c.fillText('Sample '+(i+1),170,220);return cv.toDataURL('image/png').split(',')[1];}));
 const inputs=photos.map((data,i)=>({name:'synthetic-sample-'+(i+1)+'.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')}));
 await page.locator('#files').setInputFiles(inputs);await page.getByRole('button',{name:'Import proofs'}).click();
 await page.waitForFunction(()=>document.getElementById('status').textContent.includes('3 proofs ready'));await page.waitForFunction(()=>document.querySelectorAll('#proof-grid img').length===3&&[...document.querySelectorAll('#proof-grid img')].every(i=>i.naturalWidth===600));
 assert.equal((await x.studioDb.prepare('SELECT count(*) n FROM photo_proofs').first()).n,3);assert.equal((await x.paidDb.prepare('SELECT count(*) n FROM photo_proofs').first()).n,0);
 const usage=await page.evaluate(async()=>{const r=await fetch('/api/studios/ordinary-fixture/galleries?usage=1');return r.json()});
 assert.equal(usage.allowance.storedPhotos,3);assert.equal(usage.allowance.limitPhotos,100);assert.equal(usage.allowance.limitBytes,1e9);
 await capture(page,'real-eval-gallery');const galleryUrl=page.url();
 await page.locator('#role').selectOption('couple');await page.getByRole('button',{name:'Create private evaluation review'}).click();
 const link=page.getByRole('link',{name:'Open private evaluation review'});await link.waitFor();
 await page.goto(await link.getAttribute('href'));
 try {await page.locator('#grid .proof').first().waitFor({timeout:7000})}catch(e){throw Error('Real evaluation review did not open: '+await page.locator('#status').textContent()+'; requests '+JSON.stringify(x.requests.slice(-8)),{cause:e})}
 await page.waitForFunction(()=>document.querySelectorAll('#grid .proof img').length===3);
 assert.ok(x.requests.some(([method,path])=>method==='GET'&&path==='/api/review/'));assert.ok(!x.requests.some(([method,path])=>method==='GET'&&path==='/api/review'));
 await page.locator('#grid .proof').first().click();await page.getByText('1 of 3 selected').waitFor();
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Approve final list'}).click();
 await page.getByText('Approved. Your studio can now see this exact selection.').waitFor();
 assert.equal((await x.studioDb.prepare('SELECT count(*) n FROM photo_couple_final').first()).n,1);
 await capture(page,'real-eval-approval');
 await page.goto(origin+'/desk/home/');await page.getByRole('link',{name:'Open project Synthetic project'}).click();
 const galleryId=(await x.studioDb.prepare('SELECT id FROM photo_galleries').first()).id;
 await page.waitForFunction(()=>!document.getElementById('studio-tools').hidden);await page.locator('#gallery').selectOption(galleryId);
 const albumLink=page.locator('#album-entry');await albumLink.waitFor();const albumURL=new URL(await albumLink.getAttribute('href'),origin).href;await albumLink.click();
 await page.getByText(/approved. Match each original/).waitFor();
 const approved=(await x.studioDb.prepare('SELECT picks_json FROM photo_couple_final').first()).picks_json;
 const ids=JSON.parse(approved);const {createHash}=await import('node:crypto');const selected=inputs.filter(x=>ids.includes('sha256:'+createHash('sha256').update(x.buffer).digest('hex')));assert.equal(selected.length,1);
 await page.locator('form input[type=file]').setInputFiles(selected);await page.getByRole('button',{name:'Match originals & open editor'}).click();
 await page.getByText('Originals matched. Studio layout will save to your account.',{exact:false}).waitFor();
 async function waitHead(check){for(let i=0;i<120;i++){const row=await x.studioDb.prepare('SELECT revision,layout_json FROM photo_hosted_album_layouts ORDER BY revision DESC LIMIT 1').first();if(row){const data=JSON.parse(row.layout_json);if(check(data))return {revision:row.revision,data};}await new Promise(r=>setTimeout(r,60))}throw Error('Hosted layout did not save: '+await page.locator('#notice').textContent())}
 await page.getByRole('button',{name:'+ Add spread'}).click();
 await page.getByRole('button',{name:'Open spread 2'}).waitFor();await waitHead(d=>d.spreads.length===2);
 for(const spread of [1,2]){
  await page.getByRole('button',{name:'Open spread '+spread}).click();
  const sides=await page.locator('[data-input=side] option').evaluateAll(opts=>opts.map(o=>o.value));
  for(const side of sides){
   await page.locator('[data-input=side]').selectOption(side);
   const frames=await page.locator('[data-input=frame] option').evaluateAll(opts=>opts.map(o=>o.value));
   for(const frame of frames){await page.locator('[data-input=frame]').selectOption(frame);await page.locator('[data-input=photo]').selectOption(ids[0]);await waitHead(d=>d.spreads[spread-1]?.[side]?.boxes?.[Number(frame)]?.id===ids[0]);}
  }
 }
 await page.waitForFunction(()=>[...document.querySelectorAll('.al-stage img')].some(i=>i.naturalWidth>0));
 const persisted=await waitHead(d=>d.spreads.length===2&&d.spreads.every(s=>Object.values(s).filter(p=>p?.boxes).every(p=>p.boxes.every(b=>b.id===ids[0]))));
 assert.equal(await x.paidDb.prepare("SELECT name FROM sqlite_schema WHERE name='photo_hosted_album_layouts'").first(),null);
 const second=await x.newPage();await login(second);await second.waitForURL(origin+'/desk/home/');
 await second.goto(albumURL);await second.getByText(/approved. Match each original/).waitFor();
 await second.locator('form input[type=file]').setInputFiles(selected);await second.getByRole('button',{name:'Match originals & open editor'}).click();
 await second.getByRole('button',{name:'Open spread 2'}).waitFor();
 await second.getByRole('button',{name:'Open spread 2'}).click();
 await second.locator('[data-input=side]').selectOption('left');
 // The approved photo pool is hydrated asynchronously after remount. Wait
 // for its exact saved selection, never treat a transient empty picker as
 // a completed album restore or hide a real persistent restore failure.
 await second.waitForFunction(id=>document.querySelector('[data-input=photo]')?.value===id,ids[0]);
 assert.equal(await second.locator('[data-input=photo]').inputValue(),ids[0]);
 assert.equal((await x.studioDb.prepare('SELECT max(revision) AS rev FROM photo_hosted_album_layouts').first()).rev,persisted.revision);
 await second.close();
 await capture(page,'real-eval-album');
 await page.getByRole('button',{name:'Make proof'}).click();
 try{await page.getByRole('button',{name:'Proofs (1)'}).waitFor({timeout:10000})}catch(e){throw Error('Album freeze: '+await page.locator('.al-status').textContent(),{cause:e})}
 await page.getByRole('button',{name:'Proofs (1)'}).click();
 const downloadPromise=page.waitForEvent('download');await page.getByRole('button',{name:'Download PDF proof'}).click();const download=await downloadPromise;assert.match(download.suggestedFilename(),/album-proof-r1\.pdf$/);
 const pdfPath=await download.path();assert.equal(readFileSync(pdfPath).subarray(0,8).toString(),'%PDF-1.4');
 await capture(page,'real-eval-album-proof');
 assert.equal((await x.studioDb.prepare('SELECT count(*) n FROM photo_album_offers').first()).n,0);
 await x.studioDb.prepare('UPDATE photo_evaluation_grants SET revoked_at=unixepoch() WHERE owner_subject=?').bind(owner).run();
 await page.goto(origin+'/desk/home/');await page.getByText('Your account has no active Studio workspace.',{exact:false}).waitFor();
 assert.equal(await page.locator('#workspace-details').isVisible(),false);
});


test('real owner trial normal booking and directory with actual secure shared session, no team or public workflow', {timeout:120000}, async t=>{
 const x=await fixture(t,true),page=await x.newPage();await login(page);await page.waitForURL(origin+'/desk/home/');
 await page.getByRole('link',{name:'Bookings & calendar'}).waitFor();assert.equal(await page.getByRole('link',{name:'Studio profile, clients and projects'}).isVisible(),true);
 await page.getByRole('link',{name:'Bookings & calendar'}).click();
 await page.getByLabel('New client').waitFor();
 assert.equal(await page.getByRole('button',{name:'Invite to project'}).count(),0);
 assert.equal(await page.getByRole('button',{name:'Request Studio access'}).count(),0);
 assert.equal(await page.getByRole('link',{name:'Team activation & recovery'}).isVisible(),false);
 await page.getByLabel('New client').fill('Fictional trial client');await page.getByRole('button',{name:'Add client',exact:true}).click();
 await page.getByText('Client saved.',{exact:true}).waitFor();
 await page.getByLabel('New project').fill('ಕನ್ನಡ ವಿವಾಹ · Fictional trial wedding');await page.getByRole('button',{name:'Add project',exact:true}).click();
 await page.getByText('Project saved.',{exact:true}).waitFor();
 await page.getByLabel('Client display name').fill('Renamed fictional client');await page.getByRole('button',{name:'Rename client',exact:true}).click();await page.getByText('Client name updated.',{exact:true}).waitFor();
 const editor=page.locator('#editor');
 await editor.locator('[name=ceremony]').fill('Fictional reception');
 await editor.locator('[name=timeZone]').fill('Asia/Kolkata');
 await editor.locator('[name=starts]').fill('2027-01-15T09:00');
 await editor.locator('[name=ends]').fill('2027-01-15T12:00');
 await editor.locator('[name=state]').selectOption('confirmed');
 assert.equal(await editor.locator('input[name=crew]').count(),1);
 assert.equal(await editor.locator('input[name=crew]').inputValue(),owner);
 await page.getByRole('button',{name:'Save ceremony',exact:true}).click();
 await page.getByText('Ceremony saved.',{exact:true}).waitFor();
 const booking=await x.studioDb.prepare('SELECT revision,state,crew FROM photo_booking_history').first();assert.equal(booking.revision,1);assert.equal(booking.state,'confirmed');assert.deepEqual(JSON.parse(booking.crew),[owner]);
 await page.reload();await page.locator('#month').waitFor();await page.locator('#office:not([inert])').waitFor();await page.locator('#month').fill('2027-01');await page.getByText('Fictional reception',{exact:false}).first().waitFor();
 await capture(page,'real-eval-bookings');
 await page.getByRole('link',{name:'Studio directory'}).click();
 await page.getByRole('button',{name:'ಕನ್ನಡ ವಿವಾಹ · Fictional trial wedding',exact:true}).waitFor();
 assert.equal(await page.getByRole('link',{name:'Event workspace'}).count(),0);
 await page.getByRole('button',{name:'ಕನ್ನಡ ವಿವಾಹ · Fictional trial wedding',exact:true}).click();
 await page.getByLabel('Project stage').selectOption('Awaiting approval');
 await page.getByLabel('Internal notes').fill('Synthetic trial notes only');await page.getByRole('button',{name:'Save record',exact:true}).click();
 await page.getByText('Record saved.',{exact:false}).waitFor();
 await page.locator('#directory:not([inert])').waitFor();
 await page.getByLabel('Record type').selectOption('studio');await page.getByLabel('Business name').fill('Fictional evaluation photography');
 await page.getByRole('button',{name:'Save record',exact:true}).click();await page.getByText('Record saved.',{exact:false}).waitFor();
 await page.reload();await page.getByLabel('Record type').waitFor();await page.locator('#directory:not([inert])').waitFor();
 await page.getByLabel('Record type').selectOption('studio');assert.equal(await page.getByLabel('Business name').inputValue(),'Fictional evaluation photography');
 await capture(page,'real-eval-directory');
 assert.ok(x.requests.some(([method,path])=>method==='GET'&&path==='/api/directory/'));
 assert.equal(x.requests.some(([,path])=>/^\/api\/(?:team|assignments|studio-requests|studio-activation)(?:\/|$)/.test(path)),false);
 assert.equal((await x.studioDb.prepare('SELECT COUNT(*) n FROM photo_verified_purchases').first()).n,0);
 assert.equal((await x.studioDb.prepare('SELECT COUNT(*) n FROM photo_team_operators').first()).n,0);
 assert.equal((await x.paidDb.prepare('SELECT COUNT(*) n FROM photo_projects').first()).n,0);
 const otherPage=await x.newPage();await login(otherPage,other);await otherPage.waitForFunction(async id=>{const r=await fetch('/api/auth/get-session');const data=await r.json();return data?.user?.id===id;},other);
 assert.equal((await otherPage.goto(origin+'/desk/directory/')).status(),404);
 await x.studioDb.prepare("UPDATE photo_evaluation_grants SET revoked_at=unixepoch() WHERE studio_id='ordinary-fixture'").run();
 assert.equal((await page.goto(origin+'/desk/directory/')).status(),404);
 assert.equal((await x.studioDb.prepare('SELECT COUNT(*) n FROM photo_directory_cards').first()).n,2);
});

test('real owner evaluation private event workspace: pinned proof records, no guest delivery, actual lease', {timeout:120000}, async t=>{
 const x=await fixture(t,true,true),page=await x.newPage();
 page.on('dialog',d=>d.accept());
 await login(page);await page.waitForURL(origin+'/desk/home/');
 await page.getByRole('link',{name:'Event workspace'}).waitFor();
 await page.getByRole('link',{name:'Create your first project'}).click();
 await page.waitForFunction(()=>!document.getElementById('studio-tools').hidden);
 await page.locator('#new-client').fill('Fictional event client');await page.getByRole('button',{name:'Add client'}).click();await page.getByText('Created client.',{exact:true}).waitFor();
 await page.locator('#new-project').fill('Fictional event project');await page.getByRole('button',{name:'Add project'}).click();await page.getByText('Created project.',{exact:true}).waitFor();
 await page.locator('#new-gallery').fill('Fictional wedding gallery');await page.getByRole('button',{name:'Add gallery'}).click();await page.getByText('Created gallery.',{exact:true}).waitFor();
 const photos=await page.evaluate(()=>[0,1].map(i=>{const cv=document.createElement('canvas');cv.width=600;cv.height=420;const c=cv.getContext('2d');c.fillStyle=['#c7bb99','#728e82'][i];c.fillRect(0,0,600,420);c.fillStyle=['#30463a','#68705a'][i];c.fillRect(100,66,400,289);c.fillStyle='#f7f4e8';c.font='bold 48px sans-serif';c.fillText('Sample '+(i+1),170,220);return cv.toDataURL('image/png').split(',')[1];}));
 await page.locator('#files').setInputFiles(photos.map((bytes,i)=>({name:'synthetic-event-'+(i+1)+'.png',mimeType:'image/png',buffer:Buffer.from(bytes,'base64')})));
 await page.getByRole('button',{name:'Import proofs'}).click();await page.waitForFunction(()=>document.getElementById('status').textContent.includes('2 proofs ready'));
 const gallery=(await x.studioDb.prepare('SELECT id FROM photo_galleries').first()).id;
 const current=await x.studioDb.prepare('SELECT version,items_json FROM photo_gallery_revisions ORDER BY version DESC LIMIT 1').first();
 async function revise(expected,items){return page.evaluate(async ({gallery,expected,items,owner})=>{const response=await fetch('/api/studios/ordinary-fixture/galleries/'+encodeURIComponent(gallery)+'/revisions',{method:'POST',headers:{'content-type':'application/json','x-studio-context':encodeURIComponent(owner)},body:JSON.stringify({expectedVersion:expected,items})});return response.status},{gallery,expected,items,owner});}
 const pinned=[...JSON.parse(current.items_json),{assetId:'synthetic-pending-proof',fileName:'Pending synthetic proof.png',ceremony:'Fictional wedding'}];
 assert.equal(await revise(current.version,pinned),201);
 const version=current.version+1;
 await page.goto(origin+'/desk/events/');
 await page.getByText('Owner evaluation verified.',{exact:false}).waitFor();
 assert.equal(await page.locator('body').getAttribute('data-event-mode'),'evaluation-records');
 assert.match(await page.locator('#event-gallery-info').textContent(),new RegExp('2 of 3 proof records in revision '+version));
 assert.equal(await page.getByRole('link',{name:/Private event QR|Guest photo/}).count(),0);
 await capture(page,'real-eval-event-empty');
 await page.locator('#event-minutes').fill('35');await page.getByRole('button',{name:'Create record',exact:true}).click();
 await page.getByText('Event record created. No guest links or releases.',{exact:true}).waitFor();
 await page.locator('#event-content:not([inert])').waitFor();
 const event=await x.studioDb.prepare('SELECT code,version,closed_at FROM photo_evaluation_events').first();assert.equal(event.version,version);assert.equal(event.closed_at,null);
 assert.equal(await page.getByRole('heading',{name:'Pinned revision proof status'}).isVisible(),true);
 assert.equal(await page.getByText('Missing proof record',{exact:true}).count(),1);
 await page.waitForFunction(()=>document.querySelectorAll('.event-proof img').length===2&&[...document.querySelectorAll('.event-proof img')].every(i=>i.naturalWidth===600));
 assert.equal(await page.getByText('Stored proof record',{exact:true}).count(),2);
 assert.equal(await page.getByRole('button',{name:/Copy event link|Find request|Release proof|Allow download/}).count(),0);
 assert.equal(await page.getByRole('textbox',{name:'Guest request code'}).count(),0);
 assert.equal(await page.locator('a[href^="/photos"], img[alt="Event QR"]').count(),0);
 await capture(page,'real-eval-event-detail');
 // A new revision must not silently retarget an already created record.
 assert.equal(await revise(version,pinned.slice(0,1)),201);
 await page.getByRole('button',{name:'Refresh access'}).click();
 await page.getByText('Internal event record refreshed.',{exact:true}).waitFor();
 await page.getByText('Current gallery revision '+(version+1)+' is separate.',{exact:false}).waitFor();
 assert.equal(await page.locator('.event-proof').count(),3);
 await page.getByRole('button',{name:'All events'}).click();
 await page.getByRole('button',{name:/Open record Fictional wedding gallery/}).waitFor();
 await capture(page,'real-eval-event-history');
 await page.getByRole('button',{name:/Open record Fictional wedding gallery/}).click();
 await page.getByRole('button',{name:'Close record'}).waitFor();await page.locator('#event-content:not([inert])').waitFor();
 await page.getByRole('button',{name:'Close record'}).click();await page.getByText('Event record closed.',{exact:true}).waitFor();
 await page.getByText('Historical event record retained. No guest access is available.',{exact:true}).waitFor();
 await page.reload();await page.getByText('Owner evaluation verified.',{exact:false}).waitFor();
 await page.locator('.event-state[data-state=closed]').waitFor();
 assert.equal(await page.getByRole('button',{name:/Open record Fictional wedding gallery/}).count(),0);
 assert.ok((await x.studioDb.prepare('SELECT closed_at FROM photo_evaluation_events WHERE code=?').bind(event.code).first()).closed_at>0);
 assert.ok(x.requests.some(([method,path])=>method==='POST'&&path==='/api/events/'));
 assert.equal(x.requests.some(([,path])=>path==='/api/events'||path.startsWith('/photos/')||/\/api\/events\/.*\/(?:request|release|preview|download)(?:\/|$)/.test(path)),false);
 assert.equal(await x.studioDb.prepare("SELECT name FROM sqlite_schema WHERE name='photo_guest_requests'").first(),null);
 assert.equal((await x.paidDb.prepare('SELECT count(*) n FROM photo_studios').first()).n,0);
 const otherPage=await x.newPage();await login(otherPage,other);await otherPage.waitForFunction(async id=>{const r=await fetch('/api/auth/get-session');const d=await r.json();return d?.user?.id===id},other);
 assert.equal((await otherPage.goto(origin+'/desk/events/')).status(),404);
 await x.studioDb.prepare("UPDATE photo_evaluation_grants SET revoked_at=unixepoch() WHERE studio_id='ordinary-fixture'").run();
 assert.equal((await page.goto(origin+'/desk/events/')).status(),404);
 assert.equal((await x.studioDb.prepare('SELECT count(*) n FROM photo_evaluation_events').first()).n,1);
});

test('actual owner directory restores exact record only after fresh session, capability navigation and no prior account leak', {timeout:120000}, async t=>{
 const x=await fixture(t,true,true),page=await x.newPage();
 await login(page);await page.waitForURL(origin+'/desk/home/');
 await page.getByRole('link',{name:'Create your first project'}).click();await page.waitForFunction(()=>!document.getElementById('studio-tools').hidden);
 await page.locator('#new-client').fill('Fictional directory family');await page.getByRole('button',{name:'Add client'}).click();await page.getByText('Created client.',{exact:true}).waitFor();
 for(const title of ['Fictional first project','Fictional second project']){
  await page.locator('#new-project').fill(title);await page.getByRole('button',{name:'Add project'}).click();await page.getByText('Created project.',{exact:true}).waitFor();
 }
 await page.goto(origin+'/desk/directory/');
 await page.getByRole('link',{name:'Event workspace'}).waitFor();
 assert.equal(await page.getByRole('link',{name:'Event workspace'}).getAttribute('href'),'/desk/events/');
 await page.getByLabel('Search names').waitFor();await page.locator('#directory:not([inert])').waitFor();
 await page.getByLabel('Search names').fill('second');await page.getByRole('button',{name:'Search directory'}).click();
 await page.locator('#directory:not([inert])').waitFor();
 await page.getByRole('button',{name:'Fictional second project'}).click();
 await page.getByLabel('Internal notes').fill('Fictional private saved notes');
 await page.getByRole('button',{name:'Save record'}).click();
 await page.getByText('Record saved.',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Refresh access'}).click();
 await page.getByText('Directory access refreshed. Selected record reopened.',{exact:true}).waitFor();
 assert.equal(await page.getByLabel('Search names').inputValue(),'second');
 assert.equal(await page.getByLabel('Internal notes').inputValue(),'Fictional private saved notes');
 assert.equal(await page.locator('.directory-record-button[aria-current=true]').textContent(),'Fictional second project');
 await page.setViewportSize({width:390,height:844});
 assert.ok(await page.evaluate(()=>{const rail=document.querySelector('.studio-rail'),links=[...rail.querySelectorAll('nav a')];return rail.getBoundingClientRect().height<=145&&links.length===5&&links.every(a=>a.getBoundingClientRect().height>=44&&a.getBoundingClientRect().width>=44)}),'compact phone navigation');
 await page.setViewportSize({width:320,height:844});
 assert.ok(await page.evaluate(()=>{const strip=document.querySelector('.studio-rail nav ul');return strip.scrollWidth<=strip.clientWidth+1}),'all five navigation labels fit 320px');
 await capture(page,'real-eval-directory-restored-context');
 // Same already-open browser page sees a different real verified session
 // on the next fresh read. Previously displayed owner details must disappear.
 const otherPage=await x.newPage();await login(otherPage,other);
 await otherPage.waitForFunction(async id=>{const r=await fetch('/api/auth/get-session');const d=await r.json();return d?.user?.id===id},other);
 const cookies=(await otherPage.context().cookies(origin)).filter(c=>c.name==='__Secure-better-auth.session_token');assert.equal(cookies.length,1);
 await page.context().addCookies(cookies);
 await page.getByRole('button',{name:'Refresh access'}).click();
 await page.getByText('Evaluation directory access is unavailable.',{exact:false}).waitFor();
 assert.equal(await page.getByLabel('Internal notes').count(),0);
 assert.equal(await page.getByText('Fictional second project',{exact:true}).count(),0);
 assert.equal(await page.getByRole('link',{name:'Event workspace'}).count(),0);
 assert.equal((await x.studioDb.prepare("SELECT json_extract(details,'$.notes') AS notes FROM photo_directory_cards").first()).notes,'Fictional private saved notes');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium} from 'playwright';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

// Distinct current native owned private preview navigation, not section reorder.
// The actual existing V4 fixture release is local only; no published route.
const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';
const section=(id,title,enabled=true)=>({id,type:'text',title,text:'Fictional note '+id,enabled});
const seed=[section('third','Story'),section('hidden-note','Private hidden note',false),section('first','Story'),section('second','Story (1)')];
const visible=['third','first','second'].map(id=>'guest-section-'+id);

test('Actual ordinary V4 private preview sequential keyboard navigation and distinct accessible link names',{timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),INVITATION_NAVIGATION_RELEASE:JSON.stringify({version:4,approvalRef:'fixture-reviewed',effectiveAt:1,templates:['classic-ivory']})};
 const {outputFiles}=await build({entryPoints:[resolve(root,'workers/application/index.mjs')],bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outbound=[],outside=[],unexpected=[],errors=[];let runtime,browser,context;
 t.after(async()=>{const failures=[];const clean=async action=>{try{await action();}catch(error){failures.push(error);}};if(context)await clean(()=>context.close());if(browser)await clean(()=>browser.close());if(runtime)await clean(()=>runtime.dispose());await clean(()=>assert.deepEqual(outbound,[]));if(failures.length)throw new AggregateError(failures,'Private navigation local fixture cleanup failed');});
 runtime=new Miniflare(convertV4MiniflareOptions({workers:[{name:'app-fixture',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,d1Databases:['DB'],r2Buckets:{DRAFTS:'owned',PUBLISHED_HTML:'live',PUBLIC_ASSETS:'assets'},outboundService:'no-egress'},{name:'no-egress',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(request,env){return env.RECORD.fetch(request)}}',serviceBindings:{RECORD(request){outbound.push(new URL(request.url).hostname);return new Response(null,{status:502});}}}]}));
 const app=await runtime.getWorker('app-fixture'),db=await runtime.getD1Database('DB','app-fixture');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']){const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));}
 const json=async(response,status)=>{assert.equal(response.status,status,await response.clone().text());return response.json();};
 const post=(path,data,cookie)=>app.fetch(origin+path,{method:'POST',redirect:'manual',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)});
 const email='fictional-private-navigation@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await post('/api/auth/sign-up/email',{name:'Fictional navigation owner',email,password}),200);
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());assert.equal(mail.email,email);assert.equal(new URL(mail.url).origin,origin);
 const verified=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const signed=await post('/api/auth/sign-in/email',{email,password});assert.equal(signed.status,200);const cookie=signed.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await signed.body?.cancel();
 const session=await json(await app.fetch(origin+'/api/auth/get-session',{headers:{cookie}}),200);assert.equal(session.user.emailVerified,true);assert.equal(session.user.email,email);
 const blank=await json(await post('/api/invitations',{templateId:'classic-ivory'},cookie),201),api='/api/invitations/'+blank.id,preview='/preview/'+blank.id+'/';
 const saved=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify({version:blank.version,draft:{...blank.draft,title:'Fictional accessible navigation',sections:seed}})}),200);
 assert.equal(saved.draft._versions.renderer,4);assert.deepEqual(saved.draft.sections.map(x=>x.id),seed.map(x=>x.id));
 const snapshot=async()=>{const row=await db.prepare('SELECT owner_id,template_id,draft_version AS version,draft FROM invitations WHERE id=?').bind(blank.id).first();assert.equal(row.owner_id,session.user.id);assert.equal(row.template_id,'classic-ivory');return {version:row.version,draft:JSON.parse(row.draft)};};
 const initial=await snapshot();assert.equal(initial.version,saved.version);assert.deepEqual(initial.draft,saved.draft);
 assert.ok(process.env.LOCAL_CHROMIUM,'Use designated existing Chromium');browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',javaScriptEnabled:false,serviceWorkers:'block'});
 const requests=[];
 await context.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());if(url.origin!==origin){outside.push(url.origin);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/\.(?:mp3|wav|ogg|m4a)$/i.test(url.pathname))return route.abort();
  if(req.method()!=='GET'||url.pathname!==preview||url.search){unexpected.push(req.method()+' '+url.pathname);return route.abort();}
  const response=await app.fetch(req.url(),{headers:{cookie},redirect:'manual'});requests.push(response.status);
  return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 const open=async()=>{await page.goto('about:blank');const r=await page.goto(origin+preview);assert.equal(r.status(),200);};
 const active=()=>page.evaluate(()=>({tag:document.activeElement?.tagName,id:document.activeElement?.id,href:document.activeElement?.getAttribute('href'),text:document.activeElement?.textContent?.trim()}));
 await open();
 const nav=page.getByRole('navigation',{name:'Invitation sections',exact:true}),links=nav.getByRole('link');
 const anchors=await links.evaluateAll(nodes=>nodes.map(a=>({href:a.getAttribute('href'),label:a.textContent.trim()})));
 const accessible=await nav.ariaSnapshot();
 const rendered=await page.locator('section[id^="guest-section-"]').evaluateAll(nodes=>nodes.map(x=>x.id));
 const tabbed=[];for(let i=0;i<anchors.length+1;i++){await page.keyboard.press('Tab');tabbed.push(await active());}
 const activated=[];
 // Last tab is activated first; reopen the same actual GET for the earlier
 // targets so each activation starts at the real keyboard tab order, never focus().
 for(const index of [2,0,1]){
  if(index!==2){await open();for(let i=0;i<index+2;i++)await page.keyboard.press('Tab');}
  const source=await active();await page.keyboard.press('Enter');const destination=await active();
  activated.push({source:source.href,hash:new URL(page.url()).hash,targetId:destination.id,targetTag:destination.tag});
 }
 const names=anchors.map(x=>x.label),duplicateLabels=names.filter((label,index)=>names.indexOf(label)!==index),counts={};for(const label of new Set(names))counts[label]=await nav.getByRole('link',{name:label,exact:true}).count();
 // Preserve complete observed traversal/target receipt before the final label oracle.
 t.diagnostic(JSON.stringify({anchorOrder:anchors,accessible,rendered,tabbed,activated,duplicateLabels,counts}));
 assert.deepEqual(anchors.map(x=>x.href),visible.map(id=>'#'+id));assert.deepEqual(rendered,visible);
 assert.equal(tabbed[0].href,'#invitation');assert.deepEqual(tabbed.slice(1).map(x=>x.href),visible.map(id=>'#'+id));
 assert.deepEqual(activated.map(item=>item.source),[visible[2],visible[0],visible[1]].map(id=>'#'+id));
 for(const item of activated){assert.equal(item.hash,item.source);assert.equal(item.targetId,item.source.slice(1));assert.equal(item.targetTag,'SECTION');}
 for(const id of visible)assert.equal(await page.locator('[id="'+id+'"]').count(),1);
 assert.equal(await page.locator('#guest-section-hidden-note').count(),0);assert.equal(await nav.getByRole('link',{name:'Private hidden note',exact:true}).count(),0);
 assert.deepEqual(await snapshot(),initial);assert.deepEqual(requests,[200,200,200]);assert.deepEqual(outside,[]);assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 assert.equal((await db.prepare('SELECT count(*) AS n FROM payment_orders').first()).n,0);assert.equal((await db.prepare('SELECT count(*) AS n FROM publication_live').first()).n,0);
 assert.deepEqual(duplicateLabels,[],'Distinct visible section targets need distinguishable accessible link names');
});

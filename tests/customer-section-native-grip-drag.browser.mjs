import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,sep} from 'node:path';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {chromium,expect} from '@playwright/test';
import {readAuthEmail} from '../workers/application/auth-email.mjs';

// REQ016 bounded native-local private V4 proof of the existing HTML5 drag grip.
// #297 already covers pointer button, keyboard, emulated tap and published parity.
// No payment, real user, actual publication or physical-touch claim.
const root=fileURLToPath(new URL('../',import.meta.url));
const dist=resolve(root,'dist'),origin='https://localhost:8788';
const textSection=(id,title,enabled=true)=>({id,type:'text',title,text:'Fictional '+title,enabled});
const seed=[textSection('first','Arrival note'),textSection('move','Private note',false),textSection('third','Programme note'),textSection('fourth','Departure note')];

for(const mode of ['desktop-pointer','mobile-emulated-touch'])test('REQ016 native ordinary section grip drag '+mode+' preserves exact private V4 order',{timeout:120000},async t=>{
 const bindings={
  APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  INVITATION_NAVIGATION_RELEASE:JSON.stringify({version:4,approvalRef:'fixture-reviewed',effectiveAt:1,templates:['classic-ivory']}),

 };
 const {outputFiles}=await build({entryPoints:[resolve(root,'workers/application/index.mjs')],bundle:true,write:false,
  platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outbound=[];
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'app-fixture',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
   modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,d1Databases:['DB'],
   r2Buckets:{DRAFTS:'owned',PUBLISHED_HTML:'live',PUBLIC_ASSETS:'assets'},outboundService:'no-egress'},
  {name:'no-egress',compatibilityDate:'2026-12-10',modules:true,
   script:'export default { fetch(request, env) { return env.RECORD.fetch(request); } }',
   serviceBindings:{RECORD(request){outbound.push(new URL(request.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 t.after(async()=>{await runtime.dispose();assert.deepEqual(outbound,[]);});
 const app=await runtime.getWorker('app-fixture'),db=await runtime.getD1Database('DB','app-fixture');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql']){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 const json=async(response,status)=>{assert.equal(response.status,status,await response.clone().text());return response.json();};
 const post=(path,data,cookie)=>app.fetch(origin+path,{method:'POST',redirect:'manual',headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)});
 const email='fictional-reorder@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await post('/api/auth/sign-up/email',{name:'Fictional reorder owner',email,password}),200);
 const captured=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first();
 assert.ok(captured);
 const verification=await readAuthEmail(bindings,captured);assert.equal(verification.email,email);
 assert.equal(new URL(verification.url).origin,origin);
 const verified=await app.fetch(verification.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const signed=await post('/api/auth/sign-in/email',{email,password});
 const cookie=signed.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];
 await json(signed,200);
 const blank=await json(await post('/api/invitations',{templateId:'classic-ivory'},cookie),201);
 const api='/api/invitations/'+blank.id;
 const currentSeed=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},
  body:JSON.stringify({version:blank.version,draft:{...blank.draft,title:'Fictional section order',sections:seed}})}),200);
 assert.equal(currentSeed.draft._versions.renderer,4);
 const readDraft=async()=>json(await app.fetch(origin+api,{headers:{cookie}}),200);
 const browser=await chromium.launch({...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:mode==='desktop-pointer'?1440:390,height:mode==='desktop-pointer'?1200:1600},reducedMotion:'reduce',hasTouch:mode==='mobile-emulated-touch',isMobile:mode==='mobile-emulated-touch'});
 t.after(()=>context.close());
 const errors=[],outside=[],writes=[],unexpected=[];
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 await context.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin!==origin){outside.push(url.origin);return route.abort();}
  if(['image','media'].includes(req.resourceType())||/\.(?:mp3|wav|ogg|m4a)$/i.test(url.pathname))return route.abort();
  if(url.pathname.startsWith('/api/')){
   if(!['GET','HEAD'].includes(req.method()) && !(req.method()==='PUT'&&url.pathname===api)){
    unexpected.push(req.method()+' '+url.pathname);return route.abort();
   }
   if(req.method()==='PUT')writes.push(req.postDataJSON());
   const headers={cookie,origin},type=req.headers()['content-type'];if(type)headers['content-type']=type;
   const invContext=req.headers()['x-invitation-context'];if(invContext!==undefined)headers['x-invitation-context']=invContext;
   const response=await app.fetch(req.url(),{method:req.method(),headers,redirect:'manual',body:req.postDataBuffer()||undefined});
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  }
  let file=resolve(dist,'.'+decodeURIComponent(url.pathname));
  if(!file.startsWith(dist+sep))return route.abort();
  try{if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}
  catch{return route.fulfill({status:404,body:'Not present in existing static fixture'});}
 });
 await page.goto(origin+'/app/?invitation='+blank.id);
 await expect(page.getByRole('heading',{name:'Edit invitation'})).toBeVisible();
 const rows=page.locator('#section-list > [data-section]');
 const row=id=>page.locator('#section-list > [data-section="'+id+'"]');
 const control=(id,direction)=>row(id).locator('[data-action="section-'+direction+'"]');
 const order=()=>rows.evaluateAll(nodes=>nodes.map(x=>x.dataset.section));
 const status=page.locator('#section-move-status');
 const save=async expected=>{
  await page.getByRole('button',{name:'Save changes',exact:true}).click();
  await expect(page.locator('#save-state')).toHaveText('Saved');
  const record=await readDraft(),stored=await db.prepare('SELECT draft_version AS version,draft FROM invitations WHERE id=?').bind(blank.id).first();
  assert.equal(record.version,stored.version);assert.deepEqual(record.draft,JSON.parse(stored.draft));
  assert.deepEqual(record.draft.sections.map(x=>x.id),expected);
  const original=new Map(currentSeed.draft.sections.map(x=>[x.id,x]));
  for(const item of record.draft.sections)assert.deepEqual(item,original.get(item.id));
  return record;
 };
 const grip=id=>row(id).locator('[data-drag-section="'+id+'"]');
 const trace=async()=>page.evaluate(()=>window.fixtureDragEvents.slice());
 const resetTrace=async()=>page.evaluate(()=>{window.fixtureDragEvents.length=0;});
 await page.evaluate(()=>{
  const events=[];Object.defineProperty(window,'fixtureDragEvents',{value:events});
  for(const type of ['dragstart','dragover','drop','dragend','touchstart','touchmove','touchend','touchcancel'])document.addEventListener(type,e=>{
   const el=e.target instanceof Element?e.target:null;
   events.push({type,trusted:e.isTrusted,grip:el?.closest('[data-drag-section]')?.getAttribute('data-drag-section')||null,card:el?.closest('#section-list > [data-section]')?.getAttribute('data-section')||null});
  },true);
 });
 const initial=['first','move','third','fourth'];
 assert.deepEqual(await order(),initial);
 const before=await readDraft();
 assert.deepEqual(before.draft.sections,currentSeed.draft.sections);
 await expect(page.locator('#save-state')).toHaveText('Saved');
 const oldWrites=writes.length;
 if(mode==='mobile-emulated-touch'){
  // Bounded emulated touch grip diagnostic (not the existing Move button tap
  // or physical-device acceptance). Send native Chromium touch inputs; do not
  // synthesize HTML5 drop or invoke page script mutation.
  const source=grip('third'),target=grip('fourth');
  await source.evaluate(el=>{const r=el.getBoundingClientRect();scrollBy({top:r.top-120,behavior:'instant'});});
  const from=await source.boundingBox(),to=await target.boundingBox(),viewport=page.viewportSize();
  assert.ok(from&&to&&viewport);
  const x1=from.x+from.width/2,y1=from.y+from.height/2,x2=to.x+to.width/2,y2=to.y+to.height/2;
  assert.ok(x1>=0&&x1<viewport.width&&x2>=0&&x2<viewport.width&&y1>=0&&y1<viewport.height&&y2>=0&&y2<viewport.height,JSON.stringify({from,to,viewport}));
  const cdp=await context.newCDPSession(page);
  try{
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x1,y:y1,id:1}]});
   await page.waitForTimeout(500);
   for(let step=1;step<=8;step++){
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x1+(x2-x1)*step/8,y:y1+(y2-y1)*step/8,id:1}]});
    await page.waitForTimeout(25);
   }
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }finally{await cdp.detach();}
  await page.waitForTimeout(850);
  const mobileObserved={events:await trace(),order:await order(),writes:writes.length,status:await status.textContent()};
  t.diagnostic('EMULATED_GRIP_TOUCH '+JSON.stringify(mobileObserved));
  assert.ok(mobileObserved.events.some(e=>e.type==='touchstart'&&e.grip==='third'&&e.trusted),'native emulated touch did not reach exact grip');
  assert.deepEqual(mobileObserved.order,['first','move','fourth','third'],'native emulated grip drag did not reorder');
  const saved=await save(mobileObserved.order);
  assert.equal(saved.version,before.version+1);assert.equal(writes.length,oldWrites+1);
  await page.reload();await expect(rows).toHaveCount(4);assert.deepEqual(await order(),mobileObserved.order);
  assert.deepEqual(await readDraft(),saved);
  assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
  return;
 }
 // Native grip drag to a clearly non-list control: the HTML5 gesture ends,
 // but no accepted drop is possible, so the ordinary editor stays unchanged.
 await grip('first').dragTo(page.getByRole('button',{name:'Add section',exact:true}));
 await expect(status).toHaveText('Order unchanged. Drop onto another section in this list, or use Move up and Move down.');
 const cancelled=await trace();
 assert.ok(cancelled.some(e=>e.type==='dragstart'&&e.grip==='first'&&e.trusted),JSON.stringify(cancelled));
 assert.ok(cancelled.some(e=>e.type==='dragend'&&e.trusted),JSON.stringify(cancelled));
 assert.equal(cancelled.some(e=>e.type==='drop'&&e.card!==null),false,JSON.stringify(cancelled));
 assert.deepEqual(await order(),initial);assert.equal(await page.locator('#section-list [data-drop-here]').count(),0);
 await expect(page.locator('#save-state')).toHaveText('Saved');
 // Allow the existing edit debounce interval to run without user changes.
 await page.waitForTimeout(850);
 assert.equal(writes.length,oldWrites);assert.deepEqual(await readDraft(),before);
 const unchanged=await db.prepare('SELECT draft_version AS version,draft FROM invitations WHERE id=?').bind(blank.id).first();
 assert.equal(unchanged.version,before.version);assert.deepEqual(JSON.parse(unchanged.draft),before.draft);
 await resetTrace();
 // Move one visible section onto the adjacent visible card using the native
 // grip, then verify actual guest reading order changes while the hidden
 // section remains unchanged. This is not the #297 arrow action route.
 await grip('third').dragTo(grip('fourth'));
 const after=['first','move','fourth','third'];
 await expect(status).toHaveText('Section moved to position 4 of 4.');
 assert.deepEqual(await order(),after);assert.equal(await page.locator('#section-list [data-drop-here]').count(),0);
 await expect(row('move').getByLabel('Show this section')).not.toBeChecked();
 await expect(control('third','down')).toBeDisabled();await expect(control('third','up')).toBeFocused();
 const completed=await trace();
 assert.ok(completed.some(e=>e.type==='dragstart'&&e.grip==='third'&&e.trusted),JSON.stringify(completed));
 assert.ok(completed.some(e=>e.type==='drop'&&e.card==='fourth'&&e.trusted),JSON.stringify(completed));
 // The actual single ordinary CAS ACK preserves every section value and ID.
 const saved=await save(after);assert.equal(saved.version,before.version+1);assert.equal(writes.length,oldWrites+1);
 assert.deepEqual(writes.at(-1).draft.sections,saved.draft.sections);
 await page.reload();await expect(rows).toHaveCount(4);assert.deepEqual(await order(),after);
 assert.deepEqual(await readDraft(),saved);assert.equal(writes.length,oldWrites+1);
 const response=await app.fetch(origin+'/preview/'+blank.id+'/',{headers:{cookie}});
 assert.equal(response.status,200);const markup=await response.text();
 const visible=after.filter(id=>id!=='move').map(id=>'guest-section-'+id);
 const parsed=await page.evaluate(html=>{
  const doc=new DOMParser().parseFromString(html,'text/html');
  const ids=[...doc.querySelectorAll('[id]')].map(x=>x.id);
  return {ids,sections:[...doc.querySelectorAll('section[id^="guest-section-"]')].map(x=>x.id),
   targets:[...doc.querySelectorAll('a[href^="#guest-section-"]')].map(x=>x.getAttribute('href').slice(1))};
 },markup);
 assert.deepEqual(parsed.sections,visible);assert.deepEqual(parsed.targets,visible);
 for(const id of parsed.targets)assert.equal(parsed.ids.filter(x=>x===id).length,1);
 assert.ok(!parsed.ids.includes('guest-section-move'));assert.ok(!markup.includes('Fictional Private note'));
 assert.equal((await db.prepare('SELECT count(*) AS n FROM payment_orders').first()).n,0);
 assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
 t.diagnostic('Native drag/cancel events '+JSON.stringify({cancelled,completed,visible,acknowledgedWrites:writes.length}));
 t.diagnostic('Real ordinary grip canceled outside list leaves exact D1 unchanged, accepted native grip drop changes visible section order while preserving hidden content and stable identity; one real save, reload and private V4 preview parity. No published/physical touch/fixed-position claim; #297 prior evidence unchanged.');
});

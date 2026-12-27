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

// AT-A03 bounded top-level event details proof. Existing customer editor, private
// V4 preview, genuine disposable native Worker/D1, no payment/publication.
const root=fileURLToPath(new URL('../',import.meta.url));
const dist=resolve(root,'dist'),origin='https://localhost:8788';
const seed=[{id:'stable-note',type:'text',title:'Fictional welcome',text:'Unrelated stable fictional text',enabled:true}];

test('AT-A03 native optional V4 event details populate replace clear and preserve conditional navigation',{timeout:150000},async t=>{
 const bindings={
  APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  INVITATION_NAVIGATION_RELEASE:JSON.stringify({version:4,approvalRef:'fixture-reviewed',effectiveAt:1,templates:['classic-ivory']})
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
 const email='fictional-event-details@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(await post('/api/auth/sign-up/email',{name:'Fictional event details owner',email,password}),200);
 const captured=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first();
 assert.ok(captured);
 const verification=await readAuthEmail(bindings,captured);assert.equal(verification.email,email);
 assert.equal(new URL(verification.url).origin,origin);
 const verified=await app.fetch(verification.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const signed=await post('/api/auth/sign-in/email',{email,password});
 const cookie=signed.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];
 await json(signed,200);
 const owner=(await json(await app.fetch(origin+'/api/auth/get-session',{headers:{cookie}}),200)).user;
 assert.equal(owner.emailVerified,true);assert.equal(typeof owner.id,'string');assert.ok(owner.id);
 const blank=await json(await post('/api/invitations',{templateId:'classic-ivory'},cookie),201);
 const api='/api/invitations/'+blank.id;
 const currentSeed=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie,'content-type':'application/json'},
  body:JSON.stringify({version:blank.version,draft:{...blank.draft,title:'Fictional event details fixture',description:'Unrelated stable description',sections:seed}})}),200);
 assert.equal(currentSeed.draft._versions.renderer,4);
 const readDraft=async()=>json(await app.fetch(origin+api,{headers:{cookie}}),200);
 assert.ok(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,'Use the existing designated Chromium');
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
 t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',hasTouch:false});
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
   const invitationContext=req.headers()['x-invitation-context'];
   if(invitationContext!==undefined)headers['x-invitation-context']=invitationContext;
   const response=await app.fetch(req.url(),{method:req.method(),headers,redirect:'manual',body:req.postDataBuffer()||undefined});
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  }
  let file=resolve(dist,'.'+decodeURIComponent(url.pathname));
  if(!file.startsWith(dist+sep))return route.abort();
  try{if((await stat(file)).isDirectory())file=resolve(file,'index.html');return route.fulfill({path:file});}
  catch{return route.fulfill({status:404,body:'Not present in existing static fixture'});}
 });
 // Document navigation is not completion of the actual customer editor's
 // asynchronous list and selected-detail reads. Observe both genuine native
 // responses and the visible editor, never fabricate a saved/list receipt.
 const ready=async(navigate,expected)=>{
  const match=path=>r=>new URL(r.url()).pathname===path&&r.request().method()==='GET';
  const [listResponse,detailResponse]=await Promise.all([
   page.waitForResponse(match('/api/invitations')),page.waitForResponse(match(api)),navigate()
  ]);
  assert.equal(await listResponse.request().headerValue('x-invitation-context'),encodeURIComponent(owner.id));
  assert.equal(listResponse.status(),200);const list=await listResponse.json();
  assert.equal(list.ownerId,owner.id);const item=list.invitations.find(x=>x.id===blank.id);
  assert.ok(item);assert.equal(item.version,expected.version);assert.deepEqual(item.draft,expected.draft);
  assert.equal(detailResponse.status(),200);const detail=await detailResponse.json();
  assert.equal(detail.id,blank.id);assert.equal(detail.version,expected.version);assert.deepEqual(detail.draft,expected.draft);
  await expect(page.getByRole('heading',{name:'Edit invitation'})).toBeVisible();
  t.diagnostic('Actual native list receipt and exact selected detail/editor ready at draft version '+expected.version);
 };
 await ready(()=>page.goto(origin+'/app/?invitation='+blank.id),currentSeed);
 const form=page.locator('#editor #draft-form');
 const fields=Object.fromEntries(['eventDate','eventTime','venue','address'].map(name=>[name,form.locator('[name="'+name+'"]')]));
 let version=currentSeed.version,expected=structuredClone(currentSeed.draft);
 const ack=async(name,value)=>{
  const responsePromise=page.waitForResponse(r=>new URL(r.url()).pathname===api&&r.request().method()==='PUT');
  await fields[name].fill(value);
  await expect(fields[name]).toHaveValue(value);
  const response=await responsePromise;assert.equal(response.status(),200);const saved=await response.json();
  expected[name]=value;assert.equal(saved.version,++version);assert.deepEqual(saved.draft,expected);
  await expect(page.locator('#save-state')).toHaveText('Saved');
  const current=await readDraft();assert.equal(current.version,version);assert.deepEqual(current.draft,expected);
  const stored=await db.prepare('SELECT draft_version AS version,draft FROM invitations WHERE id=?').bind(blank.id).first();
  assert.equal(stored.version,version);assert.deepEqual(JSON.parse(stored.draft),expected);
 };
 const dateLabels={'2028-02-29':'Tuesday, 29 February 2028','2028-03-01':'Wednesday, 1 March 2028'};
 const timeLabels={'23:45':'11:45 PM','00:05':'12:05 AM'};
 const preview=async()=>{
  const response=await app.fetch(origin+'/preview/'+blank.id+'/',{headers:{cookie}});
  assert.equal(response.status,200);
  const markup=await response.text();
  assert.doesNotMatch(markup,/<(?:img|audio|video|script)\b/i);
  const observed=await page.evaluate(html=>{
   const doc=new DOMParser().parseFromString(html,'text/html');
   const details=doc.querySelector('#guest-details'),ids=[...doc.querySelectorAll('[id]')].map(e=>e.id);
   const fields=details?[...details.querySelectorAll('dt')].map(dt=>{
    const dd=dt.nextElementSibling,time=dd.querySelector('time');
    return {label:dt.textContent,value:dd.textContent,datetime:time?.getAttribute('datetime')??null};
   }):[];
   return {details:Boolean(details),fields,ids,targets:[...doc.querySelectorAll('.guest-nav a')].map(a=>a.getAttribute('href').slice(1)),
    stable:doc.querySelector('#guest-section-stable-note')?.textContent,hero:doc.querySelector('.hero-copy')?.textContent};
  },markup);
  const want=[];
  if(expected.eventDate)want.push({label:'Date',value:dateLabels[expected.eventDate],datetime:expected.eventDate});
  if(expected.eventTime)want.push({label:'Time',value:timeLabels[expected.eventTime],datetime:expected.eventTime});
  if(expected.venue||expected.address)want.push({label:'Venue',value:[expected.venue,expected.address].filter(Boolean).join('\n'),datetime:null});
  assert.deepEqual(observed.fields,want);assert.equal(observed.details,want.length>0);
  assert.deepEqual(observed.targets,[...(want.length?['guest-details']:[]),'guest-section-stable-note']);
  for(const id of observed.targets)assert.equal(observed.ids.filter(x=>x===id).length,1);
  assert.equal(observed.ids.includes('guest-details'),want.length>0);
  assert.ok(observed.stable.includes(seed[0].title)&&observed.stable.includes(seed[0].text));
  assert.ok(observed.hero.includes(expected.title)&&observed.hero.includes(expected.description));
  return observed;
 };
 for(const [name,field] of Object.entries(fields))await expect(field).toHaveValue('');
 assert.equal(expected.mapUrl,'');assert.deepEqual((await preview()).targets,['guest-section-stable-note']);
 const phases=[
  {eventDate:'2028-02-29',eventTime:'23:45',venue:'Fictional hall A',address:'Fictional first address'},
  {eventDate:'2028-03-01',eventTime:'00:05',venue:'Fictional hall B',address:'Fictional second address'}
 ];
 for(const phase of phases){
  for(const [name,value] of Object.entries(phase))await ack(name,value);
  const actual=await readDraft();await ready(()=>page.reload(),actual);
  for(const [name,value] of Object.entries(phase))await expect(fields[name]).toHaveValue(value);
  assert.deepEqual((await preview()).targets,['guest-details','guest-section-stable-note']);
 }
 // Clearing each independent fact must remove only its output, retaining
 // the remaining optional details until the last value is removed.
 for(const name of ['eventDate','eventTime','venue','address']){
  await ack(name,'');const observed=await preview();
  assert.equal(observed.details,name!=='address');
 }
 const final=await readDraft();assert.equal(final.version,currentSeed.version+12);
 await ready(()=>page.reload(),final);
 for(const field of Object.values(fields))await expect(field).toHaveValue('');
 assert.deepEqual((await readDraft()).draft,expected);
 assert.deepEqual((await preview()).targets,['guest-section-stable-note']);
 assert.deepEqual(expected.sections,currentSeed.draft.sections);
 assert.equal(expected.title,currentSeed.draft.title);assert.equal(expected.description,currentSeed.draft.description);
 assert.equal(writes.length,12);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 assert.equal((await db.prepare('SELECT count(*) AS n FROM payment_orders').first()).n,0);
 assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);assert.deepEqual(outbound,[]);
 t.diagnostic('Twelve native ACKs and exact D1/API versions '+currentSeed.version+'→'+version+'; valid leap date/time replacement, optional detail omission, final guest-details anchor removed, stable unrelated text target retained.');
});

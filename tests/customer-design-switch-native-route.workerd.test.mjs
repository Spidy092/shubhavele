import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {templateDraftSwitchLocalEnabled,readLocalTemplateDraftSwitchPlan,readLocalTemplateDraftSwitchPreview,applyLocalTemplateDraftSwitch,readLocalTemplateDraftRestorePlan,restoreLocalTemplateDraftSwitch} from '../workers/application/template-draft-switch.mjs';
import {getInvitationAssetIds} from '../workers/shared/invitations.mjs';

// Actual native D1 helper boundary, with current verified fictional auth and
// ordinary create/PUT/GET through existing mounted app. New copy HTTP route
// is independently composed/tested by its owner; no mock authority or egress.
const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';
const V1={schema:1,template:1,renderer:1};
const base=['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'];
const ordinary=s=>s.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean);
const optional=s=>s.split(/^-- @statement\s*$/m).slice(1).map(x=>x.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean);
const problem=(status,code)=>e=>e?.status===status&&e.code===code;

test('actual native Customer design-switch entry, exact fixture gate, private preview, apply and restore', {timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),INVITATION_DESIGN_SWITCH_LOCAL:'true'};
 const {outputFiles}=await build({entryPoints:[resolve(root,'workers/application/index.mjs')],bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[],runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'copy-app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'app.mjs',contents:outputFiles[0].text}],bindings,
   d1Databases:{DB:'copy-db'},r2Buckets:{DRAFTS:'copy-empty-drafts',PUBLISHED_HTML:'copy-empty-live',PUBLIC_ASSETS:'copy-empty-assets'},outboundService:'copy-deny'},
  {name:'copy-default-off',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'app.mjs',contents:outputFiles[0].text}],bindings:{...bindings,INVITATION_DESIGN_SWITCH_LOCAL:'false'},
   d1Databases:{DB:'copy-db'},r2Buckets:{DRAFTS:'copy-empty-drafts',PUBLISHED_HTML:'copy-empty-live',PUBLIC_ASSETS:'copy-empty-assets'},outboundService:'copy-deny'},
  {name:'copy-deny',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(req,env){return env.RECORD.fetch(req)}}',serviceBindings:{RECORD(req){outgoing.push(new URL(req.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 t.after(async()=>{await runtime.dispose();assert.deepEqual(outgoing,[]);});
 const db=await runtime.getD1Database('DB','copy-app'),app=await runtime.getWorker('copy-app');
 for(const f of base)await db.batch(ordinary(await readFile(resolve(root,'workers/application/migrations',f),'utf8')).map(x=>db.prepare(x)));
 for(const name of ['formal-invitation-review','razorpay-test']){
  const sql=await readFile(resolve(root,'workers/application/optional-migrations',name,'0001.sql'),'utf8');
  await db.batch(optional(sql).map(x=>db.prepare(x)));
 }
 let cookie;
 const send=(path,method='GET',data,extra={},worker=app)=>worker.fetch(origin+path,{method,redirect:'manual',headers:{origin,...(cookie?{cookie}:{}),...(data===undefined?{}:{'content-type':'application/json'}),...extra},...(data===undefined?{}:{body:JSON.stringify(data)})});
 const json=async(r,status)=>{const res=await r;assert.equal(res.status,status,await res.clone().text());return res.json();};
 const email='fictional-draft-copy@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
 await json(send('/api/auth/sign-up/email','POST',{name:'Fictional design owner',email,password}),200);
 const mail=await readAuthEmail(bindings,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
 assert.equal(mail.email,email);assert.equal(new URL(mail.url).origin,origin);
 const verified=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
 const signin=await send('/api/auth/sign-in/email','POST',{email,password});cookie=signin.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await json(signin,200);
 const session=await json(send('/api/auth/get-session?disableCookieCache=true'),200);
 assert.equal(session.user.emailVerified,true);assert.equal(session.session.userId,session.user.id);
 const ownerId=session.user.id,sessionId=session.session.id,env={...bindings,DB:db};
 const count=async table=>(await db.prepare('SELECT count(*) n FROM '+table).first()).n;
 const row=id=>db.prepare('SELECT * FROM invitations WHERE id=? AND owner_id=?').bind(id,ownerId).first();
 const request=new Request(origin+'/api/invitations/fixture/design-switch');
 assert.equal(templateDraftSwitchLocalEnabled(env,request),true);
 assert.equal(templateDraftSwitchLocalEnabled({...env,INVITATION_DESIGN_SWITCH_LOCAL:'false'},request),false);
 assert.equal(templateDraftSwitchLocalEnabled({...env,APP_ENV:'production'},request),false);
 assert.equal(templateDraftSwitchLocalEnabled(env,new Request('https://localhost:8790/api/invitations/fixture/design-switch')),false);
 const source=await json(send('/api/invitations','POST',{templateId:'naadu'}),201);
 assert.equal(source.draft._versions,undefined); // Actual ordinary V1 creation intentionally unpinned.
 // Inert fictional metadata only, deliberately no R2 object/upload/asset read.
 // Existing normal PUT verifies this reference belongs to this same invitation.
 const asset='fictional_asset_copy01';
 await db.prepare('INSERT INTO media(id,invitation_id,storage_key,mime,bytes,width,height,sha256,created_at) VALUES(?,?,?,?,?,?,?,?,?)').bind(asset,source.id,'fictional-not-an-object','image/webp',1,1,1,'0'.repeat(64),Date.now()).run();
 const path='/api/invitations/'+source.id;
 const input={...source.draft,title:'Fictional invitation',description:'Fictional wording',celebrants:'Fictional names',eventDate:'2028-02-29',eventTime:'11:10',venue:'Fictional hall',address:'Fictional address',mapUrl:'https://example.invalid/location',coverImageAssetId:asset,coverImageAlt:'Fictional cover description',
  sections:[{id:'hidden-text',type:'text',enabled:false,title:'Hidden title',text:'Hidden wording'},
   {id:'gallery',type:'gallery',enabled:false,title:'Private gallery',images:[{assetId:asset,alt:'Only original'}]},
   {id:'visible-note',type:'note',enabled:true,title:'Note',text:'Visible wording'},
   {id:'with-image',type:'text-image',enabled:true,title:'Paired original',text:'Only original text',imageAssetId:asset,imageAlt:'Original image'},
   {id:'ambiguous-text',type:'text',enabled:true,title:'Text with media metadata',text:'Not silently changed',imageAlt:'Detached description'}],
  ceremonies:[{id:'function-one',enabled:true,title:'Fictional function',date:'2028-02-29',time:'12:00',timeZone:'Asia/Kolkata',venue:'Original hall'}]};
 const saved=await json(send(path,'PUT',{version:source.version,draft:input}),200);
 assert.equal(saved.draft._versions,undefined);const initialRow=await row(source.id);
 const args={request,ownerId,sessionId,invitationId:source.id,draftVersion:saved.version,targetTemplateId:'classic-ivory'};
 const all=async table=>(await db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()).results;
 const snapshot=async()=>Promise.all(['invitations','media','revisions','payment_orders','payment_captures','entitlements','preview_grants','publication_jobs','publication_live','local_template_switch_receipts','local_template_switch_restores'].map(all));
 await assert.rejects(readLocalTemplateDraftSwitchPlan(env,args),problem(503,'design_switch_history_unavailable'));
 const sql=await readFile(resolve(root,'tests/fixtures/template-draft-switch.local.sql'),'utf8');
 let statement='',trigger=false;
 for(const line of sql.split(/\r?\n/)){const v=line.trim();if(!v||v.startsWith('--'))continue;
  statement+=line+'\n';if(/^CREATE TRIGGER\b/i.test(v))trigger=true;
  if(v.endsWith(';')&&(!trigger||/\bEND;$/i.test(v))){await db.prepare(statement).run();statement='';trigger=false;}
 }
 assert.equal(statement,'');
 const before=await snapshot();
 const ctx={'x-invitation-context':encodeURIComponent(ownerId)},switchPath=path+'/design-switch',restorePath=switchPath+'/restore';
 const q=(p,params)=>p+'?'+new URLSearchParams(params).toString();
 const planUrl=q(switchPath,{draftVersion:saved.version,targetTemplateId:'classic-ivory'});
 const marker=async(worker=app)=>(await json(send(path,'GET',undefined,ctx,worker),200)).designSwitch;
 const post=(url,body,extra={})=>send(url,'POST',body,extra);
 const failHttp=async(response,status,code)=>{const value=await json(response,status);assert.equal(value.error,code);};
 const triggerSql=(name)=>db.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?").bind(name).first();
 const applyTrigger='local_template_switch_apply',originalTrigger=(await triggerSql(applyTrigger)).sql;
 const offer={contract:'local-template-draft-switch/v1',sourceVersion:saved.version,sourceTemplateId:'naadu',targetTemplateId:'classic-ivory'};
 assert.deepEqual(await marker(),offer);
 const defaultOff=await runtime.getWorker('copy-default-off');
 assert.equal(await marker(defaultOff),undefined);
 await failHttp(send(planUrl,'GET',undefined,ctx,defaultOff),404,'not_found');
 const plan=await json(send(planUrl,'GET',undefined,ctx),200);
 assert.equal(plan.invitationId,source.id);assert.equal(plan.sourceVersion,saved.version);
 assert.deepEqual(plan.targetPins,V1);assert.match(plan.planRef,/^[a-f0-9]{64}$/);
 assert.ok(plan.retainedInHistory.fields.includes('coverImageAssetId'));
 assert.ok(plan.retainedInHistory.sections.some(x=>x.id==='gallery'));
 const mutation={draftVersion:saved.version,expectedOwnerId:ownerId,intentId:randomUUID(),planRef:plan.planRef,reviewed:true,targetTemplateId:'classic-ivory'};
 const preview=side=>q(switchPath+'/preview',{draftVersion:saved.version,targetTemplateId:'classic-ivory',planRef:plan.planRef,side});
 for(const [side,templateId] of [['before','naadu'],['after','classic-ivory']]){
  const res=await send(preview(side));assert.equal(res.status,200,await res.clone().text());
  assert.equal(res.headers.get('content-type'),'text/html; charset=utf-8');
  assert.equal(res.headers.get('cache-control'),'private, no-store, max-age=0');
  assert.equal(res.headers.get('x-robots-tag'),'noindex, nofollow, noarchive');
  assert.equal(res.headers.get('referrer-policy'),'no-referrer');
  assert.equal(res.headers.get('x-content-type-options'),'nosniff');
  assert.equal(res.headers.get('content-security-policy'),"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'; sandbox");
  const markup=await res.text();assert.ok(markup.includes('data-template="'+templateId+'"')&&markup.includes('Fictional wording')&&markup.includes('Visible wording'));
  assert.doesNotMatch(markup,/<(?:img|audio|video|script|iframe)\b/i);
  assert.doesNotMatch(markup,/\b(?:src|srcset)=/i);assert.ok(!markup.includes('https://example.invalid/location'));
  for(const m of markup.matchAll(/\bhref="([^"]+)"/g))assert.ok(m[1].startsWith('#'));
  if(side==='before')assert.ok(markup.includes('Only original text')&&markup.includes('Fictional function'));
  else assert.ok(!markup.includes('Only original text')&&!markup.includes('Fictional function'));
 }
 assert.deepEqual(await snapshot(),before,'plan/comparison/cancel no mutation');
 // Missing and wrong same-name trigger must deny real HTTP before history insertion.
 await db.prepare('DROP TRIGGER '+applyTrigger).run();
 assert.equal(await marker(),undefined);
 await failHttp(send(planUrl,'GET',undefined,ctx),503,'design_switch_history_unavailable');
 await failHttp(post(switchPath,mutation),503,'design_switch_history_unavailable');
 assert.deepEqual(await snapshot(),before);
 await db.prepare('CREATE TRIGGER '+applyTrigger+' AFTER INSERT ON local_template_switch_receipts BEGIN SELECT 1; END;').run();
 assert.equal(await marker(),undefined);
 await failHttp(post(switchPath,mutation),503,'design_switch_history_unavailable');
 assert.deepEqual(await snapshot(),before);
 await db.prepare('DROP TRIGGER '+applyTrigger).run();await db.prepare(originalTrigger).run();
 assert.deepEqual(await marker(),offer);
 // Method, caller and transport scope before actual mutation.
 await failHttp(send(planUrl),409,'invitation_account_changed');
 await failHttp(send(planUrl+'&draftVersion='+saved.version,'GET',undefined,ctx),400,'invalid_design_switch_request');
 await failHttp(send(planUrl,'GET',undefined,{...ctx,'sec-fetch-site':'cross-site'}),403,'origin_not_allowed');
 const foreignOrigin=await send(preview('before'),'GET',undefined,{origin:'https://foreign.invalid'});assert.equal(foreignOrigin.status,403);
 const deniedOrigin=await foreignOrigin.text();assert.ok(deniedOrigin==='Invalid Origin header'||deniedOrigin===JSON.stringify({error:'origin_not_allowed'}),'unexpected foreign-origin denial: '+deniedOrigin);
 await failHttp(send(switchPath,'PUT',mutation),404,'not_found');
 await failHttp(post(switchPath,{...mutation,reviewed:false}),400,'invalid_design_switch_request');
 await failHttp(post(switchPath,{...mutation,expectedOwnerId:'different-owner'}),409,'invitation_account_changed');
 await failHttp(post(switchPath,{...mutation,sessionId}),400,'invalid_design_switch_request');
 await failHttp(post(switchPath,{...mutation,planRef:'0'.repeat(64)}),409,'design_switch_source_changed');
 const ownerCookie=cookie;cookie=undefined;
 await failHttp(send(planUrl,'GET',undefined,ctx),401,'sign_in_required');cookie=ownerCookie;
 const oldMails=new Set((await db.prepare("SELECT id FROM auth_email_outbox WHERE purpose='verify'").all()).results.map(x=>x.id));
 const otherEmail='fictional-switch-route-other@example.invalid',otherPassword='Fictional-'+randomBytes(20).toString('hex');
 await json(send('/api/auth/sign-up/email','POST',{name:'Fictional other',email:otherEmail,password:otherPassword}),200);
 const otherRows=(await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").all()).results.filter(x=>!oldMails.has(x.id));
 assert.equal(otherRows.length,1);const otherMail=await readAuthEmail(bindings,otherRows[0]);assert.equal(otherMail.email,otherEmail);
 const otherVerified=await app.fetch(otherMail.url,{redirect:'manual'});assert.ok([302,303].includes(otherVerified.status));await otherVerified.body?.cancel();
 const otherSign=await send('/api/auth/sign-in/email','POST',{email:otherEmail,password:otherPassword});
 cookie=otherSign.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await json(otherSign,200);
 const other=await json(send('/api/auth/get-session?disableCookieCache=true'),200);assert.notEqual(other.user.id,ownerId);assert.equal(other.user.emailVerified,true);
 const otherCtx={'x-invitation-context':encodeURIComponent(other.user.id)},otherCookie=cookie;
 await failHttp(send(planUrl,'GET',undefined,otherCtx),404,'not_found');
 await failHttp(send(preview('before')),404,'not_found');
 await failHttp(post(switchPath,{...mutation,expectedOwnerId:other.user.id}),404,'not_found');
 cookie=ownerCookie;assert.deepEqual(await snapshot(),before);
 // Deliberate apply and exact replay, then current target recovery from native detail.
 const applied=await json(post(switchPath,mutation),201);
 assert.deepEqual(applied,{invitationId:source.id,version:saved.version+1,templateId:'classic-ivory',replayed:false});
 const targetRow=await row(source.id);assert.equal(targetRow.public_id,initialRow.public_id);assert.equal(targetRow.id,initialRow.id);assert.equal(targetRow.owner_id,ownerId);
 assert.equal(targetRow.template_id,'classic-ivory');assert.equal(JSON.parse(targetRow.draft).title,'Fictional invitation');assert.equal(await count('invitations'),1);
 assert.deepEqual(await json(post(switchPath,mutation),200),{...applied,replayed:true});
 assert.deepEqual(await marker(),{contract:'local-template-draft-switch/v1',sourceVersion:applied.version,sourceTemplateId:'classic-ivory',targetTemplateId:'naadu',switchIntentId:mutation.intentId});
 const restoreUrl=q(restorePath,{draftVersion:applied.version,switchIntentId:mutation.intentId});
 const restorePlan=await json(send(restoreUrl,'GET',undefined,ctx),200);assert.equal(restorePlan.restoresOriginal,true);assert.equal(restorePlan.switchIntentId,mutation.intentId);
 const restoreBody={draftVersion:applied.version,expectedOwnerId:ownerId,intentId:randomUUID(),planRef:restorePlan.planRef,reviewed:true,switchIntentId:mutation.intentId};
 cookie=otherCookie;
 await failHttp(send(restoreUrl,'GET',undefined,otherCtx),404,'not_found');
 await failHttp(post(restorePath,{...restoreBody,expectedOwnerId:other.user.id}),404,'not_found');
 cookie=ownerCookie;
 const restored=await json(post(restorePath,restoreBody),201);
 assert.deepEqual(restored,{invitationId:source.id,version:applied.version+1,templateId:'naadu',replayed:false});
 assert.deepEqual(await json(post(restorePath,restoreBody),200),{...restored,replayed:true});
 const restoredRow=await row(source.id);assert.equal(restoredRow.public_id,initialRow.public_id);assert.equal(restoredRow.draft,initialRow.draft);
 assert.equal(await count('local_template_switch_receipts'),1);assert.equal(await count('local_template_switch_restores'),1);
 assert.equal(await count('invitations'),1);
 for(const table of ['revisions','payment_orders','payment_captures','entitlements','preview_grants','publication_jobs','publication_live'])assert.equal(await count(table),0,table);
 assert.deepEqual(await all('media'),before[1]);
 assert.deepEqual(await marker(),{...offer,sourceVersion:restored.version});
});

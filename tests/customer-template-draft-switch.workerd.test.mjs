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

test('actual local native approved unpaid same-draft switch and explicit restore retain identity and immutable history', {timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),INVITATION_DESIGN_SWITCH_LOCAL:'true'};
 const {outputFiles}=await build({entryPoints:[resolve(root,'workers/application/index.mjs')],bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[],runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'copy-app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'app.mjs',contents:outputFiles[0].text}],bindings,
   d1Databases:['DB'],r2Buckets:{DRAFTS:'copy-empty-drafts',PUBLISHED_HTML:'copy-empty-live',PUBLIC_ASSETS:'copy-empty-assets'},outboundService:'copy-deny'},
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
 const send=(path,method='GET',data)=>app.fetch(origin+path,{method,redirect:'manual',headers:{origin,...(cookie?{cookie}:{}),...(data===undefined?{}:{'content-type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)})});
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
 const plan=await readLocalTemplateDraftSwitchPlan(env,args);
 assert.equal(plan.invitationId,source.id);assert.equal(plan.sourceVersion,saved.version);assert.equal(plan.sourceTemplateId,'naadu');assert.equal(plan.targetTemplateId,'classic-ivory');
 assert.deepEqual(plan.targetPins,V1);assert.match(plan.planRef,/^[a-f0-9]{64}$/);
 assert.deepEqual(plan.willCarry,{fields:['title','description','celebrants','eventDate','eventTime','venue','address'],sections:[{id:'hidden-text',type:'text',enabled:false},{id:'visible-note',type:'note',enabled:true}]});
 assert.deepEqual(plan.retainedInHistory,{fields:['mapUrl','coverImageAssetId','coverImageAlt'],sections:[{id:'gallery',type:'gallery',enabled:false},{id:'with-image',type:'text-image',enabled:true},{id:'ambiguous-text',type:'text',enabled:true}],ceremonies:[{id:'function-one',enabled:true}]});
 assert.ok(!JSON.stringify(plan).includes(asset)&&!JSON.stringify(plan).includes('Fictional wording'));
 const original=await readLocalTemplateDraftSwitchPreview(env,{...args,planRef:plan.planRef,side:'before'});
 const proposed=await readLocalTemplateDraftSwitchPreview(env,{...args,planRef:plan.planRef,side:'after'});
 assert.match(original,/data-template="naadu"/);assert.match(proposed,/data-template="classic-ivory"/);
 for(const html of [original,proposed]){assert.ok(html.includes('Fictional wording')&&html.includes('Visible wording'));assert.ok(!html.includes('Hidden wording')&&!html.includes(asset)&&!html.includes('https://example.invalid/location'));assert.doesNotMatch(html,/<(?:img|audio|video)\b/i);}
 assert.ok(original.includes('Only original text')&&original.includes('Fictional function'));
 assert.ok(!proposed.includes('Only original text')&&!proposed.includes('Fictional function'));
 assert.deepEqual(await snapshot(),before,'read-only comparison/cancel never wrote');
 const mutation={...args,reviewed:true,planRef:plan.planRef,intentId:randomUUID()};
 await assert.rejects(applyLocalTemplateDraftSwitch(env,{...mutation,reviewed:false}),problem(400,'invalid_design_switch_request'));
 await assert.rejects(applyLocalTemplateDraftSwitch(env,{...mutation,planRef:'0'.repeat(64)}),problem(409,'design_switch_source_changed'));
 assert.deepEqual(await snapshot(),before);

 // Actual second verified fictional owner; no browser-supplied ownership.
 const firstCookie=cookie,otherEmail='fictional-switch-other@example.invalid',otherPassword='Fictional-'+randomBytes(20).toString('hex');
 const oldMails=new Set((await db.prepare("SELECT id FROM auth_email_outbox WHERE purpose='verify'").all()).results.map(x=>x.id));
 await json(send('/api/auth/sign-up/email','POST',{name:'Fictional other',email:otherEmail,password:otherPassword}),200);
 const otherMails=(await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").all()).results.filter(x=>!oldMails.has(x.id));assert.equal(otherMails.length,1);
 const otherMail=await readAuthEmail(bindings,otherMails[0]);assert.equal(otherMail.email,otherEmail);
 const otherVerified=await app.fetch(otherMail.url,{redirect:'manual'});assert.ok([302,303].includes(otherVerified.status));await otherVerified.body?.cancel();
 const otherSign=await send('/api/auth/sign-in/email','POST',{email:otherEmail,password:otherPassword});
 cookie=otherSign.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await json(otherSign,200);
 const other=await json(send('/api/auth/get-session?disableCookieCache=true'),200);assert.equal(other.user.emailVerified,true);assert.notEqual(other.user.id,ownerId);cookie=firstCookie;
 await assert.rejects(readLocalTemplateDraftSwitchPlan(env,{...args,ownerId:other.user.id,sessionId:other.session.id}),problem(404,'not_found'));
 await assert.rejects(applyLocalTemplateDraftSwitch(env,{...mutation,ownerId:other.user.id,sessionId:other.session.id}),problem(404,'not_found'));
 await assert.rejects(applyLocalTemplateDraftSwitch(env,{...mutation,sessionId:other.session.id}),problem(401,'verified_sign_in_required'));
 assert.deepEqual(await snapshot(),before);

 // Native ordinary edit after reviewed plan rejects old exact version/hash.
 const edited=await json(send(path,'PUT',{version:saved.version,draft:{...saved.draft,title:'Fictional latest original'}}),200);
 await assert.rejects(applyLocalTemplateDraftSwitch(env,mutation),problem(409,'design_switch_source_changed'));
 const next={...args,draftVersion:edited.version};
 const fresh=await readLocalTemplateDraftSwitchPlan(env,next);
 const commit={...next,reviewed:true,intentId:randomUUID(),planRef:fresh.planRef};
 const beforeRace=await snapshot();
 // Actual disposable current owner change immediately before the native
 // INSERT; restore fixture ownership after denied operation.
 let raced=0;const raceDB={prepare(sql){const native=db.prepare(sql);return {bind(...values){const bound=native.bind(...values);
  if(!sql.includes('INSERT INTO local_template_switch_receipts'))return bound;
  return {async run(){assert.equal((await db.prepare('UPDATE invitations SET owner_id=? WHERE id=? AND owner_id=?').bind(other.user.id,source.id,ownerId).run()).meta.changes,1);raced++;return bound.run();}};
 }};}};
 try{await assert.rejects(applyLocalTemplateDraftSwitch({...env,DB:raceDB},commit),problem(409,'design_switch_source_changed'));}
 finally{assert.equal((await db.prepare('UPDATE invitations SET owner_id=? WHERE id=? AND owner_id=?').bind(ownerId,source.id,other.user.id).run()).meta.changes,1);}
 assert.equal(raced,1);assert.deepEqual(await snapshot(),beforeRace);

 // Independent actual native session expiry immediately before the same
 // conditional INSERT. Restore the exact fictional session value afterwards.
 const sessionBefore=await db.prepare('SELECT * FROM session WHERE id=? AND userId=?').bind(sessionId,ownerId).first();assert.ok(sessionBefore);
 let expiredAtWrite=0;const expiredDB={prepare(sql){const native=db.prepare(sql);return {bind(...values){const bound=native.bind(...values);
  if(!sql.includes('INSERT INTO local_template_switch_receipts'))return bound;
  return {async run(){assert.equal((await db.prepare('UPDATE session SET expiresAt=? WHERE id=? AND userId=?').bind('1970-01-01T00:00:00.000Z',sessionId,ownerId).run()).meta.changes,1);expiredAtWrite++;return bound.run();}};
 }};}};
 try{await assert.rejects(applyLocalTemplateDraftSwitch({...env,DB:expiredDB},commit),problem(401,'verified_sign_in_required'));}
 finally{assert.equal((await db.prepare('UPDATE session SET expiresAt=? WHERE id=? AND userId=?').bind(sessionBefore.expiresAt,sessionId,ownerId).run()).meta.changes,1);}
 assert.equal(expiredAtWrite,1);assert.deepEqual(await db.prepare('SELECT * FROM session WHERE id=? AND userId=?').bind(sessionId,ownerId).first(),sessionBefore);
 assert.deepEqual(await snapshot(),beforeRace);

 // Deterministic same-intent concurrency: both callers begin from the
 // historic absence, then hold one caller's first source-plan read until the
 // other's actual native commit. Recovery must occur at plan-stage 409.
 function heldPlanDB(){
  let ready,release,held=false;const started=new Promise(r=>ready=r),wait=new Promise(r=>release=r);
  const wrapped={prepare(sql){const native=db.prepare(sql);return {bind(...values){const bound=native.bind(...values);
   if(held||!sql.includes('AS switch_eligible'))return bound;
   held=true;return {async first(){ready();await wait;return bound.first();}};
  }};}};
  return {DB:wrapped,started,release};
 }
 const sourceRow=await row(source.id),beforeSwitch=await snapshot(),hold=heldPlanDB();
 const late=applyLocalTemplateDraftSwitch({...env,DB:hold.DB},commit);
 let winner;
 try{await Promise.race([hold.started,late.then(()=>{throw Error('switch settled before held plan');})]);winner=await applyLocalTemplateDraftSwitch(env,commit);}
 finally{hold.release();}
 const concurrent=[winner,await late];
 assert.deepEqual(concurrent.map(x=>x.replayed).sort(),[false,true]);
 for(const result of concurrent)assert.deepEqual({...result,replayed:false},{invitationId:source.id,version:edited.version+1,templateId:'classic-ivory',replayed:false});
 const switchedRow=await row(source.id),switched=await json(send(path),200),history=(await all('local_template_switch_receipts'))[0];
 assert.equal(switchedRow.id,sourceRow.id);assert.equal(switchedRow.public_id,sourceRow.public_id);assert.equal(switchedRow.owner_id,sourceRow.owner_id);
 assert.equal(switchedRow.template_id,'classic-ivory');assert.equal(switched.version,edited.version+1);assert.deepEqual(switched.draft._versions,V1);
 assert.equal(switched.draft.title,edited.draft.title);assert.equal(switched.draft.mapUrl,'');assert.equal(switched.draft.coverImageAssetId,'');
 assert.deepEqual(switched.draft.sections.map(s=>[s.id,s.enabled]),[['hidden-text',false],['visible-note',true]]);
 assert.equal(history.source_draft,sourceRow.draft);assert.equal(history.target_draft,switchedRow.draft);
 const retained=JSON.parse(history.source_draft);assert.equal(retained.mapUrl,'https://example.invalid/location');assert.equal(retained.coverImageAssetId,asset);
 assert.equal(retained.sections.find(s=>s.id==='gallery').images[0].assetId,asset);assert.equal(retained.ceremonies[0].title,'Fictional function');
 assert.equal(history.public_id,sourceRow.public_id);assert.equal(await count('invitations'),1);
 assert.deepEqual((await snapshot()).slice(1,9),beforeSwitch.slice(1,9));assert.equal(await count('local_template_switch_receipts'),1);
 const afterSwitch=await snapshot();
 assert.equal((await applyLocalTemplateDraftSwitch(env,commit)).replayed,true);assert.deepEqual(await snapshot(),afterSwitch);
 await assert.rejects(applyLocalTemplateDraftSwitch(env,{...commit,planRef:'f'.repeat(64)}),problem(409,'design_switch_intent_conflict'));

 // Explicit restore is a new CAS version, exact original bytes and same
 // public identity, never a delete/new-draft or rollback of version counter.
 const restoreArgs={request,ownerId,sessionId,invitationId:source.id,draftVersion:switched.version,switchIntentId:commit.intentId};
 const restorePlan=await readLocalTemplateDraftRestorePlan(env,restoreArgs);assert.equal(restorePlan.restoresOriginal,true);
 assert.deepEqual(await snapshot(),afterSwitch);
 const restore={...restoreArgs,reviewed:true,planRef:restorePlan.planRef,intentId:randomUUID()};
 // Restore also has a held plan-stage concurrent retry and loses the
 // winner's actual committed native acknowledgement.
 const restoreHold=heldPlanDB(),lateRestore=restoreLocalTemplateDraftSwitch({...env,DB:restoreHold.DB},restore);
 let restoreAck=0;const lostRestoreDB={prepare(sql){const native=db.prepare(sql);return {bind(...values){const bound=native.bind(...values);
  if(!sql.includes('INSERT INTO local_template_switch_restores'))return bound;
  return {async run(){const result=await bound.run();assert.equal(result.success,true);restoreAck++;throw Error('fictional lost restore acknowledgement');}};
 }};}};
 let restoreWinner;
 try{await Promise.race([restoreHold.started,lateRestore.then(()=>{throw Error('restore settled before held plan');})]);restoreWinner=await restoreLocalTemplateDraftSwitch({...env,DB:lostRestoreDB},restore);}
 finally{restoreHold.release();}
 const reversed=[restoreWinner,await lateRestore];assert.equal(restoreAck,1);
 assert.deepEqual(reversed.map(x=>x.replayed),[true,true]);
 for(const result of reversed)assert.deepEqual({...result,replayed:false},{invitationId:source.id,version:switched.version+1,templateId:'naadu',replayed:false});
 const restoredRow=await row(source.id),restored=await json(send(path),200);
 assert.equal(restoredRow.public_id,sourceRow.public_id);assert.equal(restoredRow.draft,sourceRow.draft);assert.deepEqual(restored.draft,edited.draft);
 assert.equal(restored.version,switched.version+1);assert.equal(await count('invitations'),1);
 const restoration=(await all('local_template_switch_restores'))[0];assert.equal(restoration.source_draft,switchedRow.draft);assert.equal(restoration.target_draft,sourceRow.draft);
 const afterRestore=await snapshot();assert.equal((await restoreLocalTemplateDraftSwitch(env,restore)).replayed,true);assert.deepEqual(await snapshot(),afterRestore);
 for(const table of ['local_template_switch_receipts','local_template_switch_restores']){
  await assert.rejects(db.prepare('UPDATE '+table+' SET recorded_at=recorded_at').run(),/immutable/i);
  await assert.rejects(db.prepare('DELETE FROM '+table).run(),/immutable/i);
 }
 assert.deepEqual(await snapshot(),afterRestore);
 assert.deepEqual((await snapshot()).slice(1,9),beforeSwitch.slice(1,9));

 // Second deliberate switch; later target editing must not be overwritten by
 // an old restore plan. Both original and new target snapshots remain stored.
 const nextAgain={...args,draftVersion:restored.version},p2=await readLocalTemplateDraftSwitchPlan(env,nextAgain);
 const secondCommit={...nextAgain,reviewed:true,planRef:p2.planRef,intentId:randomUUID()};
 let lostAck=0;const lostDB={prepare(sql){const native=db.prepare(sql);return {bind(...values){const bound=native.bind(...values);
  if(!sql.includes('INSERT INTO local_template_switch_receipts'))return bound;
  return {async run(){const result=await bound.run();assert.equal(result.success,true);lostAck++;throw Error('fictional lost committed switch acknowledgement');}};
 }};}};
 const switched2=await applyLocalTemplateDraftSwitch({...env,DB:lostDB},secondCommit);
 assert.equal(lostAck,1);assert.equal(switched2.replayed,true);
 const recovered=await snapshot();assert.deepEqual(await applyLocalTemplateDraftSwitch(env,secondCommit),switched2);assert.deepEqual(await snapshot(),recovered);
 const restore2args={...restoreArgs,draftVersion:switched2.version,switchIntentId:secondCommit.intentId};
 const restore2=await readLocalTemplateDraftRestorePlan(env,restore2args);
 const targetCurrent=await json(send(path),200);
 const targetEdit=await json(send(path,'PUT',{version:targetCurrent.version,draft:{...targetCurrent.draft,title:'Fictional target edit remains'}}),200);
 const afterTargetEdit=await snapshot();
 await assert.rejects(restoreLocalTemplateDraftSwitch(env,{...restore2args,reviewed:true,intentId:randomUUID(),planRef:restore2.planRef}),problem(409,'design_switch_source_changed'));
 await assert.rejects(readLocalTemplateDraftRestorePlan(env,{...restore2args,draftVersion:targetEdit.version}),problem(409,'design_switch_target_changed'));
 assert.deepEqual(await snapshot(),afterTargetEdit);
 assert.equal((await row(source.id)).public_id,sourceRow.public_id);

 // Separate actual owned draft with inert frozen history and inert active
 // order metadata is never eligible; no actual provider/capture invocation.
 const locked=await json(send('/api/invitations','POST',{templateId:'naadu'}),201);
 const lockedRow=await row(locked.id),rev=randomUUID(),now=Date.now();
 await db.prepare('INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES(?,?,?,?,?)').bind(rev,locked.id,locked.version,lockedRow.draft,now).run();
 await assert.rejects(readLocalTemplateDraftSwitchPlan(env,{...args,invitationId:locked.id,draftVersion:locked.version}),problem(409,'design_switch_unavailable'));
 await db.prepare("INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at) VALUES(?,?,?,100,'INR','cashfree_sandbox',?,'active',?,?)").bind('shv_'+randomUUID().replaceAll('-',''),locked.id,rev,randomUUID(),now,now+60000).run();
 const lockedBefore=await snapshot();
 await assert.rejects(readLocalTemplateDraftSwitchPlan(env,{...args,invitationId:locked.id,draftVersion:locked.version}),problem(409,'design_switch_unavailable'));
 assert.deepEqual(await snapshot(),lockedBefore);
 for(const table of ['payment_captures','entitlements','publication_jobs','publication_live','preview_grants'])assert.equal(await count(table),0,table);
 assert.equal(await count('invitations'),2);assert.equal(await count('media'),1);assert.equal(await count('local_template_switch_receipts'),2);assert.equal(await count('local_template_switch_restores'),1);
 assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);
 t.diagnostic('Actual fictional local same-draft switch/restore exact history, unchanged identity/public id, before/after text-only preview/cancel, stale/current owner native fence, one concurrent apply, no newer target overwrite, frozen/active metadata hold. No actual migration/provider/guest release or full AT-A07.');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {templateDraftCopyLocalEnabled,readTemplateDraftCopyPlan,copyTemplateDraft} from '../workers/application/template-draft-copy.mjs';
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

test('actual native unpaid own V1 copy plan, stale rejection, single concurrent creation and historical replay', {timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),INVITATION_DESIGN_COPY_LOCAL:'true'};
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
 const request=new Request(origin+'/api/invitations/fixture/design-copy');
 assert.equal(templateDraftCopyLocalEnabled(env,request),true);
 assert.equal(templateDraftCopyLocalEnabled({...env,INVITATION_DESIGN_COPY_LOCAL:'false'},request),false);
 assert.equal(templateDraftCopyLocalEnabled({...env,APP_ENV:'production'},request),false);
 assert.equal(templateDraftCopyLocalEnabled(env,new Request('https://localhost:8790/api/invitations/fixture/design-copy')),false);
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
  ceremonies:[{id:'function-one',enabled:false,title:'Fictional function',date:'2028-02-29',time:'12:00',timeZone:'Asia/Kolkata',venue:'Original hall'}]};
 const saved=await json(send(path,'PUT',{version:source.version,draft:input}),200);
 assert.equal(saved.draft._versions,undefined);const initialRow=await row(source.id);
 const args={request,ownerId,sessionId,sourceId:source.id,sourceVersion:saved.version,targetTemplateId:'classic-ivory'};
 // Missing optional copy schema cannot yield an actionable plan or receipt.
 await assert.rejects(readTemplateDraftCopyPlan(env,args));
 assert.deepEqual(await row(source.id),initialRow);assert.equal(await count('invitations'),1);
 const reviewOnlySchema=await readFile(resolve(root,'workers/application/optional-migrations/template-draft-copy/0001.sql'),'utf8');
 await db.batch(optional(reviewOnlySchema).map(x=>db.prepare(x)));
 const first=await readTemplateDraftCopyPlan(env,args);
 assert.deepEqual(first,{sourceId:source.id,sourceVersion:saved.version,sourceTemplateId:'naadu',targetTemplateId:'classic-ivory',targetPins:V1,planRef:first.planRef,
  willCopy:{fields:['title','description','celebrants','eventDate','eventTime','venue','address'],sections:[{id:'hidden-text',type:'text',enabled:false},{id:'visible-note',type:'note',enabled:true}]},
  staysInOriginal:{fields:['mapUrl','coverImageAssetId','coverImageAlt'],sections:[{id:'gallery',type:'gallery',enabled:false},{id:'with-image',type:'text-image',enabled:true},{id:'ambiguous-text',type:'text',enabled:true}],ceremonies:[{id:'function-one',enabled:false}]}});
 assert.match(first.planRef,/^[a-f0-9]{64}$/);assert.deepEqual(await readTemplateDraftCopyPlan(env,args),first);
 assert.ok(!JSON.stringify(first).includes(asset)&&!JSON.stringify(first).includes('Fictional wording'));
 assert.deepEqual(await row(source.id),initialRow);assert.equal(await count('invitations'),1);assert.equal(await count('invitation_design_copy_receipts'),0);
 const copyIntentId=randomUUID(),post={...args,copyIntentId,reviewed:true,planRef:first.planRef};
 await assert.rejects(copyTemplateDraft(env,{...post,reviewed:false}),problem(400,'invalid_design_copy_request'));
 const edited=await json(send(path,'PUT',{version:saved.version,draft:{...saved.draft,title:'Fictional newer title'}}),200);
 await assert.rejects(copyTemplateDraft(env,post),problem(409,'design_copy_source_changed'));
 const next={...post,sourceVersion:edited.version};
 await assert.rejects(copyTemplateDraft(env,next),problem(409,'design_copy_plan_changed'));
 assert.equal(await count('invitations'),1);assert.equal(await count('invitation_design_copy_receipts'),0);
 const latest=await readTemplateDraftCopyPlan(env,{...args,sourceVersion:edited.version});assert.notEqual(latest.planRef,first.planRef);
 const committedSource=await row(source.id),exact={...next,planRef:latest.planRef};
 const two=await Promise.all([copyTemplateDraft(env,exact),copyTemplateDraft(env,exact)]);
 assert.deepEqual(two.map(x=>x.replayed).sort(),[false,true]);assert.equal(two[0].invitationId,two[1].invitationId);
 const newId=two[0].invitationId;assert.notEqual(newId,source.id);assert.equal(two[0].version,1);assert.equal(two[1].version,1);
 assert.equal(await count('invitations'),2);assert.equal(await count('invitation_design_copy_receipts'),1);
 assert.deepEqual(await row(source.id),committedSource);
 const copiedRow=await row(newId);assert.notEqual(copiedRow.public_id,committedSource.public_id);assert.equal(copiedRow.template_id,'classic-ivory');
 const copied=await json(send('/api/invitations/'+newId),200);assert.equal(copied.version,1);
 assert.deepEqual(copied.draft._versions,V1);assert.equal(copied.draft.title,edited.draft.title);
 for(const field of ['description','celebrants','eventDate','eventTime','venue','address'])assert.equal(copied.draft[field],edited.draft[field]);
 assert.equal(copied.draft.mapUrl,'');assert.equal(copied.draft.coverImageAssetId,'');assert.equal(copied.draft.coverImageAlt,'');assert.equal(Object.hasOwn(copied.draft,'ceremonies'),false);
 assert.deepEqual(copied.draft.sections,[edited.draft.sections[0],edited.draft.sections[2]]);assert.deepEqual(getInvitationAssetIds(copied.draft),[]);
 // Optional local evidence for the separately owned renderer-only check.
 // Fixture is known fictional canonical draft text; no invitation/account IDs.
 if(process.env.CUSTOMER_COPY_FIXTURE_CAPTURE==='true')await writeFile(resolve(root,'copied-target-fictional.json'),JSON.stringify(copied.draft));
 const media=await db.prepare('SELECT invitation_id FROM media WHERE id=?').bind(asset).first();assert.equal(media.invitation_id,source.id);assert.equal(await count('media'),1);
 // Historical receipt survives independent edits without rereading or replacing
 // any version; it does not claim the target's current draft/version/access.
 const laterSource=await json(send(path,'PUT',{version:edited.version,draft:{...edited.draft,title:'Fictional source later'}}),200);
 const laterTarget=await json(send('/api/invitations/'+newId,'PUT',{version:copied.version,draft:{...copied.draft,title:'Fictional target later'}}),200);
 assert.deepEqual(laterTarget.draft._versions,V1);assert.deepEqual((await json(send('/api/invitations/'+newId),200)).draft._versions,V1);
 const [originalFinal,targetFinal]=await Promise.all([row(source.id),row(newId)]);
 assert.deepEqual(await copyTemplateDraft(env,exact),{invitationId:newId,version:1,replayed:true});
 assert.equal(laterSource.version,originalFinal.draft_version);assert.equal(laterTarget.version,targetFinal.draft_version);
 assert.deepEqual(await row(source.id),originalFinal);assert.deepEqual(await row(newId),targetFinal);
 assert.equal(await count('invitations'),2);assert.equal(await count('invitation_design_copy_receipts'),1);
 for(const table of ['revisions','payment_orders','payment_captures','entitlements','preview_grants','publication_jobs','publication_live','formal_invitation_reviews'])assert.equal(await count(table),0,table);
 assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);assert.deepEqual(outgoing,[]);
 t.diagnostic('Actual local verified owner ordinary V1, read-only plan, stale rejection, one concurrent native receipt+copy, exact historical replay after both drafts edited, zero financial/share/proof rows; inert metadata stays original.');
});

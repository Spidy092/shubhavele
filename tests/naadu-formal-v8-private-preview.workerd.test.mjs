// Actual ordinary local Customer private invitation preview only. Disposable
// native session/D1 fixture, no real accounts, media, grants, provider or
// publication. All outbound denied. No external action exercised.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {renderInvitationHtml,emptyInvitation} from '../workers/shared/invitations.mjs';
import {privateLayoutComparison} from '../workers/application/template-comparison.mjs';
import {emptyNaaduFormalV8Draft} from '../workers/shared/naadu-formal-v8.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const origin='https://localhost:8788';
const release=JSON.stringify({version:8,approvalRef:'fictional-private-preview-only',effectiveAt:1,templates:['naadu']});
const normalPins={schema:1,template:1,renderer:1};
const previewPath=id=>'/preview/'+id+'/';
const text=(id,title,wording,enabled=true)=>({id,type:'text',title,text:wording,enabled});
const formalBinding=(sectionId,name,functionIds=[])=>({kind:'formal-invitation',version:1,sectionId,
 parties:[{name,role:'Entered role',honorific:'Entered honorific'}],functionIds});
const privateOptions=id=>({preview:true,mediaUrl:a=>'/api/invitations/'+id+'/uploads/'+a});

test('actual exact V8 own private GET/HEAD, local gate, deny other scope/query, no stale content, legacy bytes retained',{timeout:150000},async t=>{
 const common={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
  INVITATION_NAVIGATION_RELEASE:JSON.stringify({version:4,approvalRef:'fictional-legacy-navigation',effectiveAt:1,templates:['classic-ivory']})};
 const {outputFiles}=await build({entryPoints:[resolve(root,'workers/application/index.mjs')],bundle:true,write:false,
  platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outbound=[];
 const spec=(name,bindings)=>({name,compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],
  modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],bindings,d1Databases:{DB:'private-formal-fixture-db'},
  r2Buckets:{DRAFTS:'fictional-private',PUBLISHED_HTML:'fictional-unused-live',PUBLIC_ASSETS:'fictional-unused-assets'},outboundService:'no-egress'});
 const runtime=new Miniflare(convertV4MiniflareOptions({workers:[
  spec('formal-on',{...common,INVITATION_FORMAL_NAADU_RELEASE:release}),spec('formal-off',common),
  {name:'no-egress',compatibilityDate:'2026-12-10',modules:true,script:'export default {fetch(request,env){return env.DENY.fetch(request)}}',
   serviceBindings:{DENY(request){outbound.push(new URL(request.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 t.after(async()=>{await runtime.dispose();assert.deepEqual(outbound,[])});
 const on=await runtime.getWorker('formal-on'),off=await runtime.getWorker('formal-off'),db=await runtime.getD1Database('DB','formal-on');
 for(const name of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql']){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
 }
 const reviewMigration=await readFile(resolve(root,'workers/application/optional-migrations/formal-invitation-review/0001.sql'),'utf8');
 await db.batch(reviewMigration.split(/^-- @statement\s*$/m).slice(1).map(s=>s.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean).map(s=>db.prepare(s)));
 const send=(worker,path,{method='GET',cookie='',data,requestOrigin=origin}={})=>worker.fetch(requestOrigin+path,{
  method,redirect:'manual',headers:{Origin:origin,...(cookie?{Cookie:cookie}:{}),...(data===undefined?{}:{'Content-Type':'application/json'})},
  ...(data===undefined?{}:{body:JSON.stringify(data)})});
 const json=async(response,status)=>{assert.equal(response.status,status,await response.clone().text());return response.json()};
 const account=async tag=>{
  const email='fictional-formal-preview-'+tag+'@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
  await json(await send(on,'/api/auth/sign-up/email',{method:'POST',data:{name:'Fictional preview '+tag,email,password}}),200);
  const row=await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify' ORDER BY created_at DESC LIMIT 1").first();
  const captured=await readAuthEmail(common,row);assert.equal(captured.email,email);assert.equal(new URL(captured.url).origin,origin);
  const verified=await on.fetch(captured.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
  const signed=await send(on,'/api/auth/sign-in/email',{method:'POST',data:{email,password}});
  const cookie=signed.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await json(signed,200);
  const identity=(await json(await send(on,'/api/auth/get-session',{cookie}),200)).user;
  assert.equal(identity.emailVerified,true);return {id:identity.id,cookie};
 };
 const host=await account('host');
 const other=await account('other');
 const create=async(worker,id)=>json(await send(worker,'/api/invitations',{method:'POST',cookie:host.cookie,data:{templateId:id}}),201);
 const save=async(id,version,draft)=>json(await send(on,'/api/invitations/'+id,{method:'PUT',cookie:host.cookie,data:{version,draft}}),200);
 const own=async(path,worker=on,options={})=>send(worker,path,{cookie:host.cookie,...options});
 const body=async(response,status)=>{assert.equal(response.status,status,await response.clone().text());return response.text()};
 const denied=async(response,status)=>{
  const raw=await body(response,status);
  assert.ok(!raw.includes('Host-entered fictional wording')&&!raw.includes('Fictional inviting person'));
 };
 const privateHeaders=response=>{
  assert.match(response.headers.get('Content-Type'),/text\/html/);
  assert.match(response.headers.get('Cache-Control'),/private, no-store/);
  assert.match(response.headers.get('X-Robots-Tag'),/noindex, nofollow/);
  assert.equal(response.headers.get('Referrer-Policy'),'no-referrer');
  assert.equal(response.headers.get('X-Content-Type-Options'),'nosniff');
  assert.match(response.headers.get('Content-Security-Policy'),/default-src 'none'/);
  assert.match(response.headers.get('Content-Security-Policy'),/frame-ancestors 'self'/);
 };
 const created=await create(on,'naadu');assert.deepEqual(created.draft,emptyNaaduFormalV8Draft());
 const id=created.id,route=previewPath(id);
 const ready=await save(id,created.version,{...created.draft,title:'Fictional private preview',
  sections:[text('formal-one','Entered formal title','Host-entered fictional wording'),
   text('formal-hidden','Hidden formal title','Hidden formal wording',false),
   text('other-note','Existing note','Existing unrelated wording')],
  ceremonies:[{id:'function-one',enabled:true,title:'Fictional function',date:'2028-02-29',time:'00:30',timeZone:'Asia/Kolkata',venue:'Fictional function hall'}],
  formalBindings:[formalBinding('formal-one','Fictional inviting person',['function-one']),
   formalBinding('formal-hidden','Hidden fictional person')]});
 const readyResponse=await own(route);privateHeaders(readyResponse);
 const readyHtml=await body(readyResponse,200);
 assert.match(readyHtml,/Invitation preview · Formal review not established/);
 assert.match(readyHtml,/href="#guest-section-formal-one"/);assert.match(readyHtml,/id="guest-section-formal-one" tabindex="-1"/);
 assert.match(readyHtml,/Host-entered fictional wording/);assert.match(readyHtml,/Fictional inviting person/);
 assert.match(readyHtml,/Entered honorific/);assert.match(readyHtml,/Entered role/);
 assert.match(readyHtml,/datetime="2028-02-29T00:30"/);assert.match(readyHtml,/Asia\/Kolkata/);
 assert.match(readyHtml,/Fictional function hall/);assert.match(readyHtml,/Existing unrelated wording/);
 assert.doesNotMatch(readyHtml,/Hidden fictional person|Hidden formal wording|guest-section-formal-hidden|_formalReview|\/checkout\//);
 const head=await own(route,on,{method:'HEAD'});assert.equal(head.status,200);privateHeaders(head);assert.equal(await head.text(),'');
 await denied(await own(route,off),409);
 await denied(await send(on,route,{cookie:other.cookie}),404);
 await denied(await send(on,route),401);
 await denied(await own(route,on,{requestOrigin:'https://127.0.0.1:8788'}),401);
 // Exact ordinary request only; these negative preview requests never call
 // an order/checkout, comparison or correction operation.
 for(const suffix of ['?compare=classic-ivory&v='+ready.version,'?correction='+ready.version,'?unexpected=1','checkout/shv_'+'a'.repeat(32)+'/']){
  await denied(await own(route+suffix),404);
 }

 const hidden=await save(id,ready.version,{...ready.draft,sections:ready.draft.sections.map(s=>s.id==='formal-one'?{...s,enabled:false}:s)});
 const hiddenHtml=await body(await own(route),200);
 assert.doesNotMatch(hiddenHtml,/Fictional inviting person|Host-entered fictional wording|guest-section-formal-one|Hidden fictional person/);
 assert.match(hiddenHtml,/Existing unrelated wording/);
 // Preserve a previously chosen, subsequently removed function reference:
 // the real owned save permits it as needs-edit, not invented fallback copy.
 const incomplete=await save(id,hidden.version,{...hidden.draft,sections:hidden.draft.sections.map(s=>s.id==='formal-one'?{...s,enabled:true}:s),ceremonies:[]});
 assert.deepEqual(incomplete.draft.formalBindings[0].functionIds,['function-one']);
 const incompleteHtml=await body(await own(route),200);
 assert.match(incompleteHtml,/Incomplete formal sections omitted/);assert.match(incompleteHtml,/Existing unrelated wording/);
 assert.doesNotMatch(incompleteHtml,/Fictional inviting person|Host-entered fictional wording|guest-section-formal-one|Fictional function hall/);

 // V1 and V4 actual ordinary own URLs stay byte-identical to the original
 // legacy renderer, including existing V1 layout comparison behavior.
 const old=await create(off,'naadu');assert.deepEqual(old.draft,emptyInvitation('naadu'));
 const oldSaved=await save(old.id,old.version,{...old.draft,title:'Legacy fictional Naadu',sections:[text('old-note','Old note','Old V1 copy')]});
 const oldDraft={...oldSaved.draft,_versions:normalPins};
 for(const query of ['', '?compare=classic-ivory&v='+oldSaved.version]){
  const layout=privateLayoutComparison({draft:oldDraft,id:old.id,version:oldSaved.version,query:new URLSearchParams(query)});
  const comparison=layout.draft.templateId==='naadu'?layout.draft:{...layout.draft,_versions:undefined};
  const expected=renderInvitationHtml(comparison,{...privateOptions(old.id),ownerComparison:layout.notice});
  assert.equal(await body(await own(previewPath(old.id)+query),200),expected);
 }
 const v4=await create(on,'classic-ivory');assert.deepEqual(v4.draft._versions,{schema:1,template:4,renderer:4});
 const v4Saved=await save(v4.id,v4.version,{...v4.draft,title:'Legacy fictional V4',sections:[text('v4-note','V4 note','Old V4 copy')]});
 assert.equal(await body(await own(previewPath(v4.id)),200),renderInvitationHtml(v4Saved.draft,privateOptions(v4.id)));

 // Defensive stored-shape fixture: exact own legacy-like formal metadata is
 // not stripped by a fallback. No new grant/data or actual customer involved.
 await db.prepare('UPDATE invitations SET draft=? WHERE id=?').bind(JSON.stringify({...incomplete.draft,_versions:{schema:'2',template:'8',renderer:'8'}}),id).run();
 await denied(await own(route),409);
 await db.prepare('UPDATE invitations SET draft=? WHERE id=?').bind(JSON.stringify(incomplete.draft),id).run();
 assert.equal(await body(await own(route),200),incompleteHtml);
 // Existing native session remains, but current verification is withdrawn in
 // the disposable test DB; no real identity or permission operation.
 await db.prepare('UPDATE user SET emailVerified=0 WHERE id=?').bind(host.id).run();
 const session=(await json(await own('/api/auth/get-session'),200)).user;
 assert.equal(session.emailVerified,false);
 await denied(await own(route),403);
 for(const table of ['formal_invitation_reviews','revisions','preview_grants','payment_orders','publication_jobs','publication_live']){
  assert.equal((await db.prepare('SELECT count(*) n FROM '+table).first()).n,0,table);
 }
 assert.deepEqual(outbound,[]);
 t.diagnostic('Actual local text-only private V8 GET/HEAD, own verified/local gate, foreign/unverified/unsupported preview denied, hidden/incomplete omit facts, V1/V4 bytes equal, zero review/grant/revision/payment/job/live.');
});

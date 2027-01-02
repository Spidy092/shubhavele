import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {parseInvitationListCards,isVerifiedInvitationListCard} from '../public/app/invitation-list-cards.js';

const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788';
const listPath='/api/invitations';
const view={'x-invitation-list-view':'cards-v1'};
const legacyId=n=>'f2000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const publicId=n=>'f3000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const base=['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'];
const migration=s=>s.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean);
const read=async(response,status)=>{const r=await response;assert.equal(r.status,status,await r.clone().text());return r.json()};

test('Exact native verified owner cards opt-in reduces transfer without changing legacy list, detail or cursor authority',{timeout:90000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
  BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex')};
 const {outputFiles}=await build({entryPoints:[resolve(root,'workers/application/index.mjs')],bundle:true,write:false,platform:'browser',format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outbound=[],mf=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'app.mjs',contents:outputFiles[0].text}],bindings,
   d1Databases:{DB:'cards-db'},r2Buckets:{DRAFTS:'cards-drafts',PUBLISHED_HTML:'cards-live',PUBLIC_ASSETS:'cards-assets'},outboundService:'deny'},
  {name:'deny',compatibilityDate:'2026-12-10',modules:true,script:'export default{fetch(req,env){return env.RECORD.fetch(req)}}',serviceBindings:{RECORD(req){outbound.push(new URL(req.url).hostname);return new Response(null,{status:502});}}}
 ]}));
 t.after(async()=>{await mf.dispose();assert.deepEqual(outbound,[])});
 const app=await mf.getWorker('app'),db=await mf.getD1Database('DB','app');
 for(const f of base)await db.batch(migration(await readFile(resolve(root,'workers/application/migrations',f),'utf8')).map(x=>db.prepare(x)));
 const req=(p,{method='GET',cookie,headers={},data}={})=>app.fetch(origin+p,{method,redirect:'manual',
  headers:{origin,...(cookie?{cookie}:{}),...(data===undefined?{}:{'content-type':'application/json'}),...headers},
  ...(data===undefined?{}:{body:JSON.stringify(data)})});
 const scope=owner=>({'x-invitation-context':encodeURIComponent(owner.id)});
 const own=(owner,p,options={})=>req(p,{...options,cookie:owner.cookie,headers:{...scope(owner),...options.headers}});
 async function actor(label){
  const email='fictional-list-'+label+'@example.invalid',password='Fixture-'+randomBytes(16).toString('hex');
  const before=new Set((await db.prepare("SELECT id FROM auth_email_outbox WHERE purpose='verify'").all()).results.map(x=>x.id));
  await read(req('/api/auth/sign-up/email',{method:'POST',data:{name:'Fictional '+label,email,password}}),200);
  const rows=(await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").all()).results.filter(x=>!before.has(x.id));
  assert.equal(rows.length,1);const mail=await readAuthEmail(bindings,rows[0]);assert.equal(mail.email,email);assert.equal(new URL(mail.url).origin,origin);
  const verified=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verified.status));await verified.body?.cancel();
  const r=await req('/api/auth/sign-in/email',{method:'POST',data:{email,password}});
  const cookie=r.headers.getSetCookie().find(h=>h.startsWith('__Secure-better-auth.session_token=')).split(';')[0];await read(r,200);
  const s=await read(req('/api/auth/get-session?disableCookieCache=true',{cookie}),200);
  assert.equal(s.user.emailVerified,true);assert.equal(s.session.userId,s.user.id);
  return {id:s.user.id,cookie};
 }
 const owner=await actor('owner'),other=await actor('other');assert.notEqual(owner.id,other.id);
 const newDraft=await read(own(owner,listPath,{method:'POST',data:{templateId:'naadu'}}),201);
 const newPath=listPath+'/'+newDraft.id;
 const phrase='Fictional event notes, Kannada ಕನ್ನಡ, Hindi समारोह. ';
 const saved=await read(own(owner,newPath,{method:'PUT',data:{version:newDraft.version,draft:{...newDraft.draft,title:'Same saved title',description:phrase.repeat(6),
   sections:Array.from({length:8},(_,i)=>({id:'fictional-note-'+i,type:'text',enabled:true,title:'Fictional '+i,text:phrase.repeat(4)}))}}}),200);
 assert.equal(saved.version,newDraft.version+1);
 const otherDraft=await read(own(other,listPath,{method:'POST',data:{templateId:'naadu'}}),201);
 const row=await db.prepare('SELECT * FROM invitations WHERE id=?').bind(newDraft.id).first();
 const actualDraft=JSON.parse(row.draft);assert.equal(actualDraft.title,'Same saved title');assert.equal(actualDraft.sections.length,8);
 // Disposable pagination/layout fixture only. Exact current native ordinary
 // saved shape cloned into 100 synthetic historical rows with a tied clock.
 // A few fictional records exercise the pre-existing formal classifier, not
 // a formal release, role, route or consent. No assets or customer data.
 const ts=1_800_000_000_000,older=ts-1;
 await db.prepare('UPDATE invitations SET updated_at=? WHERE id=?').bind(older,newDraft.id).run();
 const insert=db.prepare('INSERT INTO invitations (id,owner_id,public_id,template_id,draft,draft_version,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)');
 const fixtures=Array.from({length:100},(_,i)=>{
  const n=i+1;
  const d={...actualDraft,...(n===1?{formalBindings:[]}:n===2?{_formalReview:null}:n===3?{_versions:{schema:'2',template:1,renderer:1}}:n===4?{_versions:{schema:1,template:'8',renderer:1}}:n===5?{_versions:{schema:1,template:1,renderer:'8'}}:{})};
  if(n===6)d.title=''; // Existing Untitled invitation display fallback.
  return insert.bind(legacyId(n),owner.id,publicId(n),'naadu',JSON.stringify(d),2,ts,ts);
 });
 await db.batch(fixtures);
 const snapshot=async()=>(await db.prepare('SELECT * FROM invitations ORDER BY id').all()).results;
 const stored=await snapshot();assert.equal(stored.length,102);
 const asList=async(owner,headers={},suffix='')=>{
  const res=await own(owner,listPath+suffix,{headers});assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'no-store');
  const bytes=await res.text();return {bytes:Buffer.byteLength(bytes),value:JSON.parse(bytes)};
 };
 const legacy=await asList(owner),compact=await asList(owner,view);
 assert.deepEqual(Object.keys(legacy.value).sort(),['invitations','nextCursor','ownerId','pageCursor']);
 assert.equal(compact.value.view,'cards-v1');assert.equal(legacy.value.ownerId,owner.id);assert.equal(compact.value.ownerId,owner.id);
 assert.equal(compact.value.invitations.length,100);assert.equal(legacy.value.invitations.length,100);
 assert.equal(compact.value.pageCursor,null);assert.equal(compact.value.nextCursor,legacy.value.nextCursor);
 assert.deepEqual(compact.value.invitations.map(x=>x.id),Array.from({length:100},(_,i)=>legacyId(100-i)));
 for(let i=0;i<100;i++){
  const card=compact.value.invitations[i],full=legacy.value.invitations[i],n=100-i;
  assert.deepEqual(card,{id:full.id,templateId:full.templateId,version:full.version,updatedAt:full.updatedAt,title:full.draft.title,
    draftTemplateId:full.draft.templateId,formalCandidate:n<=5});
  assert.equal(Object.hasOwn(card,'draft'),false);assert.equal(Object.hasOwn(card,'publicId'),false);assert.equal(Object.hasOwn(card,'order'),false);
 }
 assert.ok(compact.bytes<legacy.bytes/4,{legacy:legacy.bytes,compact:compact.bytes});
 t.diagnostic(JSON.stringify({scope:'Fictional 100 same-shape cards',legacyBytes:legacy.bytes,compactBytes:compact.bytes}));
 const parsed=parseInvitationListCards(compact.value,owner.id,null);assert.equal(parsed.kind,'cards');assert.equal(parsed.items.length,100);
 assert.ok(parsed.items.every(isVerifiedInvitationListCard));
 const old=parseInvitationListCards(legacy.value,owner.id,null);assert.equal(old.kind,'legacy');
 assert.deepEqual(old.items,legacy.value.invitations);assert.ok(old.items.every(x=>!isVerifiedInvitationListCard(x)));
 const forged=parseInvitationListCards({invitations:compact.value.invitations},owner.id,null);
 assert.ok(forged.items.every(x=>!isVerifiedInvitationListCard(x))); // absent exact envelope never a card.
 const suffix='?before='+encodeURIComponent(compact.value.nextCursor);
 const page2=await asList(owner,view,suffix),old2=await asList(owner,{},suffix);
 assert.equal(page2.value.pageCursor,compact.value.nextCursor);assert.equal(page2.value.nextCursor,null);
 assert.equal(page2.value.invitations.length,1);
 assert.deepEqual(page2.value.invitations[0],{id:newDraft.id,templateId:'naadu',version:saved.version,updatedAt:older,title:actualDraft.title,draftTemplateId:'naadu',formalCandidate:false});
 assert.deepEqual(old2.value.invitations.map(x=>x.draft),[actualDraft]);
 assert.equal(parseInvitationListCards(page2.value,owner.id,compact.value.nextCursor).kind,'cards');
 // Original unscoped response remains unchanged, including its recent-list
 // length and exact full DTO. Unknown opt-in header also remains legacy.
 const unscoped=await read(req(listPath,{cookie:owner.cookie}),200);assert.deepEqual(Object.keys(unscoped),['invitations']);
 assert.equal(unscoped.invitations.length,100);assert.ok(unscoped.invitations.every(x=>x.draft&&typeof x.draft==='object'));
 const unknown=await asList(owner,{'x-invitation-list-view':'future-unknown'});assert.deepEqual(unknown.value,legacy.value);
 const exactDetail=await read(own(owner,newPath),200);assert.equal(exactDetail.id,newDraft.id);assert.equal(exactDetail.version,saved.version);
 assert.deepEqual(exactDetail.draft,actualDraft);assert.equal(Object.hasOwn(exactDetail,'view'),false);
 const ownOther=await asList(other,view);assert.deepEqual(ownOther.value.invitations.map(x=>x.id),[otherDraft.id]);assert.equal(ownOther.value.ownerId,other.id);
 assert.equal(parseInvitationListCards(ownOther.value,owner.id,null),null);
 assert.deepEqual(await read(own(other,listPath,{headers:{...view,...scope(owner)}}),409),{error:'invitation_account_changed'});
 assert.deepEqual(await read(req(listPath,{cookie:owner.cookie,headers:view}),400),{error:'invitation_context_required'});
 assert.deepEqual(await read(req(listPath,{headers:{...scope(owner),...view}}),401),{error:'sign_in_required'});
 const malformedCursor='?before=not-a-cursor';
 assert.deepEqual(await read(own(owner,listPath+malformedCursor,{headers:view}),400),{error:'invalid_invitation_cursor'});
 assert.deepEqual(await read(own(owner,listPath+suffix+'&before='+encodeURIComponent(compact.value.nextCursor),{headers:view}),400),{error:'invalid_invitation_cursor'});
 // Strict parser changes only the precise marker contract, including fields
 // and row identity/cursor; a malformed new response is not a legacy one.
 const mutate=(fn)=>{const copy=structuredClone(compact.value);fn(copy);assert.equal(parseInvitationListCards(copy,owner.id,null),null)};
 mutate(x=>x.view='other');mutate(x=>x.extra=true);mutate(x=>x.ownerId=other.id);mutate(x=>x.pageCursor='mismatch');
 mutate(x=>x.nextCursor='123:'+legacyId(3));mutate(x=>x.invitations[0].formalCandidate='false');
 mutate(x=>delete x.invitations[0].formalCandidate);mutate(x=>x.invitations[0].draftTemplateId=42);
 mutate(x=>x.invitations[0].version=0);mutate(x=>x.invitations[0].updatedAt=-1);
 mutate(x=>x.invitations[0].draft={});mutate(x=>x.invitations[1].id=x.invitations[0].id);
 mutate(x=>[x.invitations[1],x.invitations[2]]=[x.invitations[2],x.invitations[1]]);
 const badPage=structuredClone(page2.value);badPage.invitations=[compact.value.invitations.at(-1)];
 assert.equal(parseInvitationListCards(badPage,owner.id,compact.value.nextCursor),null);
 assert.deepEqual(await snapshot(),stored);
 // Separate disposable malformed own row: new opt-in cannot claim a valid
 // card from JSON null. The unrequested legacy behavior remains unchanged.
 const bad=legacyId(101);
 await insert.bind(bad,owner.id,publicId(101),'naadu','null',1,ts+1,ts+1).run();
 assert.deepEqual(await read(own(owner,listPath,{headers:view}),503),{error:'temporary_failure'});
 const oldBad=await asList(owner);assert.equal(oldBad.value.invitations[0].id,bad);assert.equal(oldBad.value.invitations[0].draft,null);
 await db.prepare('DELETE FROM invitations WHERE id=?').bind(bad).run();
 assert.deepEqual(await snapshot(),stored);
 // Verified-session gate uses actual native identity, not a request boolean.
 // Only this disposable actor's verification bit is toggled after the read
 // assertions; then restore the fixture. This is not a product state write.
 await db.prepare('UPDATE "user" SET "emailVerified"=0 WHERE "id"=?').bind(other.id).run();
 const unverified=await read(req('/api/auth/get-session?disableCookieCache=true',{cookie:other.cookie}),200);
 assert.equal(unverified.user.id,other.id);assert.equal(unverified.user.emailVerified,false);
 assert.deepEqual(await read(own(other,listPath,{headers:view}),403),{error:'verification_required'});
 const legacyStill=await asList(other);assert.deepEqual(legacyStill.value.invitations.map(x=>x.id),[otherDraft.id]);
 await db.prepare('UPDATE "user" SET "emailVerified"=1 WHERE "id"=?').bind(other.id).run();
 assert.deepEqual(await snapshot(),stored);
 for(const table of ['media','payment_orders','payment_captures','entitlements','publication_jobs','publication_live','preview_grants','revisions']){
  assert.equal(Number((await db.prepare('SELECT count(*) n FROM '+table).first()).n),0,table);
 }
 for(const name of ['DRAFTS','PUBLISHED_HTML','PUBLIC_ASSETS'])assert.deepEqual((await (await mf.getR2Bucket(name,'app')).list()).objects,[]);
 assert.deepEqual(outbound,[]);
});

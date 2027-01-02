import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readAuthEmail} from '../workers/application/auth-email.mjs';
import {makeInvitationPasswordVerifier} from '../workers/delivery/optional/private-invitation/entry.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),origin='https://localhost:8788',
 guestOrigin='https://invitation-fixture.example.invalid';
const hash=x=>createHash('sha256').update(x).digest('hex');
const wrapper=String.raw`
import {createApp} from './workers/application/index.mjs';
import {recordLocalFrozenCeremonyCalendar} from './tests/fixtures/customer-frozen-ceremony-calendar.mjs';
const app=createApp();
export default {async fetch(req,env,ctx){
 const u=new URL(req.url);
 if(u.origin!==env.APP_ORIGIN)return new Response(null,{status:404});
 if(['/__fixture/calendar','/__fixture/calendar-off','/__fixture/calendar-hold'].includes(u.pathname)){
  if(req.method!=='POST'||u.search)return new Response(null,{status:404});
  let local=u.pathname.endsWith('-off')?{...env,TEST_CUSTOMER_FROZEN_CEREMONY_CALENDAR:''}:env;
  if(u.pathname.endsWith('-hold')){
   const db=env.DB;
   local={...env,DB:new Proxy(db,{get(target,key){
    if(key==='prepare')return sql=>{
     const stmt=target.prepare(sql);
     if(sql!=='SELECT * FROM local_frozen_ceremony_calendars WHERE invitation_id=? AND revision_id=?')return stmt;
     return {bind(...args){const bound=stmt.bind(...args);return {async first(){
      const result=await bound.first(); // native exact committed receipt already read
      if(result){const h=await env.CALENDAR_FENCE.fetch('https://calendar-fence.fixture.invalid/read',{method:'POST'});
       if(h.status!==204)throw Error('fixture fence unavailable');}
      return result;
     }}}};
    };
    const value=target[key];return typeof value==='function'?value.bind(target):value;
   }})};
  }
  return Response.json(await recordLocalFrozenCeremonyCalendar(req,local,ctx,await req.json()));
 }
 if(!(u.pathname.startsWith('/api/auth/')||u.pathname==='/api/invitations'||
 /^\/api\/invitations\/[a-f0-9-]+(?:\/previews)?$/.test(u.pathname)))return new Response(null,{status:404});
 return app.fetch(req,env,ctx);
}};`;
async function ddl(db,path){
 let buf='',trigger=false;
 for(const line of (await readFile(resolve(root,path),'utf8')).split(/\r?\n/)){
  if(/^\s*--/.test(line)||!line.trim())continue;
  buf+=line+'\n';if(/CREATE TRIGGER/i.test(line))trigger=true;
  if((trigger&&/\bEND;\s*$/i.test(line))||(!trigger&&/;\s*$/.test(line))){await db.prepare(buf.trim()).run();buf='';trigger=false;}
 }
 assert.equal(buf.trim(),'');
}
test('native owner frozen ceremony calendar receipt generates same-generation unlocked fictional ICS without changing V1',{timeout:120000},async t=>{
 const bindings={APP_ORIGIN:origin,APP_ENV:'development',AUTH_LOCAL_DEV:'true',AUTH_EMAIL_MODE:'capture',
 BETTER_AUTH_SECRET:randomBytes(36).toString('hex'),AUTH_EMAIL_OUTBOX_KEY:randomBytes(36).toString('hex'),
 SHARED_PREVIEW_POLICY:JSON.stringify({scope:'preview',recipientVerification:'verified-email',ownerCounts:true,
 pendingReserves:true,replacements:false,clock:'issuance',replenish:false}),
 TEST_CUSTOMER_FROZEN_CEREMONY_CALENDAR:'local-v1'};
 const privacy={PRIVATE_INVITATION_ACCESS:'enabled',PRIVATE_INVITATION_POLICY_APPROVED:'true',PRIVATE_INVITATION_ORIGIN:guestOrigin,
 PRIVATE_INVITATION_RATE_KEY:'synthetic-calendar-fixture-rate-key-only',PRIVATE_INVITATION_RATE_WINDOW_MS:'600000',
 PRIVATE_INVITATION_RATE_PER_CLIENT:'2',PRIVATE_INVITATION_RATE_PER_SITE:'20'};
 const {outputFiles}=await build({stdin:{contents:wrapper,resolveDir:root},bundle:true,write:false,platform:'browser',
 format:'esm',conditions:['workerd','worker','module'],external:['node:*','cloudflare:*']});
 const outgoing=[];let fence=null;
 const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve};};
 const fenceService=async req=>{
  if(req.method!=='POST'||new URL(req.url).pathname!=='/read'||!fence||fence.taken)return new Response(null,{status:404});
  const held=fence;held.taken=true;held.ready.resolve();await held.release.promise;return new Response(null,{status:204});
 };
 const native=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[
 {name:'calendar-protected',compatibilityDate:'2026-12-10',modules:[{type:'ESModule',path:'entry.mjs',contents:await readFile(resolve(root,'workers/delivery/optional/private-invitation/entry.mjs'),'utf8')}],
 bindings:privacy,d1Databases:{INVITATION_ACCESS_DB:'fictional-calendar-access'},
 r2Buckets:{PUBLISHED_HTML:'controlled-html',CONTROLLED_INVITATION_MEDIA:'controlled-media'},outboundService:'deny'},
 {name:'calendar-app',compatibilityDate:'2026-12-10',compatibilityFlags:['nodejs_compat'],modules:[{type:'ESModule',path:'application.mjs',contents:outputFiles[0].text}],
 bindings,d1Databases:{DB:'fictional-calendar-app'},r2Buckets:{DRAFTS:'private',PUBLISHED_HTML:'ordinary',PUBLIC_ASSETS:'assets'},serviceBindings:{CALENDAR_FENCE:fenceService},outboundService:'deny'},
 {name:'deny',compatibilityDate:'2026-12-10',modules:true,
 script:'export default {fetch(r,e){return e.RECORD.fetch(r)}}',
 serviceBindings:{RECORD(r){outgoing.push(new URL(r.url).hostname);return new Response(null,{status:502})}}}
 ]}));t.after(async()=>{fence?.release.resolve();await native.dispose();assert.deepEqual(outgoing,[]);});
 const app=await native.getWorker('calendar-app'),
 db=await native.getD1Database('DB','calendar-app'),access=await native.getD1Database('INVITATION_ACCESS_DB','calendar-protected'),
 drafts=await native.getR2Bucket('DRAFTS','calendar-app'),html=await native.getR2Bucket('PUBLISHED_HTML','calendar-protected'),
 media=await native.getR2Bucket('CONTROLLED_INVITATION_MEDIA','calendar-protected');
 for(const name of (await readdir(resolve(root,'workers/application/migrations'))).filter(f=>f.endsWith('.sql')).sort()){
  const sql=await readFile(resolve(root,'workers/application/migrations',name),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;(?=\s*(?:CREATE|INSERT|ALTER|$))/).map(x=>x.trim()).filter(Boolean).map(x=>db.prepare(x)));
 }
 await ddl(db,'tests/fixtures/customer-frozen-ceremony-calendar.sql');
 await ddl(access,'workers/delivery/optional/private-invitation/0001.sql');
 const json=async(r,status)=>{assert.equal(r.status,status,await r.clone().text());return r.json();};
 const post=(path,body,cookie)=>app.fetch(origin+path,{method:'POST',redirect:'manual',
 headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(body)});
 async function account(label){
  const email='fictional-calendar-'+label+'@example.invalid',password='Fictional-'+randomBytes(20).toString('hex');
  const previous=new Set((await db.prepare("SELECT id FROM auth_email_outbox WHERE purpose='verify'").all()).results.map(x=>x.id));
  await json(await post('/api/auth/sign-up/email',{name:'Fictional '+label,email,password}),200);
  const rows=(await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").all()).results.filter(x=>!previous.has(x.id));assert.equal(rows.length,1);
  const mail=await readAuthEmail(bindings,rows[0]);assert.equal(mail.email,email);
  const verify=await app.fetch(mail.url,{redirect:'manual'});assert.ok([302,303].includes(verify.status));await verify.body?.cancel();
  const signed=await post('/api/auth/sign-in/email',{email,password}),
   cookie=signed.headers.getSetCookie().find(x=>/^(?:__Secure-)?better-auth.session_token=/.test(x)).split(';')[0];
  await json(signed,200);const native=await json(await app.fetch(origin+'/api/auth/get-session?disableCookieCache=true',{headers:{cookie}}),200);
  assert.equal(native.user.emailVerified,true);assert.equal(native.session.userId,native.user.id);return {id:native.user.id,cookie,sessionId:native.session.id,email,password};
 }
 const owner=await account('owner'),other=await account('other');
 const created=await json(await post('/api/invitations',{templateId:'naadu'},owner.cookie),201),api='/api/invitations/'+created.id;
 const row=(id,title,enabled=true,date='2030-01-02',time='09:30')=>({id,title,enabled,date,time,timeZone:'Asia/Kolkata',venue:'Fictional hall'});
 const ceremonies=[row('visible-first','Fictional morning ceremony'),row('hidden','Private fixture ceremony',false),
 row('canceled','Fictional canceled ceremony'),row('date-only','Fictional date-only ceremony',true,'2030-01-03','')];
  const saved=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie:owner.cookie,'content-type':'application/json'},
 body:JSON.stringify({version:created.version,draft:{...created.draft,title:'Fictional frozen invitation',ceremonies}})}),200);
 const preview=await json(await post(api+'/previews',{idempotencyKey:'fictional-calendar-freeze-only',memberEmails:[]},owner.cookie),201);
 const frozen=await db.prepare('SELECT * FROM revisions WHERE invitation_id=? AND draft_version=?').bind(created.id,saved.version).first();
 assert.ok(frozen);assert.deepEqual(JSON.parse(frozen.snapshot)._versions,{schema:1,template:1,renderer:1});
 const grant=await db.prepare('SELECT revision_id,html_key FROM preview_grants WHERE id=?').bind(preview.id).first();
 assert.equal(grant.revision_id,frozen.id);const oldHtml=await (await drafts.get(grant.html_key)).text();
 const invite=await db.prepare('SELECT * FROM invitations WHERE id=?').bind(created.id).first();assert.equal(invite.owner_id,owner.id);
 const command={invitationId:created.id,revisionId:frozen.id,draftVersion:saved.version,eventState:'scheduled',functions:[
 {id:'visible-first',status:'scheduled',startsAt:'2030-01-02T04:00:00Z'},{id:'hidden',status:'scheduled',startsAt:'2030-01-02T04:00:00Z'},
 {id:'canceled',status:'canceled'},{id:'date-only',status:'scheduled'}]};
 const record=(cmd=command,cookie=owner.cookie,path='/__fixture/calendar')=>post(path,cmd,cookie).then(r=>json(r,200));
 const rows=()=>db.prepare('SELECT * FROM local_frozen_ceremony_calendars').all().then(r=>r.results);
 const financial=async()=>Promise.all(['payment_orders','payment_captures','entitlements','publication_jobs','publication_live'].map(table=>db.prepare('SELECT * FROM '+table).all().then(r=>r.results)));
 const baseline=await financial();assert.ok(baseline.every(a=>!a.length));
 assert.deepEqual(await record(command,owner.cookie,'/__fixture/calendar-off'),{state:'unavailable'});
 assert.deepEqual(await record(command,''),{state:'unavailable'});
 assert.deepEqual(await record(command,other.cookie),{state:'unavailable'});
 const wrong=structuredClone(command);wrong.functions[0].startsAt='2030-01-02T03:30:00Z';
 assert.deepEqual(await record(wrong),{state:'unavailable'});assert.deepEqual(await rows(),[]);
 const committed=await record();assert.equal(committed.state,'recorded');const receipt=committed.receipt;
 assert.deepEqual(receipt.sheet.functions,command.functions);assert.equal(receipt.snapshotDigest,hash(frozen.snapshot));
 assert.equal(receipt.revisionId,frozen.id);assert.equal(receipt.draftVersion,saved.version);assert.equal(receipt.assets.length,1);
 const asset=receipt.assets[0];assert.equal(asset.functionId,'visible-first');assert.equal(asset.sha256,hash(asset.ics));
 assert.match(asset.ics,/DTSTART:20300102T040000Z\r\n/);
 assert.match(asset.ics,/SUMMARY:Fictional morning ceremony\r\n/);
 assert.doesNotMatch(asset.ics,/Private fixture ceremony|Fictional canceled ceremony|Fictional date-only ceremony/);
 assert.match(asset.ics,new RegExp('UID:'+created.id+'\\.visible-first@shubhavele'));
 const persisted=await rows();assert.equal(persisted.length,1);assert.equal(persisted[0].payload_digest,hash(persisted[0].payload_json));
 assert.deepEqual(await record(),committed);
 // Direct native SQL adversarial persistence checks. The same-key BEFORE
 // INSERT must prevent OR REPLACE even when recursive triggers are disabled.
 const stored=persisted[0],replacementJson=JSON.stringify({...committed.receipt,asOf:'2030-01-01T00:00:00Z'});
 const replacement=await db.prepare(`INSERT OR REPLACE INTO local_frozen_ceremony_calendars
  (invitation_id,revision_id,owner_id,draft_version,snapshot_digest,command_digest,payload_json,payload_digest,recorded_at)
  VALUES(?,?,?,?,?,?,?,?,?)`).bind(stored.invitation_id,stored.revision_id,stored.owner_id,stored.draft_version,
  stored.snapshot_digest,stored.command_digest,replacementJson,hash(replacementJson),stored.recorded_at+1).run();
 assert.equal(replacement.meta.changes,0);assert.deepEqual(await rows(),persisted);
 await assert.rejects(db.prepare('UPDATE local_frozen_ceremony_calendars SET recorded_at=recorded_at+1 WHERE invitation_id=?').bind(created.id).run(),/immutable local calendar receipt/);
 await assert.rejects(db.prepare('DELETE FROM local_frozen_ceremony_calendars WHERE invitation_id=?').bind(created.id).run(),/immutable local calendar receipt/);
 assert.deepEqual(await rows(),persisted);
 const changed=structuredClone(command);changed.functions[0]={id:'visible-first',status:'postponed'};
 assert.deepEqual(await record(changed),{state:'conflict'});assert.deepEqual(await rows(),persisted);
 // Exact same persisted generated asset, not the old hand-written #406 ICS.
 // This is fixture-only protected delivery provisioning. No native product
 // publication or calendar link added to V1. Protected HTML is a minimal
 // synthetic assertion host, not a product renderer.
 const id=invite.public_id,generation=1,path='/i/'+id+'/assets/'+asset.assetId,
 pass='Fictional calendar passphrase 47!',verifier=await makeInvitationPasswordVerifier(pass),
 expiry=Date.now()+3600000;
 await access.prepare(`INSERT INTO controlled_invitation_access(public_id,access_revision,publication_generation,mode,expires_ms,password_salt,password_hash,session_ttl_ms,updated_by)
 VALUES(?,1,1,'password',?,?,?,?,?)`).bind(id,expiry,verifier.passwordSalt,verifier.passwordHash,120000,'synthetic-calendar-operator').run();
 await media.put('live/'+id+'/'+generation+'/assets/'+asset.assetId,asset.ics,{customMetadata:{kind:'guest-media',publicId:id,generation:String(generation),assetId:asset.assetId},httpMetadata:{contentType:'text/calendar'}});
 // Hardcoded safe fixture assertion text must match the actual generated receipt.
 assert.equal(asset.when,'2030-01-02 09:30 (Asia/Kolkata)');
 await html.put('live/'+id+'/index.html','<html><p>'+asset.when+'</p><a href="'+path+'">Add to calendar</a></html>',
 {customMetadata:{kind:'live',publicId:id,generation:String(generation),expiresAt:String(expiry)}});
 const visit=(p,opts={})=>native.dispatchFetch(guestOrigin+p,opts);
 const deny=async(cookie,method='GET')=>{
  const response=await visit(path,{method,headers:cookie?{cookie}:{}});
  assert.equal(response.status,404);assert.equal(response.headers.get('content-disposition'),null);
  assert.match(response.headers.get('cache-control'),/no-store/);assert.doesNotMatch(await response.text(),/BEGIN:VCALENDAR|20300102T040000Z/);
 };
 await deny();await deny(null,'HEAD');
 const locked=await visit('/i/'+id+'/');assert.doesNotMatch(await locked.text(),/2030-01-02|Add to calendar/);
 const unlock=()=>visit('/i/'+id+'/access',{method:'POST',redirect:'manual',
 headers:{origin:guestOrigin,'content-type':'application/x-www-form-urlencoded','cf-connecting-ip':'192.0.2.10'},
 body:new URLSearchParams({password:pass})});
 const unlocked=await unlock();assert.equal(unlocked.status,303,await unlocked.clone().text());const cookie=unlocked.headers.get('set-cookie').split(';')[0];
 const page=await visit('/i/'+id+'/',{headers:{cookie}});assert.match(await page.text(),/2030-01-02 09:30/);
 const got=await visit(path,{headers:{cookie}});assert.equal(got.status,200);assert.equal(got.headers.get('content-type'),'text/calendar');
 assert.equal(got.headers.get('content-disposition'),'attachment; filename="invitation.ics"');
 assert.match(got.headers.get('cache-control'),/private, no-store/);assert.equal(await got.text(),asset.ics);
 const head=await visit(path,{method:'HEAD',headers:{cookie}});assert.equal(head.status,200);assert.equal(await head.text(),'');
 await access.prepare('UPDATE controlled_invitation_access SET access_revision=2,publication_generation=2 WHERE public_id=?').bind(id).run();
 await deny(cookie);const next=await unlock();assert.equal(next.status,303,await next.clone().text());await deny(next.headers.get('set-cookie').split(';')[0]);
 // Deterministic lost-authority interleaving: the actual current native
 // stored receipt has been read inside fixture; expire only its fictional
 // disposable session before the final current owner/revision/DB clock fence.
 // The receipt must not be returned. No actual account or deletion.
 fence={ready:deferred(),release:deferred(),taken:false};
 const held=record(command,owner.cookie,'/__fixture/calendar-hold');
 await Promise.race([fence.ready.promise,held.then(()=>{throw Error('receipt returned before fence')})]);
 try{
  const expired=await db.prepare('UPDATE session SET expiresAt=? WHERE id=? AND userId=?')
   .bind('2000-01-01T00:00:00.000Z',owner.sessionId,owner.id).run();
  assert.equal(expired.meta.changes,1);
 }finally{fence.release.resolve();}
 assert.deepEqual(await held,{state:'unavailable'});fence=null;
 assert.deepEqual(await rows(),persisted);
 // Reauthenticate same fictional owner through unchanged native sign-in.
 const again=await post('/api/auth/sign-in/email',{email:owner.email,password:owner.password});
 owner.cookie=again.headers.getSetCookie().find(x=>/^(?:__Secure-)?better-auth.session_token=/.test(x)).split(';')[0];
 await json(again,200);assert.deepEqual(await record(),committed);
 // Original receipt remains immutable when actual owner edits a later draft.
 const newer=await json(await app.fetch(origin+api,{method:'PUT',headers:{origin,cookie:owner.cookie,'content-type':'application/json'},
 body:JSON.stringify({version:saved.version,draft:{...saved.draft,title:'Later private fictional invitation'}})}),200);
 assert.equal(newer.version,saved.version+1);assert.deepEqual(await record(),{state:'unavailable'});
 assert.deepEqual(await rows(),persisted);assert.equal(await (await drafts.get(grant.html_key)).text(),oldHtml);
 assert.deepEqual(await db.prepare('SELECT * FROM revisions WHERE id=?').bind(frozen.id).first(),frozen);
 assert.deepEqual(await financial(),baseline);
});
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {PASSWORD_UNLOCK_TTL_SETTING,normalizePrivacyUnlockPolicy,readInvitationPrivacyReadiness} from '../workers/application/invitation-privacy-readiness.mjs';

// Only pre-recorded inert fictional D1/R2 metadata. No password derivation,
// actual authority, guest session, real user, access route or public delivery.
const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
const base=(await Promise.all(['0001_auth','0002_invitations','0004_publication'].map(n=>read('workers/application/migrations/'+n+'.sql')))).flatMap(s=>s.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean));
function statements(sql){const out=[];let b='',trigger=false;
 for(const line of sql.split('\n')){const s=line.trim();if(!s||s.startsWith('--'))continue;b+=s+'\n';if(/^CREATE TRIGGER\b/i.test(s))trigger=true;
 if(s.endsWith(';')&&(!trigger||/\bEND;$/i.test(s))){out.push(b.trim());b='';trigger=false;}}
 assert.equal(b,'');return out;
}
const accessSchema=statements(await read('workers/delivery/optional/private-invitation/0001.sql'));
const origin='https://localhost:8787',request=new Request(origin+'/api/local-privacy-readiness'),owner='fictional-readiness-owner',session='fictional-readiness-session';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),pub=n=>'fictional-public-id-'+n;
const run=(db,sql,...v)=>db.prepare(sql).bind(...v).run();
const one=(db,sql,...v)=>db.prepare(sql).bind(...v).first();
const count=async(db,table)=>(await one(db,'SELECT count(*) AS n FROM '+table)).n;
const missing={state:'unavailable',deliveryProven:false};
const fixturePolicy=(observedAt,rev=1,value=3600000)=>({observedAt,rows:[{key:PASSWORD_UNLOCK_TTL_SETTING,value,revision:rev,recordedAt:1}]});

test('fresh exact configured unlock TTL has no inferred default or authority',()=>{
 const bounds={requestReceivedAt:100,now:120},s=fixturePolicy(110);
 assert.deepEqual(normalizePrivacyUnlockPolicy(s,bounds),{configuredUnlockTtlMs:3600000,revision:1,recordedAt:1});
 for(const v of [undefined,fixturePolicy(99),fixturePolicy(121),fixturePolicy(110,0),fixturePolicy(110,1,0),fixturePolicy(110,1,86400001),fixturePolicy(110,1,null),{...s,rows:[]},{...s,rows:[...s.rows,...s.rows]},{...s,rows:[{...s.rows[0],key:'unknown'}]}])assert.equal(normalizePrivacyUnlockPolicy(v,bounds),null);
 assert.equal(normalizePrivacyUnlockPolicy(fixturePolicy(110,2,7200000),bounds).configuredUnlockTtlMs,7200000);
});
test('native owner readiness matches exact observed D1/R2/access, never certifies protective delivery',{timeout:120000},async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'readiness-fixture',modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',compatibilityDate:'2026-12-10',d1Databases:{DB:'app-fixture',ACCESS:'access-fixture'},r2Buckets:{HTML:'metadata-fixture'},outboundService:'deny-fixture'},{name:'deny-fixture',modules:true,script:'export default {fetch(){throw Error("Unexpected egress")}}',compatibilityDate:'2026-12-10'}]}));
 t.after(()=>mf.dispose());
 const db=await mf.getD1Database('DB','readiness-fixture'),access=await mf.getD1Database('ACCESS','readiness-fixture'),bucket=await mf.getR2Bucket('HTML','readiness-fixture');
 await db.batch(base.map(s=>db.prepare(s)));await access.batch(accessSchema.map(s=>access.prepare(s)));
 const now=Date.now(),expires=now+3600000;
 await run(db,'INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)',owner,'Fictional readiness','fixture@example.invalid',1,now,now);
 await run(db,'INSERT INTO session(id,expiresAt,token,createdAt,updatedAt,userId) VALUES(?,?,?,?,?,?)',session,expires,'fixture-only-token',now,now,owner);
 for(const n of [1,2,3,4,5,6,7,8,9]){
  const revision=id(100+n),gen=2,pid=pub(n),i=id(n),expiry=n===8?now-1:expires;
  await run(db,'INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',i,owner,pid,'naadu','{}',now,now);
  await run(db,'INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES(?,?,?,?,?)',revision,i,1,'{}',now);
  await run(db,'INSERT INTO publication_live(invitation_id,public_id,generation,revision_id,kind,expires_at,observed_at) VALUES(?,?,?,?,?,?,?)',i,pid,gen,revision,'live',expiry,now);
  await run(db,'INSERT INTO publication_jobs(invitation_id,generation,request_key,revision_id,kind,expires_at,work_state,next_attempt_at,created_at,last_error) VALUES(?,?,?,?,?,?,?,?,?,?)',i,gen,'fixture-live-'+n,revision,'live',expiry,'done',now,now,n===9?'recovery-history-unverified':null);
  if(n===6)await run(db,'INSERT INTO publication_jobs(invitation_id,generation,request_key,revision_id,kind,work_state,next_attempt_at,created_at) VALUES(?,?,?,?,?,?,?,?)',i,gen+1,'fixture-withdraw-'+n,null,'tombstone','queued',now,now);
  if(n===9)await run(db,'UPDATE publication_jobs SET last_error=? WHERE invitation_id=? AND generation=?','recovery-history-missing',i,gen);
  const body='<!doctype html><p>Fictional inert metadata fixture.</p>',digest=createHash('sha256').update(body).digest('hex');
  await bucket.put('live/'+pid+'/index.html',body,{customMetadata:{publicId:pid,generation:String(gen),kind:'live',revisionId:n===7?id(999):revision,expiresAt:String(expiry),sha256:digest}});
  if(n===3)continue; // no controlled record
  // Synthetic inert placeholder bytes satisfy the existing schema's fixed
  // shape for a password-mode metadata row; no actual credential/verifier,
  // KDF, secret read or access operation is performed.
  if(n===2)await run(access,`INSERT INTO controlled_invitation_access(public_id,access_revision,publication_generation,mode,expires_ms,password_salt,password_hash,session_ttl_ms,updated_by)
   VALUES(?,1,?,'password',?,lower(hex(zeroblob(16))),lower(hex(zeroblob(32))),?,'fixture-only')`,pid,gen,expiry,3600000);
  else await run(access,`INSERT INTO controlled_invitation_access(public_id,access_revision,publication_generation,mode,expires_ms,updated_by)
   VALUES(?,1,?,'link',?,'fixture-only')`,pid,n===4?gen+1:gen,n===5?expiry+1:expiry);
 }
 let accessReads=0,policyReads=0;const narrow={prepare(sql){
  assert.match(sql,/^SELECT public_id,access_revision,publication_generation,mode,expires_ms,session_ttl_ms\s+FROM controlled_invitation_access WHERE public_id=\?$/);
  accessReads++;return access.prepare(sql);
 }};
 const appRead={prepare(sql){assert.match(sql.trim(),/^SELECT\b/i);return db.prepare(sql)}};
 const env={DB:appRead,INVITATION_ACCESS_DB:narrow,PUBLISHED_HTML:{head:bucket.head.bind(bucket)},APP_ENV:'development',APP_ORIGIN:origin,AUTH_LOCAL_DEV:'true',CUSTOMER_PRIVACY_READINESS_LOCAL:'true'};
 const readPolicy=async input=>{assert.deepEqual(Object.keys(input),['requestReceivedAt']);policyReads++;return fixturePolicy(Date.now())};
 const scope=n=>({request,ownerId:owner,sessionId:session,invitationId:id(n),readPolicy});
 const read=(n,o={},e=env)=>readInvitationPrivacyReadiness(e,{...scope(n),...o});
 assert.deepEqual(await read(1,{}, {...env,CUSTOMER_PRIVACY_READINESS_LOCAL:undefined}),missing);
 assert.deepEqual(await read(1,{ownerId:'fixture-foreign'}),missing);assert.deepEqual(await read(1,{sessionId:'fixture-invalid'}),missing);
 assert.equal(policyReads,0);assert.equal(accessReads,0);
 const link={state:'configured-record-only',deliveryProven:false,mode:'link',accessRevision:1,publicationGeneration:2,expiresAt:expires,recordedUnlockTtlMs:null,configuredUnlockTtlMs:3600000,ttlPolicyMatches:null};
 assert.deepEqual(await read(1),link);
 const pw={...link,mode:'password',recordedUnlockTtlMs:3600000,ttlPolicyMatches:true};
 assert.deepEqual(await read(2),pw);
 assert.deepEqual(await read(2,{readPolicy:async()=>fixturePolicy(Date.now(),2,7200000)}),{...pw,configuredUnlockTtlMs:7200000,ttlPolicyMatches:false});
 for(const n of [3,4,5,6,7,8,9])assert.deepEqual(await read(n),missing,'invalid observation '+n);
 assert.deepEqual(await read(1,{readPolicy:async()=>undefined}),missing);
 let call=0;assert.deepEqual(await read(1,{readPolicy:async()=>fixturePolicy(Date.now(),++call)}),missing);
 // Deterministic fictional access row revision change between observations.
 // Test-only link metadata changes; no password, grant or guest route.
 assert.deepEqual(await read(1,{readPolicy:async()=>{await run(access,'UPDATE controlled_invitation_access SET access_revision=2 WHERE public_id=?',pub(1));return fixturePolicy(Date.now())}}),missing);
 assert.deepEqual(await read(1),{...link,accessRevision:2});
 // Current native session loss after a previously valid first observation.
 assert.deepEqual(await read(2,{readPolicy:async()=>{await run(db,'UPDATE session SET expiresAt=? WHERE id=?',now-1,session);return fixturePolicy(Date.now())}}),missing);
 assert.deepEqual(await read(2),missing);
 assert.equal(await count(db,'invitations'),9);assert.equal(await count(db,'publication_live'),9);assert.equal(await count(access,'controlled_invitation_access'),8);
 assert.equal(await count(access,'controlled_invitation_sessions'),0);assert.equal(await count(access,'controlled_invitation_login_attempts'),0);
 assert.ok(accessReads>0);assert.ok(policyReads>0);
 t.diagnostic('Native owner/session and current live metadata, exact controlled record only, TTL mismatch explicit, missing/stale/pending/recovery held, changed access or policy and session loss fail closed, never claims delivery protection.');
});

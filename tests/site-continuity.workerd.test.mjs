import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {execFileSync} from 'node:child_process';import {createHash} from 'node:crypto';import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {requestSiteContinuityIntent} from '../workers/application/site-continuity.mjs';
import {initialPublicationStatement,runPublicationJobs,liveKey} from '../workers/application/publication.mjs';
import {normalizeInvitation,renderInvitationHtml} from '../workers/shared/invitations.mjs';
import delivery from '../workers/delivery/index.mjs';
const h=x=>createHash('sha256').update(x).digest('hex'),day=86400000,held=x=>assert.deepEqual(x,{state:'continuity-unavailable'});
const statements=p=>JSON.parse(execFileSync('python3',['-c','import sqlite3,sys,json\nout=[];s=""\nfor l in sys.stdin:\n s+=l\n if sqlite3.complete_statement(s):out.append(s.strip());s=""\nassert not s.strip();print(json.dumps(out))'],{input:readFileSync(new URL('../'+p,import.meta.url)),encoding:'utf8'}));
async function migrate(db,paths){for(const p of paths)for(const s of statements(p))await db.prepare(s).run();}
const exec=(db,sql,...p)=>db.prepare(sql).bind(...p).run();const first=(db,sql,...p)=>db.prepare(sql).bind(...p).first();
async function fixture(t){
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'continuity',modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',compatibilityDate:'2026-12-10',d1Databases:['DB','STUDIO'],r2Buckets:['PUBLISHED_HTML'],outboundService:'denied'},{name:'denied',modules:true,script:'export default{fetch(){throw Error("No external service allowed")}}',compatibilityDate:'2026-12-10'}]}));t.after(()=>mf.dispose());
 const db=await mf.getD1Database('DB','continuity'),studio=await mf.getD1Database('STUDIO','continuity'),bucket=await mf.getR2Bucket('PUBLISHED_HTML','continuity');
 await migrate(db,['0001_auth','0002_invitations','0003_payments','0004_publication','0005_hosting','0006_commerce'].map(x=>'workers/application/migrations/'+x+'.sql').concat('workers/application/optional-migrations/site-continuity/0001.sql'));
 await migrate(studio,['studio-source/service/migrations/0001_photo_studio.sql','studio-source/service/migrations/0002_private_review.sql','studio-source/service/migrations/0003_owner_activation.sql','studio-source/service/proposed/0011_proof_allowance.sql','ops/cloudflare/studio-production/migrations/0012_production_proof_guard.sql','studio-source/service/optional/owner-evaluation/0015_evaluation.sql']);
 const now=Date.now();for(const u of ['fixture-owner','fixture-payer','fixture-publisher','fixture-second','fixture-other'])await exec(db,'INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)',u,'Fictional account',u+'@example.invalid',1,now,now);
 const env={APP_ENV:'development',AUTH_LOCAL_DEV:'true',APP_ORIGIN:'https://localhost:8788',TEST_SITE_CONTINUITY:'enabled',DB:db,PUBLISHED_HTML:bucket};
 const seed=async(name,{capture=true,paid=true,days=1,start=now-1000,end=start+days*day,deadline=now+60000,valid=now+60000,actor='fixture-publisher',payer='fixture-payer',authority=true}={})=>{
  const i='fixture-site-'+name,o='fixture-order-'+name,r='fixture-revision-'+name,g='fixture-authority-'+name,pub='fixture-public-id-'+name;
  const snapshot=JSON.stringify({...normalizeInvitation({templateId:'classic-ivory',title:'Fictional invitation '+name,sections:[{id:'note',type:'text',title:'Welcome',text:'Synthetic proof'}]}),_versions:{schema:1,template:1,renderer:1}});
  await exec(db,'INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',i,'fixture-owner',pub,'classic-ivory',snapshot,now-2000,now-2000);
  await exec(db,'INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES(?,?,?,?,?)',r,i,1,snapshot,now-2000);
  await exec(db,'INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,provider_order_id,created_at,expires_at,paid_at,hosting_offer,hosting_days) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',o,i,r,79900,'INR','cashfree_sandbox','fixture-key-'+name,paid?'paid':'active','fixture-provider-'+name,now-4000,now-3000,paid?now-2500:null,'test-fixture',days);
  if(capture)await exec(db,'INSERT INTO payment_captures VALUES(?,?,?,?,?)','fixture-capture-'+name,o,79900,'INR',now-2500);
  if(paid)await exec(db,'INSERT INTO entitlements VALUES(?,?,?)',i,o,now-2500);
  const data={i,o,r,g,pub,snapshot,start,end,deadline,valid,actor,payer};
  if(authority)await grant(data);return data;
 };
 async function grant(x){await exec(db,`INSERT INTO site_continuity_authorities(id,invitation_id,order_id,revision_id,owner_id,payer_id,publisher_id,workspace_ref,project_ref,snapshot_sha256,content_approval_sha256,rights_approval_sha256,payer_authority_sha256,publisher_authority_sha256,term_evidence_sha256,term_start,term_end,activation_deadline,approved_at,valid_until) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,x.g,x.i,x.o,x.r,'fixture-owner',x.payer,x.actor,'fixture-workspace','fixture-project',h(x.snapshot),h('content'),h('rights'),h('payer'),h('publisher'),h('term'),x.start,x.end,x.deadline,now-1000,x.valid);}
 const ask=(x,{actor=x.actor,key='fixture-request-'+x.g,e=env}={})=>requestSiteContinuityIntent(e,actor,{authorityId:x.g,requestKey:key});
 return {db,studio,bucket,env,seed,grant,ask,now};
}
test('existing funded guest URL, exact R2 ETag and purchased expiry survive actual Studio membership lapse; no fake Studio purchase',async t=>{
 const f=await fixture(t),x=await f.seed('live',{authority:false,start:f.now-day+60000,end:f.now+60000});const {studio,db,bucket,env}=f;
 await initialPublicationStatement(env,{invitationId:x.i,revisionId:x.r,orderId:x.o,expiresAt:x.end,now:Date.now()}).run();
 assert.deepEqual(await runPublicationJobs(env,{render:async()=>renderInvitationHtml(JSON.parse(x.snapshot))}),{done:1});
 const instant=Math.floor(Date.now()/1000);await exec(studio,'INSERT INTO photo_studios VALUES(?,?,?,?,?,?)','fixture-workspace','Fictional evaluation','owner-evaluation:fixture-workspace','fixture-publisher','fixture-grant',new Date().toISOString());
 await exec(studio,'INSERT INTO photo_evaluation_grants(studio_id,owner_subject,granted_by,issued_at,expires_at,max_bytes,max_photos) VALUES(?,?,?,?,?,?,?)','fixture-workspace','fixture-publisher','fixture-grant',instant-604797,instant+3,1e9,100);
 assert.equal((await first(studio,'SELECT count(*) n FROM photo_studio_memberships')).n,1);
 const url='https://shubhavele.life/i/'+x.pub+'/';const view=async()=>{const r=await delivery.fetch(new Request(url),{PUBLISHED_HTML:bucket});assert.equal(r.status,200);return {html:await r.text(),etag:r.headers.get('etag')};};
 const before=await view(),prior=await first(db,'SELECT * FROM publication_live WHERE invitation_id=?',x.i);
 while(Math.floor(Date.now()/1000)<instant+3)await new Promise(r=>setTimeout(r,50));
 assert.equal((await first(studio,'SELECT count(*) n FROM photo_studio_memberships')).n,0);assert.equal((await first(studio,'SELECT count(*) n FROM photo_verified_purchases')).n,0);
 assert.deepEqual(await view(),before);assert.deepEqual(await first(db,'SELECT * FROM publication_live WHERE invitation_id=?',x.i),prior);assert.equal((await bucket.head(liveKey(x.pub))).customMetadata.expiresAt,String(x.end));
 const time=Date.now;try{Date.now=()=>x.end;const r=await delivery.fetch(new Request(url),{PUBLISHED_HTML:bucket});assert.equal(r.status,404);}finally{Date.now=time;}
 await f.grant(x);held(await f.ask(x));assert.equal((await first(db,'SELECT count(*) n FROM site_continuity_intents')).n,0);
});
test('already funded unactivated site needs explicit independent scope and exact term; records only private intent, no payment or publication job',async t=>{
 const f=await fixture(t),x=await f.seed('new');held(await f.ask(x,{actor:'fixture-other'}));held(await f.ask(x,{e:{...f.env,TEST_SITE_CONTINUITY:undefined}}));held(await f.ask(x,{e:{...f.env,APP_ENV:'production'}}));
 const before=await first(f.db,'SELECT * FROM payment_orders WHERE id=?',x.o);const a=await f.ask(x);assert.equal(a.state,'continuity-review-ready');assert.equal(a.replayed,false);assert.deepEqual(Object.keys(a).sort(),['intentId','replayed','state']);
 const replay=await f.ask(x);assert.equal(replay.intentId,a.intentId);assert.equal(replay.replayed,true);held(await f.ask(x,{key:'another-request-key'}));
 assert.deepEqual(await first(f.db,'SELECT * FROM payment_orders WHERE id=?',x.o),before);assert.equal((await first(f.db,'SELECT count(*) n FROM publication_jobs')).n,0);assert.equal((await first(f.db,'SELECT count(*) n FROM publication_live')).n,0);assert.equal((await f.bucket.list()).objects.length,0);
 const row=await first(f.db,'SELECT term_start,term_end,activation_deadline FROM site_continuity_intents WHERE id=?',a.intentId);assert.deepEqual(row,{term_start:x.start,term_end:x.end,activation_deadline:x.deadline});
 await assert.rejects(exec(f.db,'UPDATE site_continuity_intents SET term_end=term_end+1 WHERE id=?',a.intentId),/immutable/);
 await assert.rejects(exec(f.db,'UPDATE site_continuity_authorities SET term_end=term_end+1 WHERE id=?',x.g),/immutable/);
 await exec(f.db,'UPDATE site_continuity_authorities SET revoked_at=? WHERE id=?',Date.now(),x.g);held(await f.ask(x));await assert.rejects(exec(f.db,'UPDATE site_continuity_authorities SET revoked_at=NULL WHERE id=?',x.g),/revoked once/);
});
test('missing capture/entitlement, wrong amount, unverified payer, missing independent evidence, stale snapshot, deadline and term mismatch all hold',async t=>{
 const f=await fixture(t);for(const [name,opts] of [['no-capture',{capture:false}],['unpaid',{paid:false}],['deadline',{deadline:f.now-1}],['term-mismatch',{end:f.now+120000}],['expired-review',{valid:f.now-1}]]){const x=await f.seed(name,opts);held(await f.ask(x));}
 const x=await f.seed('wrong-amount');await exec(f.db,'UPDATE payment_captures SET amount_paisa=100 WHERE order_id=?',x.o);held(await f.ask(x));
 const stale=await f.seed('stale');await exec(f.db,"UPDATE revisions SET snapshot=json_set(snapshot,'$.title','tampered fixture') WHERE id=?",stale.r);held(await f.ask(stale));
 const unverified=await f.seed('unverified');await exec(f.db,'UPDATE user SET emailVerified=0 WHERE id=?','fixture-payer');held(await f.ask(unverified));await exec(f.db,'UPDATE user SET emailVerified=1 WHERE id=?','fixture-payer');
 const noAuthority=await f.seed('no-authority',{authority:false});held(await f.ask(noAuthority));held(await requestSiteContinuityIntent(f.env,noAuthority.actor,{authorityId:noAuthority.g,requestKey:'fixture-request',workspaceRef:'foreign-workspace'}));assert.equal((await first(f.db,'SELECT count(*) n FROM site_continuity_intents')).n,0);
});
test('current live observation or pending job cannot be replaced; compromised authority revoked between read and write fails atomically',async t=>{
 const f=await fixture(t),queued=await f.seed('queued');await initialPublicationStatement(f.env,{invitationId:queued.i,revisionId:queued.r,orderId:queued.o,expiresAt:queued.end,now:Date.now()}).run();held(await f.ask(queued));
 const race=await f.seed('race');let attacked=false;const db=f.db;const gate={prepare(sql){const p=db.prepare(sql);return {bind(...args){const bound=p.bind(...args);return {first:()=>bound.first(),async run(){if(sql.startsWith('INSERT INTO site_continuity_intents')&&!attacked){attacked=true;await exec(db,'UPDATE site_continuity_authorities SET revoked_at=? WHERE id=?',Date.now(),race.g);}return bound.run();}}}}}};
 held(await f.ask(race,{e:{...f.env,DB:gate}}));assert.equal(attacked,true);assert.equal((await first(db,'SELECT count(*) n FROM site_continuity_intents')).n,0);
});
test('unknown existing R2 object blocks restored D1 continuity, and storage error fails closed',async t=>{
 const f=await fixture(t),x=await f.seed('orphan');await f.bucket.put(liveKey(x.pub),'synthetic existing object');held(await f.ask(x));assert.equal(await (await f.bucket.get(liveKey(x.pub))).text(),'synthetic existing object');
 const missing=await f.seed('storage-missing');held(await f.ask(missing,{e:{...f.env,PUBLISHED_HTML:{head(){throw Error('private storage unavailable')}}}}));assert.equal((await first(f.db,'SELECT count(*) n FROM site_continuity_intents')).n,0);
 const late=await f.seed('restored-late');let heads=0;const bucket=f.bucket;held(await f.ask(late,{e:{...f.env,PUBLISHED_HTML:{async head(key){if(++heads===2)await bucket.put(key,'synthetic concurrent restore');return bucket.head(key);}}}}));assert.equal(heads,2);assert.equal((await first(f.db,'SELECT count(*) n FROM site_continuity_intents')).n,1,'private audit intent may remain; it is not a publish job');assert.equal((await first(f.db,'SELECT count(*) n FROM publication_jobs')).n,0);assert.equal(await (await bucket.get(liveKey(late.pub))).text(),'synthetic concurrent restore');
});
test('two exact authorities race for one site: one effective intent, no duplicate publication or charge',async t=>{
 const f=await fixture(t),a=await f.seed('concurrent'),b={...a,g:'fixture-authority-second',actor:'fixture-second'};await f.grant(b);
 const results=await Promise.all([f.ask(a),f.ask(b)]);assert.equal(results.filter(r=>r.state==='continuity-review-ready').length,1);assert.equal((await first(f.db,'SELECT count(*) n FROM site_continuity_intents')).n,1);assert.equal((await first(f.db,'SELECT count(*) n FROM publication_jobs')).n,0);
});

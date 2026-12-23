import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openSyntheticMilestoneSource} from '../tools/marketing/synthetic-milestone-source.mjs';
import {openSyntheticIntake} from '../tools/marketing/synthetic-intake.mjs';
const when=1798012800100,noticeVersion='fixture-notice-v1';
async function rig(t){
 const dir=await mkdtemp(join(tmpdir(),'shv-server-milestones-')),file=join(dir,'app.sqlite'), db=new DatabaseSync(file);
 for(const f of ['0001_auth','0002_invitations','0004_publication'])
  db.exec(await readFile(new URL('../workers/application/migrations/'+f+'.sql',import.meta.url),'utf8'));
 const tenant=randomUUID(),consentRef=randomUUID(),choices={tenant,noticeVersion,consentRef,consentRevision:1,withdrawn:false,
  analytics_storage:true,ad_storage:false,ad_user_data:false,ad_personalization:false};
 const map=new Map(),verified=new Map();const src=openSyntheticMilestoneSource({applicationDb:file,allowedTenants:[tenant],
  resolveBinding:(_t,ref)=>map.get(ref),readVerifiedSandboxPurchase:(_t,ref)=>verified.get(ref)});
 const sealed=new WeakSet(),ctx=surface=>{const c={surface,tenant};sealed.add(c);return c;};
 const intake=openSyntheticIntake({file:join(dir,'analytics.sqlite'),allowedTenants:[tenant],noticeVersion,now:()=>when+11,
  authorizeContext:ctx=>sealed.has(ctx),readConsent:()=>choices,readReceipt:src.read});
 const bind=(name,extra={})=>{const b={tenant,name,channel:'direct',environment:'synthetic',eventKey:randomUUID(),conversionRef:randomUUID(),
  consentRef,noticeVersion,consentRevision:1,eventTime:when,...extra};map.set(b.conversionRef,b);return b;};
 const packet=b=>({name:b.name,eventKey:b.eventKey,conversionRef:b.conversionRef,consentRef,noticeVersion,consentRevision:1});
 t.after(async()=>{intake.close();src.close();db.close();await rm(dir,{recursive:true,force:true});});
 return {db,intake,ctx,bind,packet,src,map,verified,tenant,choices};
}
test('signup receipt requires existing verified account and exact time; wrong first UUID never displaces the canonical conversion',async t=>{
 const r=await rig(t),b=r.bind('signup_confirmed',{accountId:'fixture-account'}),ctx=r.ctx('server_identity'),p=r.packet(b);
 assert.equal(r.intake.confirm(ctx,p),'held');
 r.db.prepare('INSERT INTO "user" VALUES(?,?,?,?,?,?,?)').run(b.accountId,'Fixture User','fictional@example.invalid',0,null,when,when);
 assert.equal(r.intake.confirm(ctx,p),'held');r.db.exec('UPDATE "user" SET emailVerified=1');
 b.eventTime++;assert.equal(r.intake.confirm(ctx,p),'held');b.eventTime--;
 assert.equal(r.intake.confirm(ctx,{...p,eventKey:randomUUID()}),'held');assert.equal(r.intake.confirm(ctx,p),'recorded');
 const receipt=r.src.read(r.tenant,b.conversionRef,b.name);assert.ok(!JSON.stringify(receipt).includes('fixture-account'));
 assert.equal(r.intake.report(r.ctx('internal_report')).counts.signup_confirmed,1);
});
test('publishing requires exact owner, revision, observed generation and completed job; queue, tombstone, and different tenant are held',async t=>{
 const r=await rig(t),b=r.bind('publish_confirmed',{accountId:'fixture-owner',invitationId:'fixture-invite',revisionId:'fixture-rev',generation:1});
 const p=r.packet(b),ctx=r.ctx('server_publication');
 r.db.prepare('INSERT INTO invitations VALUES(?,?,?,?,?,?,?,?)').run(b.invitationId,b.accountId,'fixture-public','fixture-template','{}',1,when,when);
 r.db.prepare('INSERT INTO revisions VALUES(?,?,?,?,?)').run(b.revisionId,b.invitationId,1,'{}',when);
 r.db.prepare("INSERT INTO publication_jobs(invitation_id,generation,request_key,revision_id,kind,work_state,next_attempt_at,created_at) VALUES(?,?,?,?,'live','queued',?,?)")
  .run(b.invitationId,1,'fixture-request',b.revisionId,when,when);
 assert.equal(r.intake.confirm(ctx,p),'held');
 r.db.prepare("INSERT INTO publication_live VALUES(?,?,?,?,'live',NULL,?)").run(b.invitationId,'fixture-public',1,b.revisionId,when);
 assert.equal(r.intake.confirm(ctx,p),'held');
 r.db.prepare("UPDATE publication_jobs SET work_state='done',finished_at=?").run(when);
 b.accountId='fixture-other';assert.equal(r.intake.confirm(ctx,p),'held');b.accountId='fixture-owner';
 b.generation=2;assert.equal(r.intake.confirm(ctx,p),'held');b.generation=1;
 assert.equal(r.src.read(randomUUID(),b.conversionRef,b.name),null);
 assert.equal(r.intake.confirm(ctx,p),'recorded');assert.equal(r.intake.confirm(ctx,p),'duplicate');
 r.db.exec("UPDATE publication_live SET kind='tombstone',revision_id=NULL");
 assert.equal(r.src.read(r.tenant,b.conversionRef,b.name),null);
});
test('purchase bridge forwards only independently matched capture/entitlement result; never leaks app/order reference',async t=>{
 const r=await rig(t),b=r.bind('purchase_confirmed'),ctx=r.ctx('server_billing'),p=r.packet(b);
 assert.equal(r.intake.confirm(ctx,p),'held');
 const canonical={tenant:b.tenant,name:b.name,eventKey:b.eventKey,consentRef:b.consentRef,noticeVersion:b.noticeVersion,
  consentRevision:1,surface:'server_billing',eventTime:when};
 r.verified.set(b.conversionRef,{...canonical,eventKey:randomUUID()});assert.equal(r.intake.confirm(ctx,p),'held');
 r.verified.set(b.conversionRef,canonical);assert.equal(r.intake.confirm(ctx,p),'recorded');
 assert.equal(r.intake.report(r.ctx('internal_report')).counts.purchase_confirmed,1);
});

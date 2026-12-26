import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {requestProjectInvitationAssociation,appendProjectInvitationAssociationEvent,listCurrentProjectInvitationAssociations} from '../workers/application/project-invitation-associations.mjs';
const NOW=1766600000000;
const scope=(extra={})=>({ok:true,studioId:'fictional-studio-a',clientId:'fictional-client-a',projectId:'fictional-project-a',scopeKind:'owner-directory-record',observedAt:NOW,...extra});
const requestInput=(extra={})=>({verifiedStudioSubject:'fictional-studio-owner',intentKey:'fictional-intent-one',scope:scope(),...extra});
async function fixture(t){
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'relationship-data-fixture',modules:true,compatibilityDate:'2026-12-10',
  script:'export default {fetch(){return new Response(null,{status:405})}}',d1Databases:['DB']}]}));
 t.after(()=>mf.dispose());const db=await mf.getD1Database('DB','relationship-data-fixture');
 for(const file of ['migrations/0002_invitations.sql','optional-migrations/project-invitation-associations/0001.sql']){
  const sql=await fs.readFile(new URL('../workers/application/'+file,import.meta.url),'utf8');
  await db.batch(sql.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/).map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
 }
 for(const [id,owner] of [['fictional-invitation-a','fictional-customer-a'],['fictional-invitation-b','fictional-customer-b']])
  await db.prepare("INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES(?,?,?,?,?,?,?)")
   .bind(id,owner,'public-'+id,'naadu','{}',NOW-100,NOW-100).run();
 return db;
}
const rows=async(db,table)=>(await db.prepare('SELECT * FROM '+table+' ORDER BY 1').all()).results;
const request=(db,x=requestInput(),now=NOW)=>requestProjectInvitationAssociation(db,x,now);
const append=(db,x,now=NOW+5)=>appendProjectInvitationAssociationEvent(db,x,now);
const current=(db,s=scope({observedAt:NOW+10}))=>listCurrentProjectInvitationAssociations(db,{verifiedStudioSubject:'fictional-studio-owner',scope:s},NOW+10);
const event=(rid,extra={})=>({requestId:rid,eventRef:'fictional-consent',previousEventRef:null,state:'customer_approved',
 verifiedSubject:'fictional-customer-a',actorKind:'customer',invitationId:'fictional-invitation-a',customerSubject:'fictional-customer-a',scope:null,...extra});
const studio=(rid,extra={})=>event(rid,{eventRef:'fictional-confirmation',previousEventRef:'fictional-consent',state:'linked',
 verifiedSubject:'fictional-studio-owner',actorKind:'studio',scope:scope({observedAt:NOW+4}),...extra});
const conflict={ok:false,error:'relationship_receipt_conflict'},invalid={ok:false,error:'invalid_relationship_receipt'};
test('unlinked exact Studio request retries safely; independent intents/scopes remain distinct',async t=>{
 const db=await fixture(t),a=requestInput();
 const pair=await Promise.all([request(db,a),request(db,a)]);
 assert.deepEqual(pair.map(x=>x.replayed).sort(),[false,true]);
 assert.deepEqual(pair[0].record,pair[1].record);
 assert.equal((await rows(db,'project_invitation_requests')).length,1);
 assert.deepEqual(await current(db),{ok:true,records:[]});
 // Unclaimed customer cannot reject or withdraw another project's pending request.
 assert.deepEqual(await append(db,event(pair[0].record.requestId,{state:'rejected'}),NOW+2),conflict);
 assert.deepEqual(await append(db,event(pair[0].record.requestId,{state:'withdrawn'}),NOW+2),conflict);
 assert.deepEqual(await request(db,requestInput({verifiedStudioSubject:'other-fictional-owner'})),conflict);
 assert.deepEqual(await request(db,requestInput({scope:scope({observedAt:NOW+1})})),invalid);
 const b=await request(db,requestInput({intentKey:'fictional-intent-two'}));
 const c=await request(db,requestInput({scope:scope({studioId:'fictional-studio-b',clientId:'fictional-client-b',projectId:'fictional-project-b'})}));
 assert.equal(new Set([pair[0].record.requestId,b.record.requestId,c.record.requestId]).size,3);
 assert.deepEqual(await rows(db,'project_invitation_events'),[]);
});
test('two-party exact confirmation requires actual invitation ownership and fresh matching Studio observation',async t=>{
 const db=await fixture(t),before=await rows(db,'invitations'),a=await request(db),rid=a.record.requestId;
 assert.deepEqual(await append(db,event(rid,{verifiedSubject:'fictional-customer-b',customerSubject:'fictional-customer-b'}),NOW+2),conflict);
 assert.deepEqual(await append(db,studio(rid)),conflict);
 const approved=await append(db,event(rid),NOW+2);assert.equal(approved.ok,true);
 assert.deepEqual(await current(db),{ok:true,records:[]});
 assert.deepEqual(await append(db,studio(rid,{scope:scope({clientId:'wrong-client',observedAt:NOW+4})})),conflict);
 assert.deepEqual(await append(db,studio(rid,{scope:scope({observedAt:NOW+1})})),conflict);
 assert.deepEqual(await append(db,studio(rid,{invitationId:'fictional-invitation-b'})),conflict);
 const result=await append(db,studio(rid));assert.equal(result.ok,true);
 assert.deepEqual(await current(db),{ok:true,records:[{requestId:rid,invitationId:'fictional-invitation-a',linkedAt:NOW+5}]});
 assert.deepEqual(await append(db,studio(rid),NOW+6),{...result,replayed:true});
 assert.deepEqual(await append(db,event(rid),NOW+6),{...approved,replayed:true});
 assert.deepEqual(await current(db,scope({clientId:'wrong-client',observedAt:NOW+10})),{ok:true,records:[]});
 assert.deepEqual(await rows(db,'invitations'),before);
});
test('current app invitation ownership is rechecked before linking and current view; historic rows are not mutated',async t=>{
 const db=await fixture(t),rid=(await request(db)).record.requestId;
 assert.equal((await append(db,event(rid),NOW+2)).ok,true);
 // Fictional historical ownership change in disposable data, not a transfer service.
 await db.prepare('UPDATE invitations SET owner_id=? WHERE id=?').bind('fictional-customer-b','fictional-invitation-a').run();
 const prior=await rows(db,'project_invitation_events');
 assert.deepEqual(await append(db,studio(rid)),conflict);assert.deepEqual(await rows(db,'project_invitation_events'),prior);
 // Restore fixture precondition only; actual transfer/recovery remains outside this module.
 await db.prepare('UPDATE invitations SET owner_id=? WHERE id=?').bind('fictional-customer-a','fictional-invitation-a').run();
 assert.equal((await append(db,studio(rid))).ok,true);
 const linked=await rows(db,'project_invitation_events');
 await db.prepare('UPDATE invitations SET owner_id=? WHERE id=?').bind('fictional-customer-b','fictional-invitation-a').run();
 assert.deepEqual(await current(db),{ok:true,records:[]});assert.deepEqual(await rows(db,'project_invitation_events'),linked);
});
test('exact tuple duplicate confirmation cannot fork; cancellation rejection and withdrawal preserve history',async t=>{
 const db=await fixture(t),rids=[];
 for(const k of ['intent-a','intent-b','intent-c','intent-d'])rids.push((await request(db,requestInput({intentKey:k}))).record.requestId);
 const [a,b,c,d]=rids;
 for(const rid of [a,b,c])assert.equal((await append(db,event(rid),NOW+2)).ok,true);
 const results=await Promise.all([append(db,studio(a)),append(db,studio(b))]);
 assert.equal(results.filter(x=>x.ok).length,1);assert.equal(results.filter(x=>x.error===conflict.error).length,1);
 const winner=results.find(x=>x.ok).event.requestId,loser=winner===a?b:a;
 assert.equal((await append(db,studio(loser,{state:'rejected',eventRef:'fictional-rejection'}))).ok,true);
 assert.equal((await append(db,studio(c,{state:'rejected',eventRef:'fictional-other-rejection'}))).ok,true);
 assert.equal((await append(db,studio(d,{state:'canceled',eventRef:'fictional-cancel',previousEventRef:null,invitationId:null,customerSubject:null}))).ok,true);
 assert.deepEqual(await append(db,event(d),NOW+6),conflict);
 const withdrawal=event(winner,{state:'withdrawn',eventRef:'fictional-withdrawal',previousEventRef:'fictional-confirmation'});
 assert.equal((await append(db,withdrawal,NOW+6)).ok,true);
 assert.deepEqual(await current(db),{ok:true,records:[]});
 const all=await rows(db,'project_invitation_events');assert.equal(all.length,8);
 await assert.rejects(db.prepare("UPDATE project_invitation_events SET state='linked' WHERE request_id=? AND event_ref=?").bind(winner,'fictional-withdrawal').run(),/immutable/);
 await assert.rejects(db.prepare('INSERT OR REPLACE INTO project_invitation_events SELECT * FROM project_invitation_events WHERE request_id=? AND event_ref=?').bind(winner,'fictional-withdrawal').run(),/already recorded/);
 assert.deepEqual(await rows(db,'project_invitation_events'),all);
});

test('distinct project/site tuples remain independent; fresh Studio withdrawal keeps historical receipts',async t=>{
 const db=await fixture(t),s2=scope({projectId:'fictional-project-b'}),a=(await request(db)).record.requestId,
 b=(await request(db,requestInput({scope:s2}))).record.requestId;
 for(const rid of [a,b])assert.equal((await append(db,event(rid),NOW+2)).ok,true);
 assert.equal((await append(db,studio(a))).ok,true);
 assert.equal((await append(db,studio(b,{scope:{...s2,observedAt:NOW+4}}))).ok,true);
 assert.deepEqual((await current(db)).records.map(r=>r.requestId),[a]);
 assert.deepEqual((await current(db,{...s2,observedAt:NOW+10})).records.map(r=>r.requestId),[b]);
 const w=studio(b,{state:'withdrawn',eventRef:'studio-withdrawal',previousEventRef:'fictional-confirmation',scope:{...s2,observedAt:NOW+6}});
 assert.equal((await append(db,w,NOW+7)).ok,true);
 assert.deepEqual((await current(db)).records.map(r=>r.requestId),[a]);
 assert.deepEqual((await current(db,{...s2,observedAt:NOW+10})).records,[]);
 assert.equal((await rows(db,'project_invitation_events')).length,5);
});

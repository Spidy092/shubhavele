import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {recordProjectInvitationAssociation,listRecordedProjectInvitationAssociations,appendProjectInvitationAssociationEvent,listRecordedProjectInvitationAssociationLifecycles} from '../project-invitation-association-fixture.mjs';

async function apply(db, file){
 let statement='',trigger=false;
 for(const line of (await fs.readFile(new URL(file,import.meta.url),'utf8')).split(/\r?\n/)){
  const trimmed=line.trim();if(!trimmed||trimmed.startsWith('--'))continue;
  statement+=line+'\n';if(/^CREATE TRIGGER\b/i.test(trimmed))trigger=true;
  if(trimmed.endsWith(';')&&(!trigger||/\bEND;$/i.test(trimmed))){
   await db.prepare(statement).run();statement='';trigger=false;
  }
 }
 assert.equal(statement,'');
}
async function fixture(t){
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'association-data-fixture',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));
 t.after(()=>mf.dispose());const db=await mf.getD1Database('DB','association-data-fixture');
 await apply(db,'../migrations/0001_photo_studio.sql');
 await apply(db,'../review-schema/project-invitation-association-fixture.sql');
 for(const studio of ['fixture-studio-a','fixture-studio-b'])
  await db.prepare('INSERT INTO photo_studios(id,name,purchase_reference,owner_subject,provisioned_by,created_at) VALUES(?,?,?,?,?,?)')
    .bind(studio,'Fictional studio','fixture-purchase-'+studio,'fixture-owner-'+studio,'fixture-provisioner','2026-12-25').run();
 for(const [id,studio] of [['fixture-client-a','fixture-studio-a'],['fixture-client-b','fixture-studio-a'],['fixture-client-c','fixture-studio-b']])
  await db.prepare('INSERT INTO photo_clients(id,studio_id,name,created_at) VALUES(?,?,?,?)').bind(id,studio,'Matching Fictional Name','2026-12-25').run();
 for(const [id,studio,client] of [['fixture-project-a','fixture-studio-a','fixture-client-a'],['fixture-project-b','fixture-studio-a','fixture-client-a'],['fixture-project-c','fixture-studio-a','fixture-client-b'],['fixture-project-d','fixture-studio-b','fixture-client-c']])
  await db.prepare('INSERT INTO photo_projects(id,studio_id,client_id,name,created_at) VALUES(?,?,?,?,?)').bind(id,studio,client,'Matching Fictional Celebration','2026-12-25').run();
 return db;
}
const input=(extra={})=>({studioId:'fixture-studio-a',clientId:'fixture-client-a',projectId:'fixture-project-a',
 invitationId:'fixture-invitation-one',origin:'project-created',receiptRef:'fixture-creation-one',receiptRecordedAt:3000,...extra});
const scope=({studioId,clientId,projectId})=>({studioId,clientId,projectId});
const list=(db,row)=>listRecordedProjectInvitationAssociations(db,scope(row));
const count=async db=>(await db.prepare('SELECT COUNT(*) AS n FROM fixture_project_invitation_associations').first()).n;
const records=async(db,table)=>(await db.prepare('SELECT * FROM '+table+' ORDER BY id').all()).results;

test('one client has two independent projects and multiple explicit, distinct invitation records',async t=>{
 const db=await fixture(t);
 const a=input(),b=input({invitationId:'fixture-invitation-two',origin:'customer-approved-existing',receiptRef:'fixture-consent-two',receiptRecordedAt:3001});
 const c=input({projectId:'fixture-project-b',invitationId:'fixture-invitation-three',receiptRef:'fixture-creation-three'});
 const d=input({studioId:'fixture-studio-b',clientId:'fixture-client-c',projectId:'fixture-project-d',invitationId:'fixture-invitation-four',origin:'customer-approved-existing',receiptRef:'fixture-consent-four'});
 const before=await Promise.all(['photo_studios','photo_clients','photo_projects','photo_galleries'].map(table=>records(db,table)));
 for(const row of [a,b,c,d])assert.deepEqual(await recordProjectInvitationAssociation(db,row),{ok:true,replayed:false,record:row});
 assert.deepEqual(await list(db,a),{ok:true,records:[a,b]});
 assert.deepEqual(await list(db,c),{ok:true,records:[c]});
 assert.deepEqual(await list(db,d),{ok:true,records:[d]});
 assert.deepEqual(await list(db,input({clientId:'fixture-client-b',projectId:'fixture-project-c'})),{ok:true,records:[]});
 assert.equal(await count(db),4);
 assert.deepEqual(await Promise.all(['photo_studios','photo_clients','photo_projects','photo_galleries'].map(table=>records(db,table))),before);
});
test('exact receipt retry is stable while competing data cannot silently reinterpret it',async t=>{
 const db=await fixture(t),a=input();
 const pair=await Promise.all([recordProjectInvitationAssociation(db,a),recordProjectInvitationAssociation(db,a)]);
 assert.deepEqual(pair.map(x=>x.replayed).sort(),[false,true]);
 assert.ok(pair.every(x=>x.ok&&JSON.stringify(x.record)===JSON.stringify(a)));
 const conflict={ok:false,error:'association_record_conflict'};
 for(const changed of [{receiptRef:'fixture-receipt-other'},{receiptRecordedAt:3001},{origin:'customer-approved-existing'},{invitationId:'fixture-invitation-other'},{projectId:'fixture-project-b'}]){
  assert.deepEqual(await recordProjectInvitationAssociation(db,input(changed)),conflict);
 }
 assert.equal(await count(db),1);
 assert.deepEqual(await list(db,a),{ok:true,records:[a]});
});
test('explicit origin and opaque receipt fields are required; no name or public URL mapping',async t=>{
 const db=await fixture(t);
 const bad={ok:false,error:'invalid_association_record'};
 for(const row of [null,{},input({origin:'inferred-contact'}),input({origin:'customer-approved-existing',receiptRef:''}),input({invitationId:'https://example.invalid/invite'}),input({clientId:'Matching Fictional Name'}),input({receiptRecordedAt:NaN}),input({receiptRecordedAt:-1}),input({receiptRecordedAt:'3000'}),{...input(),contactName:'Fictional Name'},{...input(),publicId:'public-demo'}]){
  assert.deepEqual(await recordProjectInvitationAssociation(db,row),bad);
 }
 assert.equal(await count(db),0);
});
test('project-client tuple mismatch or missing project does not create a relationship',async t=>{
 const db=await fixture(t);
 const conflict={ok:false,error:'association_record_conflict'};
 for(const changed of [{clientId:'fixture-client-b'},{studioId:'fixture-studio-b'},{projectId:'fixture-project-c'},{projectId:'missing-project'},{clientId:'missing-client'}])
  assert.deepEqual(await recordProjectInvitationAssociation(db,input(changed)),conflict);
 assert.equal(await count(db),0);
});
test('simultaneous different receipts for the same tuple retain one exact record',async t=>{
 const db=await fixture(t),a=input(),b=input({receiptRef:'fixture-other-receipt'});
 const pair=await Promise.all([recordProjectInvitationAssociation(db,a),recordProjectInvitationAssociation(db,b)]);
 assert.equal(pair.filter(x=>x.ok).length,1);
 assert.equal(pair.filter(x=>x.error==='association_record_conflict').length,1);
 const winner=pair.find(x=>x.ok).record;
 assert.deepEqual(await list(db,a),{ok:true,records:[winner]});
 assert.equal(await count(db),1);
});

const event=(extra={})=>({ ...scope(input()), invitationId:input().invitationId,
 origin:'customer-approved-existing',associationRef:'fixture-attempt-one',eventRef:'fixture-request-one',
 status:'requested',previousEventRef:null,recordedAt:1000,...extra });
const append=(db,e)=>appendProjectInvitationAssociationEvent(db,e);
const history=(db,e)=>listRecordedProjectInvitationAssociationLifecycles(db,scope(e));
const observed=(e,extra={})=>({ ...e, previousEventRef:e.eventRef, recordedAt:e.recordedAt+1,...extra });
const exactRecord=e=>({ ...scope(e),invitationId:e.invitationId,origin:e.origin,receiptRef:e.eventRef,receiptRecordedAt:e.recordedAt });
const eventCount=async db=>(await db.prepare('SELECT COUNT(*) AS n FROM fixture_project_invitation_association_events').first()).n;
const ec={ok:false,error:'association_event_conflict'};
const ei={ok:false,error:'invalid_association_event'};

test('request, exact recorded receipt and withdrawal preserve original record and ordered immutable history',async t=>{
 const db=await fixture(t), request=event(), recorded=observed(request,{eventRef:'fixture-approved-one',status:'recorded'}),
 withdrawn=observed(recorded,{eventRef:'fixture-withdraw-one',status:'withdrawn'});
 const before=await Promise.all(['photo_studios','photo_clients','photo_projects','photo_galleries'].map(table=>records(db,table)));
 assert.deepEqual(await append(db,request),{ok:true,replayed:false,event:request});
 assert.deepEqual(await append(db,recorded),ec); // a status label is not a recorded receipt
 assert.deepEqual(await recordProjectInvitationAssociation(db,exactRecord(recorded)),{ok:true,replayed:false,record:exactRecord(recorded)});
 for(const e of [recorded,withdrawn])assert.deepEqual(await append(db,e),{ok:true,replayed:false,event:e});
 assert.deepEqual(await append(db,recorded),{ok:true,replayed:true,event:recorded});
 assert.deepEqual(await append(db,withdrawn),{ok:true,replayed:true,event:withdrawn});
 assert.deepEqual(await history(db,request),{ok:true,lifecycles:[{
  associationRef:request.associationRef,invitationId:request.invitationId,origin:request.origin,
  observedStatus:'withdrawn',history:[request,recorded,withdrawn]
 }]});
 assert.deepEqual(await list(db,request),{ok:true,records:[exactRecord(recorded)]}); // historical, not eligible
 assert.equal(await eventCount(db),3);
 await assert.rejects(db.prepare("UPDATE fixture_project_invitation_association_events SET status='recorded' WHERE event_ref=?").bind(withdrawn.eventRef).run(),/immutable/);
 await assert.rejects(db.prepare('DELETE FROM fixture_project_invitation_association_events WHERE event_ref=?').bind(withdrawn.eventRef).run(),/immutable/);
 assert.deepEqual(await Promise.all(['photo_studios','photo_clients','photo_projects','photo_galleries'].map(table=>records(db,table))),before);
});

test('rejection and cancellation preserve separate exact attempts with no recorded relationship',async t=>{
 const db=await fixture(t), a=event(), b=event({associationRef:'fixture-attempt-two',eventRef:'fixture-request-two',invitationId:'fixture-invitation-two'});
 const rejected=observed(a,{eventRef:'fixture-rejected',status:'rejected'}),
 canceled=observed(b,{eventRef:'fixture-canceled',status:'canceled'});
 for(const e of [a,b,rejected,canceled])assert.deepEqual(await append(db,e),{ok:true,replayed:false,event:e});
 assert.deepEqual((await history(db,a)).lifecycles.map(x=>[x.associationRef,x.invitationId,x.observedStatus,x.history.length]),
 [[a.associationRef,a.invitationId,'rejected',2],[b.associationRef,b.invitationId,'canceled',2]]);
 assert.deepEqual(await append(db,observed(rejected,{eventRef:'fixture-late-record',status:'recorded'})),ec);
 assert.deepEqual(await append(db,observed(canceled,{eventRef:'fixture-late-withdraw',status:'withdrawn'})),ec);
 assert.equal(await count(db),0);assert.equal(await eventCount(db),4);
});

test('direct project-created exact receipt and independent project and studio timelines',async t=>{
 const db=await fixture(t), a=event({origin:'project-created',status:'recorded',eventRef:'fixture-created'}),
 b=event({projectId:'fixture-project-b',associationRef:'fixture-attempt-two',eventRef:'fixture-request-two'}),
 c=event({studioId:'fixture-studio-b',clientId:'fixture-client-c',projectId:'fixture-project-d',associationRef:'fixture-attempt-three',eventRef:'fixture-request-three'});
 assert.deepEqual(await append(db,a),ec);
 assert.equal((await recordProjectInvitationAssociation(db,exactRecord(a))).ok,true);
 for(const e of [a,b,c])assert.deepEqual(await append(db,e),{ok:true,replayed:false,event:e});
 for(const e of [a,b,c])assert.deepEqual((await history(db,e)).lifecycles.map(x=>x.history),[[e]]);
 assert.deepEqual((await history(db,event({clientId:'fixture-client-b',projectId:'fixture-project-c'}))).lifecycles,[]);
 assert.deepEqual(await append(db,observed(a,{studioId:c.studioId,clientId:c.clientId,projectId:c.projectId,eventRef:'fixture-wrong-tuple',status:'withdrawn'})),ec);
});

test('duplicate events replay exactly; inconsistent predecessor, timestamps, receipt and shape cannot fork history',async t=>{
 const db=await fixture(t), a=event();
 const pair=await Promise.all([append(db,a),append(db,a)]);
 assert.deepEqual(pair.map(x=>x.replayed).sort(),[false,true]);
 assert.ok(pair.every(x=>x.ok&&JSON.stringify(x.event)===JSON.stringify(a)));
 for(const e of [event({eventRef:'fixture-competing-root'}),event({recordedAt:1001}),event({projectId:'fixture-project-b'}),
  observed(a,{eventRef:'fixture-backdated',status:'canceled',recordedAt:999}),
  observed(a,{eventRef:'fixture-foreign',associationRef:'fixture-other-assoc',status:'canceled'}),
  observed(a,{eventRef:'fixture-other-site',invitationId:'fixture-other-site',status:'canceled'}),
  observed(a,{eventRef:'fixture-missing',previousEventRef:'fixture-missing-prev',status:'canceled'})])assert.deepEqual(await append(db,e),ec);
 for(const e of [event({eventRef:'https://example.invalid/ref'}),event({status:'approved'}),event({recordedAt:-1}),event({previousEventRef:a.eventRef}),{...a,ownerSubject:'fictional'}])assert.deepEqual(await append(db,e),ei);
 const results=await Promise.all([
  append(db,observed(a,{eventRef:'fixture-rejected',status:'rejected'})),
  append(db,observed(a,{eventRef:'fixture-canceled',status:'canceled'}))
 ]);
 assert.equal(results.filter(x=>x.ok).length,1);assert.equal(results.filter(x=>x.error===ec.error).length,1);
 const winner=results.find(x=>x.ok).event;
 assert.deepEqual((await history(db,a)).lifecycles[0].history,[a,winner]);
 assert.deepEqual(await append(db,winner),{ok:true,replayed:true,event:winner});
 assert.equal(await eventCount(db),2);
});

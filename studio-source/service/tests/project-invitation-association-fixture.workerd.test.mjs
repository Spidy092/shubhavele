import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {recordProjectInvitationAssociation,listRecordedProjectInvitationAssociations} from '../project-invitation-association-fixture.mjs';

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

import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import {checkedRevisionDraft,readPinnedPaidDraft} from '../workers/application/pinned-revision.mjs';
import {emptyInvitation,renderInvitationHtml} from '../workers/shared/invitations.mjs';

const pins={schema:1,template:1,renderer:1};
const snapshot=(templateId,title,_versions=pins)=>({...emptyInvitation(templateId),title,_versions});
const wrongPin={status:409,code:'revision_requires_compatible_renderer'};

function fixture(t){
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec('PRAGMA foreign_keys=ON;');
 for(const file of ['0002_invitations','0003_payments']){
  db.exec(fs.readFileSync(new URL('../workers/application/migrations/'+file+'.sql',import.meta.url),'utf8'));
 }
 const invite=db.prepare('INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES (?,?,?,?,?,0,0)');
 const rev=db.prepare('INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES (?,?,?,?,0)');
 invite.run('i','fictional-owner','stable-guest','naadu','{}');
 invite.run('j','other-fictional-owner','other-guest','woodland-birthday','{}');
 rev.run('good','i',1,JSON.stringify(snapshot('naadu','Paid Naadu')));
 rev.run('mismatch','i',2,JSON.stringify(snapshot('woodland-birthday','Different supported design')));
 rev.run('other','j',1,JSON.stringify(snapshot('woodland-birthday','Other draft')));
 db.exec("INSERT INTO payment_orders(id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at) VALUES ('order','i','good',100,'INR','cashfree_sandbox','fixture-key','paid',0,1000);INSERT INTO entitlements VALUES ('i','order',0)");
 const env={DB:{prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null};}};}}};
 return {db,read:(invitationId,revisionId)=>readPinnedPaidDraft(env,{invitationId,revisionId})};
}

test('paid render read rejects a different supported design even when all three version numbers match',async t=>{
 const {db,read}=fixture(t);
 const serialized=db.prepare('SELECT snapshot FROM revisions WHERE id=?').get('good').snapshot;
 assert.deepEqual(await read('i','good'),JSON.parse(serialized));
 assert.equal(renderInvitationHtml(await read('i','good')),renderInvitationHtml(JSON.parse(serialized)));
 await assert.rejects(read('i','mismatch'),wrongPin);
 assert.equal(db.prepare('SELECT count(*) n FROM entitlements').get().n,1);
 assert.equal(db.prepare('SELECT snapshot FROM revisions WHERE id=?').get('good').snapshot,serialized);
});

test('unpaid or foreign revisions do not yield a paid draft and checks never fall forward',async t=>{
 const {read}=fixture(t);
 for(const args of [['j','other'],['i','other'],['i','missing']]){
  await assert.rejects(read(...args),{status:409,code:'paid_revision_required'});
 }
 for(const versions of [{...pins,renderer:2},{...pins,schema:2},{...pins,template:2}]){
  assert.throws(()=>checkedRevisionDraft(JSON.stringify(snapshot('naadu','Fixture title',versions)),'naadu'),wrongPin);
 }
});

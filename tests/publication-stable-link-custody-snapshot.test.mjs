import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {getPublicationStatus,liveKey} from '../workers/application/publication.mjs';

// Existing private owner-status reader only, not a guest route or transfer.
// Two independent fictional custody snapshots are seeded separately; no
// custody change, publication job execution, real account or R2 write occurs.
const schema=['0002_invitations.sql','0004_publication.sql'].map(name=>
 readFileSync(new URL('../workers/application/migrations/'+name,import.meta.url),'utf8'));
const invitationId='fixture-invitation',publicId='fixture-public-stable-01',revisionId='fixture-revision';
const original='fixture-original-owner',current='fixture-current-custodian',unrelated='fixture-unrelated';
const generation=3,createdAt=1000,observedAt=2000,expiresAt=Date.now()+600_000;
const normalMetadata={publicId,generation:String(generation),kind:'live',revisionId,expiresAt:String(expiresAt),sha256:'a'.repeat(64)};
const normalHead={customMetadata:normalMetadata,httpEtag:'"fictional-stored-etag"'};
const expected={state:'live',publicId,publicPath:'/i/'+publicId+'/',hostingExpiresAt:expiresAt,liveGeneration:generation,pending:null};
const plain=x=>JSON.parse(JSON.stringify(x));
function snapshot(db){
 return Object.fromEntries(['invitations','revisions','publication_jobs','publication_live','media','preview_grants','reconciliation_cooldowns']
  .map(table=>[table,plain(db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all())]));
}
function fixture(t,owner,{head=normalHead,kind='live',expiry=expiresAt,lastError=null,state='done'}={}){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('PRAGMA foreign_keys=ON');for(const sql of schema)db.exec(sql);
 db.prepare('INSERT INTO invitations(id,owner_id,public_id,template_id,draft,draft_version,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)')
  .run(invitationId,owner,publicId,'naadu',JSON.stringify({title:'Fictional saved draft'}),1,createdAt,observedAt);
 db.prepare('INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at) VALUES (?,?,?,?,?)')
  .run(revisionId,invitationId,1,JSON.stringify({title:'Fictional frozen content'}),createdAt);
 const storedRevision=kind==='live'?revisionId:null,storedExpiry=kind==='live'?expiry:null;
 db.prepare('INSERT INTO publication_jobs(invitation_id,generation,request_key,revision_id,kind,expires_at,work_state,next_attempt_at,created_at,finished_at,last_error) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
  .run(invitationId,generation,'fixture-request',storedRevision,kind,storedExpiry,state,observedAt,createdAt,observedAt,lastError);
 db.prepare('INSERT INTO publication_live(invitation_id,public_id,generation,revision_id,kind,expires_at,observed_at) VALUES (?,?,?,?,?,?,?)')
  .run(invitationId,publicId,generation,storedRevision,kind,storedExpiry,observedAt);
 const baseline=snapshot(db),queries=[],heads=[];
 db.exec('PRAGMA query_only=ON');
 // Native SQLite executes the exact reader's SELECT statements. The adapter
 // deliberately exposes no write/batch methods and rejects non-SELECT SQL.
 const DB={prepare(sql){
  assert.match(sql.trim(),/^SELECT\b/i);queries.push(sql);
  return {bind(...args){return {async first(){return plain(db.prepare(sql).get(...args)??null)}}}};
 }};
 const PUBLISHED_HTML={async head(key){
  heads.push(key);assert.equal(key,liveKey(publicId));
  return head===null?null:structuredClone(head);
 }};
 const env={DB,PUBLISHED_HTML};
 const status=ownerId=>getPublicationStatus(env,{ownerId,invitationId});
 return {db,baseline,queries,heads,status,unchanged(){
  assert.equal(db.prepare('PRAGMA query_only').get().query_only,1);
  assert.deepEqual(snapshot(db),baseline);
  assert.deepEqual(plain(db.prepare('PRAGMA foreign_key_check').all()),[]);
 }};
}

test('same stored link, generation and term across independently seeded distinct current custody snapshots',async t=>{
 const pre=fixture(t,original),post=fixture(t,current);
 const preComparable=structuredClone(pre.baseline);preComparable.invitations[0].owner_id=current;
 // Ownership snapshot is the ONLY difference, not a transfer action.
 assert.deepEqual(preComparable,post.baseline);
 assert.deepEqual(await pre.status(original),expected);
 assert.deepEqual(await post.status(current),expected);
 assert.deepEqual(pre.heads,[liveKey(publicId)]);assert.deepEqual(post.heads,[liveKey(publicId)]);
 assert.equal(pre.queries.length,2);assert.equal(post.queries.length,2);
 for(const [snapshot,denied] of [[pre,current],[post,original],[pre,unrelated],[post,unrelated]]){
  const headCount=snapshot.heads.length,queryCount=snapshot.queries.length;
  await assert.rejects(snapshot.status(denied),e=>e.code==='invitation-not-found'&&e.status===404);
  assert.equal(snapshot.heads.length,headCount);assert.equal(snapshot.queries.length,queryCount+1);
 }
 assert.deepEqual(await post.status(current),expected);
 pre.unchanged();post.unchanged();
});

test('missing, tombstone, expired or malformed stored metadata never certifies a stable live link',async t=>{
 const missing=fixture(t,current,{head:null});
 assert.deepEqual(await missing.status(current),{state:'not-published',publicId:null,publicPath:null,liveGeneration:0,pending:null});
 const expiredAt=createdAt+10;
 const expired=fixture(t,current,{expiry:expiredAt,head:{...normalHead,customMetadata:{...normalMetadata,expiresAt:String(expiredAt)}}});
 assert.deepEqual(await expired.status(current),{state:'expired',publicId:null,publicPath:null,hostingExpiresAt:expiredAt,liveGeneration:generation,pending:null});
 const tombstone=fixture(t,current,{kind:'tombstone',head:{customMetadata:{publicId,generation:String(generation),kind:'tombstone',sha256:'b'.repeat(64)},httpEtag:'"fictional-tombstone"'}});
 assert.deepEqual(await tombstone.status(current),{state:'unpublished',publicId:null,publicPath:null,liveGeneration:generation,pending:null});
 const malformed=fixture(t,current,{head:{...normalHead,customMetadata:{...normalMetadata,publicId:'fixture-other-public-01'}}});
 await assert.rejects(malformed.status(current),e=>e.code==='unrecognized-live-object');
 const uncertain=fixture(t,current,{lastError:'recovery-history-missing',state:'retry'});
 await assert.rejects(uncertain.status(current),e=>e.code==='publication-recovery-unverified');
 for(const f of [missing,expired,tombstone,malformed,uncertain]){
  assert.deepEqual(f.heads,[liveKey(publicId)]);f.unchanged();
 }
});

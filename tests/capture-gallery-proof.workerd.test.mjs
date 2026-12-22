import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,open,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {crc32,deflateSync} from 'node:zlib';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {openLocalCaptureJournal} from '../studio-source/capture/local-capture-journal.mjs';
import {reconcileCaptureReceipts} from '../studio-source/capture/receipt-reconciliation.mjs';
import {recoverSelectedCaptures} from '../studio-source/capture/recover-selected-captures.mjs';
import {approvedAlbumIntake} from '../studio-source/service/approved-album-intake.mjs';

const origin='https://capture-proof.fixture.invalid';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const fixtureOrigin='https://capture-identity.fixture.invalid';
const sentinel='fixture-original-only-keep-local';
const deps=['worker.mjs','review.mjs','images.mjs','recipient.mjs','desk.mjs','owner-activation.mjs'];
const fileName='IMG_0001.png';
const studio='fixture-studio-a';
const owner='fixture-owner-a';
const other='fixture-owner-b';
function chunk(kind,b){
 const name=Buffer.from(kind),n=Buffer.alloc(4),crc=Buffer.alloc(4);
 n.writeUInt32BE(b.length);crc.writeUInt32BE(crc32(Buffer.concat([name,b])));
 return Buffer.concat([n,name,b,crc]);
}
function png(size,rgb,tag){
 const dimensions=Buffer.from([0,0,0,size,0,0,0,size,8,2,0,0,0]);
 const row=Buffer.from([0,...Array.from({length:size},()=>rgb).flat()]);
 return Buffer.concat([
  Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',dimensions),
  ...(tag?[chunk('tEXt',Buffer.from('Comment\0'+tag))]:[]),
  chunk('IDAT',deflateSync(Buffer.concat(Array.from({length:size},()=>row)))),
  chunk('IEND',Buffer.alloc(0)),
 ]);
}
async function loadSchema(db,name){
 const sql=await readFile(new URL('../studio-source/service/migrations/'+name,import.meta.url),'utf8');
 const statements=sql.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/).map(x=>x.trim()).filter(Boolean);
 await db.batch(statements.map(s=>db.prepare(s)));
}

test('Phase 6→5 local proof handoff: closed transfer is not completion; exact local selection survives restart before deliberate proof approval', {
 skip:process.platform!=='linux' && 'local capture-journal interoperability was qualified on Linux only',
 timeout:30000,
},async t=>{
 const dir=await mkdtemp(join(tmpdir(),'synthetic-capture-gallery-'));
 let journal;
 t.after(async()=>{try {journal?.close();} finally {await rm(dir,{recursive:true,force:true});}});
 const external=[];
 const modules=await Promise.all(deps.map(async path=>({
   type:'ESModule',path,contents:await readFile(new URL('../studio-source/service/'+path,import.meta.url),'utf8'),
 })));
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[
  {name:'capture-proof-test',compatibilityDate:'2026-12-01',modules,d1Databases:['DB'],r2Buckets:['PROOFS'],
   bindings:{AUTH_ORIGIN:fixtureOrigin},outboundService:'capture-no-egress',serviceBindings:{
    IDENTITY(req){
     assert.equal(req.url,fixtureOrigin+'/api/auth/get-session');
     const actor=req.headers.get('Cookie')?.replace('fixture=','');
     if(![owner,other].includes(actor))return new Response(null,{status:401});
     return Response.json({user:{id:actor,emailVerified:true},session:{userId:actor,expiresAt:new Date(Date.now()+60000).toISOString()}});
    }}},
  {name:'capture-no-egress',compatibilityDate:'2026-12-01',modules:true,
   script:'export default {fetch(r,e){return e.BLOCK.fetch(r)}}',
   serviceBindings:{BLOCK(r){external.push(r.url);return new Response(null,{status:502});}}},
 ]}));
 t.after(()=>mf.dispose());
 const db=await mf.getD1Database('DB','capture-proof-test');
 const proofs=await mf.getR2Bucket('PROOFS','capture-proof-test');
 await loadSchema(db,'0001_photo_studio.sql');
 await loadSchema(db,'0002_private_review.sql');
 // Synthetic, pre-existing studio memberships only. Does not create or grant any runtime account.
 for(const [id,actor] of [[studio,owner],['fixture-studio-b',other]]){
  await db.prepare('INSERT INTO photo_studios VALUES (?,?,?,?,?,?)').bind(id,id,'synthetic-'+id,actor,'fixture-team','fixture').run();
  await db.prepare('INSERT INTO photo_studio_memberships VALUES (?,?,1,?,?)').bind(id,actor,'fixture-team','fixture').run();
 }
 await loadSchema(db,'0003_owner_activation.sql');
 const sent=[];
 async function call(path,{method='GET',actor,pass,raw,body,status=200}={}){
  const headers={Origin:origin};
  if(actor)headers.Cookie='fixture='+actor;
  if(pass)headers.Authorization='Bearer '+pass;
  let encoded;
  if(raw){headers['Content-Type']='image/png';encoded=raw;}
  if(body){headers['Content-Type']='application/json';encoded=JSON.stringify(body);}
  if(encoded)sent.push(Buffer.from(encoded));
  const res=await mf.dispatchFetch(origin+path,{method,headers,body:encoded});
  const result=Buffer.from(await res.arrayBuffer());
  assert.equal(res.status,status,`${method} ${path}: ${res.status} != ${status}`);
  return {payload:res.headers.get('Content-Type')?.includes('json')?JSON.parse(result):result,headers:res.headers};
 }
 const root='/api/studios/'+studio;
 const own = async (path,opts={}) => (await call(path,{actor:owner,...opts})).payload;
 const client=await own(root+'/clients',{method:'POST',body:{name:'Synthetic client'},status:201});
 const project=await own(root+'/projects',{method:'POST',body:{name:'Synthetic project',clientId:client.id},status:201});
 const gallery=await own(root+'/galleries',{method:'POST',body:{name:'Synthetic gallery',projectId:project.id},status:201});
 const gal=root+'/galleries/'+gallery.id;
 const scope={workspace:studio,project:project.id,event:'synthetic-capture-event'};
 assert.equal((await own(gal)).projectId,scope.project);
 const journalDir=join(dir,'refs');await mkdir(journalDir,{mode:0o700});
 journal=openLocalCaptureJournal(journalDir);
 const snapshots=[['card-a',[110,27,80]],['card-b',[35,96,124]]].map(([device,rgb])=>{
  const ref={...scope,device,function:'reception',source:'frame-1'};
  const original=png(2,rgb,sentinel);
  return {ref,file:join(dir,device+'.png'),original,expected:{byteSize:original.length,sha:sha(original)},
   proof:png(1,rgb,'synthetic-proof-note')};
 });
 // Fixture caller boundary only: these expected size/hash facts come from the
 // independently known source above, never from the receiver notice or its file.
 // Only an explicitly selected open handle that matches them enters the real
 // recovery helper. Nothing here grants access, scans folders or runs a protocol.
 async function offerSelected(item,notice,handle){
  assert.equal(notice?.kind,'receiver-closed'); // Offline signal only, never authority.
  if(!handle)return {state:'awaiting-explicit-completion'};
  const selected=await handle.readFile();
  if(selected.length!==item.expected.byteSize||sha(selected)!==item.expected.sha)
   return {state:'candidate-not-source-complete'};
  const result=await recoverSelectedCaptures({journal,scope,selection:[{ref:item.ref,handle}],
   budget:{plannedBytes:item.expected.byteSize,reserveBytes:1}});
  assert.equal(result.state,'selection-recorded-locally');
  const [entry]=result.entries;
  return {state:entry.status,sequence:entry.sequence};
 }
 async function noHandoff(item){
  assert.deepEqual(journal.pendingReferences(scope),[]);
  const status=reconcileCaptureReceipts({scope,manifest:[item.ref],receipts:journal.pendingReferences(scope),inventory:[]});
  assert.equal(status.counts.verified,0);
  assert.equal(status.classifications[0].reason,'receipt-missing');
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM photo_proofs').first()).n,0);
  assert.equal((await proofs.list()).objects.length,0);
 }
 const first=snapshots[0],abandoned=join(dir,'abandoned-receiver-copy.bin');
 await writeFile(abandoned,first.original.subarray(0,first.original.length-12),{mode:0o600});
 // A normal interrupted handoff can leave a closed candidate behind. Simulate
 // the receipt of a transport callback, not a network protocol or adapter.
 const receiverNotice=Object.freeze({kind:'receiver-closed',reference:'synthetic-transfer-a'});
 assert.deepEqual(await offerSelected(first,receiverNotice),{state:'awaiting-explicit-completion'});
 await noHandoff(first);
 const short=await open(abandoned,'r');
 try{assert.deepEqual(await offerSelected(first,receiverNotice,short),{state:'candidate-not-source-complete'});}
 finally{await short.close();}
 await noHandoff(first);
 // A local restart before a qualified source was chosen cannot turn a receiver
 // acknowledgment into a journal row, original or review proof.
 journal.close();journal=openLocalCaptureJournal(journalDir);
 await noHandoff(first);
 for(const item of snapshots){
  await writeFile(item.file,item.original,{mode:0o600});
  const fh=await open(item.file,'r');
  const notice=item===first?receiverNotice:{kind:'receiver-closed',reference:'synthetic-transfer-b'};
  try{assert.equal((await offerSelected(item,notice,fh)).state,'recorded-local');}
  finally{await fh.close();}
 }

 // Reselect explicitly known disposable files after reopen; the journal never returns paths
 // and the fixture never searches directories or invents permanent original authorization.
 journal.close();journal=undefined;journal=openLocalCaptureJournal(journalDir);
 const pending=journal.pendingReferences(scope);
 assert.equal(pending.length,2);
 const exactReplay=await open(first.file,'r');
 try{assert.deepEqual(await offerSelected(first,receiverNotice,exactReplay),{state:'already-recorded',sequence:pending[0].sequence});}
 finally{await exactReplay.close();}
 assert.deepEqual(journal.pendingReferences(scope),pending,'reselected exact bytes do not append a second row');
 const wrong=await open(snapshots[1].file,'r');
 try {await assert.rejects(journal.checkForRetry(snapshots[0].ref,wrong),{code:'SOURCE_VERSION_CONFLICT'});}
 finally {await wrong.close();}
 await assert.rejects(journal.checkForRetry({...snapshots[0].ref,event:'synthetic-other-event'},null),{code:'UNKNOWN_CAPTURE_REFERENCE'});

 const previewHandles=[];
 try{
  for(const item of snapshots)previewHandles.push(await open(item.file,'r'));
  const localReady=await journal.retryReport(scope,snapshots.map((item,i)=>({
    ref:item.ref,observation:'present',handle:previewHandles[i],
  })));
  assert.equal(localReady.counts['ready-local'],snapshots.length);
  assert.equal((await proofs.list()).objects.length,0,'matching local bytes do not upload a proof');
 }finally{for(const h of previewHandles)await h.close();}

 const items=[];
 for(const item of snapshots){
  const fh=await open(item.file,'r');
  let checked;
  try {checked=await journal.checkForRetry(item.ref,fh);} finally {await fh.close();}
  assert.equal(checked.sha,sha(item.original));
  items.push({assetId:'sha256:'+checked.sha,fileName,ceremony:'Reception'});
 }
 assert.notEqual(items[0].assetId,items[1].assetId);
 await call(gal+'/revisions',{actor:other,method:'POST',body:{expectedVersion:0,items},status:404});
 const revision=await own(gal+'/revisions',{method:'POST',body:{expectedVersion:0,items},status:201});
 assert.deepEqual(revision.items,items);

 const grant=await own(gal+'/grants',{method:'POST',body:{role:'couple',version:1,expiresInHours:1},status:201});
 const pass=grant.token, selected=[items[1].assetId];
 const selection=(await call('/api/review/picks',{pass,method:'PUT',body:{expectedEdition:0,selectedAssetIds:selected}})).payload;
 const finalize=(status)=>call('/api/review/approve',{pass,method:'POST',body:{expectedEdition:selection.edition},status});
 await finalize(409); // Metadata and a fingerprint are not a review-ready proof.
 for(const [i,item] of snapshots.entries()){
  const url=gal+'/proofs/'+items[i].assetId;
  await call(url,{actor:owner,method:'PUT',raw:item.proof,status:201});
  const r=await call('/api/review/proofs/'+items[i].assetId,{pass});
  assert.equal(r.headers.get('Cache-Control'),'private, no-store');
  assert.ok(!r.payload.includes('synthetic-proof-note')&&!r.payload.includes(sentinel));
  assert.notEqual(sha(r.payload),sha(item.original));
  const row=await db.prepare('SELECT storage_key FROM photo_proofs WHERE studio_id=? AND gallery_id=? AND asset_id=?')
    .bind(studio,gallery.id,items[i].assetId).first();
  const obj=await proofs.get(row.storage_key);
  assert.deepEqual(Buffer.from(await obj.arrayBuffer()),r.payload);
 }
 const approved=(await finalize(201)).payload.approval;
 assert.deepEqual((await finalize(200)).payload.approval,approved);
 const byVersion=await own(gal+'/couple-approval/1');
 const saved=await own(gal+'/revisions/1');
 assert.deepEqual(byVersion.approval.assetIds,selected);
 await call(gal+'/couple-approval/1',{actor:other,status:404});
 assert.equal((await proofs.list()).objects.length,2);
 for(const bytes of sent) for(const item of snapshots) assert.ok(!bytes.equals(item.original)&&!bytes.includes(sentinel));
 assert.deepEqual(journal.pendingReferences(scope),pending);

 // The Desk-style manifest lists an approved choice, not a server original or print authorization.
 const manifest={studio,project:project.id,gallery:gallery.id,revision:1,approvedAt:approved.approvedAt,
  records:[{...saved.items[1],sourceSHA256:items[1].assetId.slice(7)}]};
 const frozen={studioId:studio,projectId:project.id,galleryId:gallery.id,revision:saved,approval:approved,approvalId:grant.id};
 const selectedPreview=(await call('/api/review/proofs/'+selected[0],{pass})).payload;
 const proofOnly={studioId:studio,projectId:project.id,assetId:selected[0],versionId:selected[0],
  sourceRef:'fixture-proof-reference',kind:'review-proof',sha256:sha(selectedPreview)};
 for(const originals of [[],[proofOnly]]){
  assert.throws(()=>approvedAlbumIntake({scope:{studioId:studio,projectId:project.id},albumId:'synthetic-album',manifest,frozen,originals}),
    {code:'ORIGINAL_UNAVAILABLE'});
 }
 const captureReport=reconcileCaptureReceipts({scope,manifest:null,receipts:pending,inventory:[]});
 assert.deepEqual(captureReport.counts,{verified:0,rejected:0,excluded:0,unresolved:2});
 assert.equal(captureReport.expectedSourceCount,null);
 assert.deepEqual(external,[]);
 t.diagnostic('Ordinary receiver close and short reselect produced no journal/original/proof; reopened explicit exact source was idempotent; deliberate review proof stayed distinct from originals.');
});

import {test} from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,mkdir,chmod,stat,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {DatabaseSync} from 'node:sqlite';
import {openPrivateMigrationDesk} from '../tools/rehearsal/template-migration-desk.mjs';
import {currentTemplatePins,compatibleRevisionPins,resolveTemplateVersion} from '../workers/application/template-version.mjs';
import {checkedRevisionDraft} from '../workers/application/pinned-revision.mjs';
import {renderInvitationHtml} from '../workers/shared/invitations.mjs';
const fail=code=>e=>e?.code===code;
const make=()=>({templateId:'naadu',_versions:{...currentTemplatePins('naadu')},title:'Private sample',venue:null,description:'  preserve original whitespace  ',sections:[
 {type:'gallery',id:'hidden-gallery',enabled:false,title:'Unpublished private heading',images:[{assetId:'synthetic_media_a',alt:'Unpublished alt'}]},
 {type:'text',enabled:false,text:'Hidden independent text'}, {type:'gallery',enabled:true,id:'visible-gallery',title:'Sample album',images:[]},
 {type:'note',id:'note',title:'Sample note',text:null}],ceremonies:[{id:'function-a',enabled:false,title:'Private ceremony',venue:null}]});
const req=(p,opId='move',draftId='draft-a')=>({draftId,opId,expectedRevision:p.revision,planRef:p.planRef});
const undo=(n=2,opId='return',appliedOp='move',draftId='draft-a')=>({draftId,opId,expectedRevision:n,appliedOp});
async function paths(t){const dir=await mkdtemp(join(tmpdir(),'shv-private-migration-'));t.after(()=>rm(dir,{recursive:true,force:true}));return {dir,file:join(dir,'offline.sqlite')};}
test('planning discloses every unsupported visual block without any private text, file or provider details; does not change data',()=>{
 const desk=openPrivateMigrationDesk();try{const orig=make();desk.seed('draft-a',orig);const p=desk.plan('draft-a');
 assert.deepEqual(p.before.map(x=>[x.index,x.type,x.visible]),[[0,'gallery',false],[1,'text',false],[2,'gallery',true],[3,'note',true]]);assert.equal(p.losses.length,2);assert.deepEqual(p.after.map(a=>a.index),[1,3]);
 assert.doesNotMatch(JSON.stringify(p),/synthetic_media|Private ceremony|hidden-gallery|Unpublished|private heading|sample album/i);
 assert.equal(desk.read('draft-a').revision,1);assert.deepEqual(desk.read('draft-a').payload,orig);
 assert.throws(()=>desk.apply({...req(p),planRef:'0'.repeat(64)}),fail('reviewed_plan_changed'));
 assert.equal(desk.read('draft-a').revision,1);assert.deepEqual(desk.read('draft-a').payload,orig);
 }finally{desk.close();}
});
test('genuine v1 pins, omission/null/hidden values, references and renderability round trip across process reopen; synthetic v2 cannot render as real',async t=>{
 const {file}=await paths(t);let desk=openPrivateMigrationDesk({file});const orig=make(),beforeHtml=renderInvitationHtml(orig),originalBytes=JSON.stringify(orig);desk.seed('draft-a',orig);
 const p=desk.plan('draft-a');const a=desk.apply(req(p));assert.equal(a.activeRevision,2);const active=desk.read('draft-a');assert.equal(active.format,'synthetic-v2');
 assert.ok(!Object.hasOwn(active.payload.display,'celebrants'));assert.equal(active.payload.event.venue,null);assert.ok(!Object.hasOwn(active.payload.event,'eventDate'));
 assert.deepEqual(active.payload.blocks.map(b=>b.stableId),['section-2','note']);assert.equal(active.payload.blocks[0].data.enabled,false);assert.ok(!Object.hasOwn(active.payload.blocks[0].data,'id'));assert.equal(active.payload.blocks[1].data.text,null);
 assert.ok(!active.payload.blocks.some(b=>b.data.images));assert.equal(active.payload.ceremonies[0].enabled,false);assert.equal(compatibleRevisionPins(active.payload),false);assert.equal(resolveTemplateVersion('naadu',2),null);
 assert.throws(()=>checkedRevisionDraft(JSON.stringify(active.payload),'naadu'),/revision_requires_compatible_renderer/);
 desk.close();desk=openPrivateMigrationDesk({file,reopen:true});try{assert.equal(desk.apply(req(p)).replayed,true);assert.equal(desk.read('draft-a').revision,2);
 assert.equal(desk.rollback(undo()).recordedRevision,3);assert.equal(desk.rollback(undo()).replayed,true);
 assert.equal(JSON.stringify(desk.read('draft-a').payload),originalBytes);assert.equal(renderInvitationHtml(checkedRevisionDraft(JSON.stringify(desk.read('draft-a').payload),'naadu')),beforeHtml);
 assert.deepEqual(desk.apply(req(p)),{replayed:true,recordedRevision:2,activeRevision:3});assert.equal(desk.read('draft-a').format,'registered-v1');
 assert.equal((await stat(file)).mode&0o077,0);
 }finally{desk.close();}
});
test('double writers, stale review, changed draft, cross-project/reused receipts, and target tampering cannot overwrite later changes',async t=>{
 const {file}=await paths(t);const a=openPrivateMigrationDesk({file}),b=openPrivateMigrationDesk({file,reopen:true});try{
 const source=make();a.seed('draft-a',source);a.seed('draft-b',source);const plan=a.plan('draft-a'),bp=a.plan('draft-b');assert.notEqual(plan.planRef,bp.planRef);
 b.replaceSource('draft-a',1,{...source,title:'A newer draft'});assert.throws(()=>a.apply(req(plan)),fail('stale_private_draft'));assert.equal(a.read('draft-a').payload.title,'A newer draft');
 const fresh=a.plan('draft-a');a.apply(req(fresh));assert.throws(()=>b.apply(req(fresh,'second')),fail('stale_private_draft'));
 assert.throws(()=>b.apply(req(bp,'move','draft-b')),fail('operation_reference_reused'));assert.throws(()=>b.rollback(undo(3,'return','move','draft-b')),fail('unknown_private_migration'));
 const db=new DatabaseSync(file);const target=b.read('draft-a').payload;target.display.title='Edited synthetic target';db.prepare('UPDATE private_drafts SET payload=? WHERE id=?').run(JSON.stringify(target),'draft-a');db.close();
 assert.throws(()=>b.rollback(undo(3)),fail('rollback_would_replace_newer_work'));assert.equal(b.read('draft-a').payload.display.title,'Edited synthetic target');
 }finally{a.close();b.close();}
});
test('forced abort between row update and journal insertion is atomic; ordinary SQLite files are never initialized on reopen',async t=>{
 const {file,dir}=await paths(t),d=openPrivateMigrationDesk({file});try{
 const source=make();d.seed('draft-a',source);const p=d.plan('draft-a'),control=new DatabaseSync(file);
 control.exec("CREATE TRIGGER simulate_journal_failure BEFORE INSERT ON private_migrations BEGIN SELECT RAISE(ABORT,'synthetic journal unavailable'); END;");
 assert.throws(()=>d.apply(req(p)),/synthetic journal unavailable/);assert.deepEqual(d.read('draft-a'),{id:'draft-a',revision:1,format:'registered-v1',payload:source});assert.equal(control.prepare('SELECT count(*) n FROM private_migrations').get().n,0);control.exec('DROP TRIGGER simulate_journal_failure');d.apply(req(p));
 control.exec("CREATE TRIGGER simulate_undo_failure BEFORE INSERT ON private_migrations BEGIN SELECT RAISE(ABORT,'synthetic undo unavailable'); END;");
 assert.throws(()=>d.rollback(undo()),/synthetic undo unavailable/);assert.equal(d.read('draft-a').revision,2);assert.equal(d.read('draft-a').format,'synthetic-v2');control.close();
 const foreign=join(dir,'unrelated.sqlite'),f=new DatabaseSync(foreign);f.exec('CREATE TABLE existing_data(x)');f.close();await chmod(foreign,0o600);
 assert.throws(()=>openPrivateMigrationDesk({file:foreign,reopen:true}),fail('not_a_private_proof_file'));
 assert.throws(()=>openPrivateMigrationDesk({file:foreign}),e=>e.code==='EEXIST');const check=new DatabaseSync(foreign,{readOnly:true});assert.deepEqual(check.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all().map(row=>row.name),['existing_data']);check.close();
 }finally{d.close();}
});
test('strict content boundaries, invalid pins, reversible empty/missing optional fields; no dependency on separately enabled photo index',async t=>{
 const {dir}=await paths(t),source=make();for(const enabled of [false,true]){
  const side=enabled?new DatabaseSync(join(dir,'synthetic-photo.sqlite')):null;
  if(side)side.exec("CREATE TABLE synthetic_photo_index(ref TEXT);INSERT INTO synthetic_photo_index VALUES('DO_NOT_TRANSFER_SELFIE');");
  const d=openPrivateMigrationDesk();try{
   for(const candidate of [{...source,selfie:'DO_NOT_TRANSFER_SELFIE'},{...source,sections:[{...source.sections[0],externalCredential:'fixture'}]},
     {...source,sections:[{...source.sections[0],images:[{assetId:'synthetic_media_a',guestToken:'fictional'}]}]},
     {...source,_versions:{schema:1,template:1,renderer:2}},{...source,_versions:undefined},{...source,templateId:'woodland-birthday'}])assert.throws(()=>d.seed('denied',candidate));
   const partial={templateId:'naadu',_versions:{...currentTemplatePins('naadu')},sections:null};d.seed('draft-a',partial);const p=d.plan('draft-a');d.apply(req(p));assert.equal(d.read('draft-a').payload.blocks,null);
   assert.doesNotMatch(JSON.stringify(d.read('draft-a')),/DO_NOT_TRANSFER_SELFIE|fictional/);d.rollback(undo());assert.deepEqual(d.read('draft-a').payload,partial);
   if(side)assert.equal(side.prepare('SELECT ref FROM synthetic_photo_index').get().ref,'DO_NOT_TRANSFER_SELFIE');
  }finally{d.close();side?.close();}
 }
});test('corrupted source backup is rejected even when it would render a structurally valid v1; active target survives',async t=>{
 const {file}=await paths(t),desk=openPrivateMigrationDesk({file});try{
  const source=make();desk.seed('draft-a',source);desk.apply(req(desk.plan('draft-a')));const db=new DatabaseSync(file);
  const altered={...source,sections:source.sections.map((s,i)=>i===0?{...s,title:'Changed only inside the omitted gallery'}:s)};
  db.prepare('UPDATE private_migrations SET saved_source=? WHERE op=?').run(JSON.stringify(altered),'move');db.close();
  assert.throws(()=>desk.rollback(undo()),fail('invalid_recovery_backup'));assert.equal(desk.read('draft-a').format,'synthetic-v2');assert.equal(desk.read('draft-a').revision,2);
 }finally{desk.close();}
});
test('two simultaneous workers on independent SQLite connections record only one migration',async t=>{
 const {Worker}=await import('node:worker_threads');const {once}=await import('node:events');const {file}=await paths(t),desk=openPrivateMigrationDesk({file});
 try{
  desk.seed('draft-a',make());const p=desk.plan('draft-a');const gate=new SharedArrayBuffer(4);
  const src=`import {workerData,parentPort} from 'node:worker_threads';
   import {openPrivateMigrationDesk} from ${JSON.stringify(new URL('../tools/rehearsal/template-migration-desk.mjs',import.meta.url).href)};
   const d=openPrivateMigrationDesk({file:workerData.file,reopen:true});parentPort.postMessage('ready');const gate=new Int32Array(workerData.gate);Atomics.wait(gate,0,0,5000);
   try{parentPort.postMessage({ok:true,result:d.apply(workerData.request)});}catch(e){parentPort.postMessage({ok:false,code:e.code});}finally{d.close();}`;
  const workers=['parallel-a','parallel-b'].map(op=>new Worker(new URL('data:text/javascript,'+encodeURIComponent(src)),{workerData:{file,gate,request:req(p,op)}}));
  t.after(()=>Promise.all(workers.map(w=>w.terminate())));const ready=await Promise.all(workers.map(w=>once(w,'message')));assert.ok(ready.every(([r])=>r==='ready'));
  const outcomes=Promise.all(workers.map(w=>once(w,'message')));const signal=new Int32Array(gate);Atomics.store(signal,0,1);Atomics.notify(signal,0);
  const received=(await outcomes).map(([r])=>r);assert.equal(received.filter(r=>r.ok).length,1);assert.equal(received.find(r=>!r.ok).code,'stale_private_draft');assert.equal(desk.read('draft-a').revision,2);
 }finally{desk.close();}
});

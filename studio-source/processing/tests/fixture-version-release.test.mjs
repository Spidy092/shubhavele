import {test} from 'node:test';import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';import {createHash} from 'node:crypto';import {mkdtempSync,readFileSync,rmSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';
import {persistApprovedAlbumSelection,readAlbumSelectionPin} from '../../service/album-selection-pin.mjs';
import {openFixtureVersionRelease} from '../fixture-version-release.mjs';
const s={workspace:'fixture-studio',project:'fixture-project',event:'fixture-event'},asset='fixture-image',one='fixture-v1',two='fixture-v2',three='fixture-v3';
const lead={},guest={},foreign={},held={status:'held'};const fp=b=>createHash('sha256').update(b).digest('hex');
function rig(t){
 const dir=mkdtempSync(join(tmpdir(),'shv-release-')),file=join(dir,'release.sqlite'),decisions=new Map(),sources=new Map(),handles=[];
 let active=true,release=true,num=0,inspected=0;
 const source=(version,pixels,state='ready')=>sources.set(version,{scope:s,asset,version,pixels:Uint8Array.from(pixels),state});
 const decision=(op,version,generation,o={})=>{const ref='fixture-decision-'+(++num),fingerprint=version?fp(sources.get(version).pixels):null;decisions.set(ref,{scope:s,asset,ref,op,version,generation,fingerprint,current:true,...o});return {asset,version,expectedGeneration:generation,decision:ref}};
 const base={file,authorizeStaff:(who,context,op)=>who===lead&&context.event===s.event&&['approve','suppress','read'].includes(op),readDecision:(_,__,key)=>decisions.get(key),
   readPrivateVersion:(_,c)=>{inspected++;return sources.get(c.version)},guestMayView:(who,context,c)=>active&&release&&who===guest&&context.event===s.event&&c.asset===asset&&c.variant==='thumbnail'};
 const open=(o={})=>{const h=openFixtureVersionRelease({...base,...o});handles.push(h);return h};const store=open();
 t.after(()=>{for(const h of handles)h.close();rmSync(dir,{recursive:true,force:true})});
 return {file,source,store,open,sources,decisions,decision,base,view:(v,who=guest,scope=s)=>store.preview(who,scope,{asset,version:v,variant:'thumbnail'}),setActive:x=>active=x,setRelease:x=>release=x,reads:()=>inspected};
}
test('withhold private ingest until independent staff approval pinned to that exact version and bytes; no originals',t=>{
 const r=rig(t);r.source(one,[0,12,50,230]);const cmd=r.decision('approve',one,0);
 assert.deepEqual(r.view(one),held);assert.equal(r.reads(),0);
 assert.deepEqual(r.store.approve(foreign,s,cmd),held);assert.deepEqual(r.store.approve(lead,s,{...cmd,decision:'fixture-other'}),held);
 assert.deepEqual(r.store.approve(lead,s,cmd),{status:'fixture-approved',generation:1});
 const before=r.reads();assert.deepEqual(r.view(one,foreign),held);assert.deepEqual(r.view(one,guest,{...s,workspace:'fixture-other'}),held);assert.equal(r.reads(),before);
 assert.deepEqual(r.store.preview(guest,s,{asset,version:one,variant:'original'}),held);
 const a=r.view(one);assert.equal(a.status,'fixture-thumbnail');a.pixels[0]=99;assert.equal(r.view(one).pixels[0],0);
 r.setActive(false);assert.deepEqual(r.view(one),held);
});
test('failed edit never displaces approved image; replacing it needs fresh independent version-specific decision',t=>{
 const r=rig(t);r.source(one,[1,2,3,4]);r.store.approve(lead,s,r.decision('approve',one,0));
 r.source(two,[5,6,7,8],'unfinished');const next=r.decision('approve',two,1);
 assert.deepEqual(r.store.approve(lead,s,next),held);assert.deepEqual(r.view(two),held);assert.deepEqual([...r.view(one).pixels],[1,2,3,4]);
 r.source(two,[9,10,11,12]);assert.deepEqual(r.store.approve(lead,s,next),held);
 assert.deepEqual(r.store.approve(lead,s,r.decision('approve',two,1)),{status:'fixture-approved',generation:2});
 assert.deepEqual(r.view(one),held);assert.deepEqual([...r.view(two).pixels],[9,10,11,12]);
});
test('revoke between calls by the same fixture guest; second database handle suppresses, stale decisions fail, and another event is opaque',t=>{
 const r=rig(t);r.source(one,[1,2,3,4]);r.source(two,[5,6,7,8]);r.store.approve(lead,s,r.decision('approve',one,0));assert.equal(r.view(one).status,'fixture-thumbnail');
 const pending=r.decision('approve',two,1),peer=r.open(),remove=r.decision('suppress',null,1);
 assert.deepEqual(peer.suppress(lead,s,remove),{status:'suppressed',generation:2});
 assert.deepEqual(r.view(one),held);assert.deepEqual(r.store.approve(lead,s,pending),held);
 assert.deepEqual(r.store.approve(lead,s,{...pending,expectedGeneration:2}),held);
 assert.deepEqual(r.open().preview(guest,s,{asset,version:two,variant:'thumbnail'}),held);
 // Fresh consent or automatic processing alone does not undo a separate suppression.
 assert.deepEqual(peer.staffState(lead,s,asset),{status:'suppressed',version:null,generation:2});
});
test('new private bytes under old immutable version are denied; mismatched origin, review hash or uncertain authority never issue pixels',t=>{
 const r=rig(t);r.source(one,[1,2,3,4]);r.store.approve(lead,s,r.decision('approve',one,0));r.source(one,[4,3,2,1]);assert.deepEqual(r.view(one),held);
 assert.deepEqual(r.store.approve(lead,s,r.decision('approve',one,1)),held);
 r.source(one,[1,2,3,4]);let checks=0;assert.deepEqual(r.open({guestMayView:()=>++checks===1}).preview(guest,s,{asset,version:one,variant:'thumbnail'}),held);
 for(const o of [{guestMayView:()=>Promise.resolve(true)},{guestMayView:()=>{throw Error('provider down')}},{readPrivateVersion:()=>({...r.sources.get(one),scope:{...s,project:'fixture-elsewhere'}})}]){
  assert.deepEqual(r.open(o).preview(guest,s,{asset,version:one,variant:'thumbnail'}),held);
 }
});
test('an actual persisted couple selection and its fingerprint do not change after guest release, replacement, and suppression',async t=>{
 const r=rig(t);const sqlite=new DatabaseSync(r.file);try{
 const ts='2026-12-23T00:00:00Z',staff='fixture-staff',gallery='fixture-gallery',album={id:'fixture-album',studioId:s.workspace,projectId:s.project};
 const args=(q,...values)=>sqlite.prepare(q).run(...values);
 sqlite.exec('PRAGMA foreign_keys=ON');
 for(const name of ['migrations/0001_photo_studio.sql','migrations/0002_private_review.sql','review-schema/album-selection-pins.sql'])
    sqlite.exec(readFileSync(new URL('../../service/'+name,import.meta.url),'utf8'));
 args('INSERT INTO photo_studios VALUES(?,?,?,?,?,?)',s.workspace,'Studio','fixture-purchase',staff,staff,ts);
 args('INSERT INTO photo_studio_memberships VALUES(?,?,1,?,?)',s.workspace,staff,staff,ts);
 args('INSERT INTO photo_clients VALUES(?,?,?,?)','fixture-client',s.workspace,'Client',ts);
 args('INSERT INTO photo_projects VALUES(?,?,?,?,?)',s.project,s.workspace,'fixture-client','Project',ts);
 args('INSERT INTO photo_galleries VALUES(?,?,?,?,?)',gallery,s.workspace,s.project,'Gallery',ts);
 const sha=fp(Uint8Array.from([12,34,56,78])),id='sha256:'+sha,photo={assetId:id,fileName:'synthetic.pgm',ceremony:'Ceremony'},picks=JSON.stringify([id]);
 args('INSERT INTO photo_gallery_revisions VALUES(?,?,?,?,?,?)',s.workspace,gallery,1,JSON.stringify([photo]),staff,ts);
 args('INSERT INTO photo_review_grants(id,token_digest,studio_id,gallery_id,version,role,created_by,expires_at,picks_json) VALUES(?,?,?,?,?,?,?,?,?)',
  'fixture-couple-pin','fixture-test-hash',s.workspace,gallery,1,'couple',staff,1,picks);
 args('INSERT INTO photo_couple_final VALUES(?,?,?,?,?,?)',s.workspace,gallery,1,'fixture-couple-pin',picks,ts);
 const db={prepare:sql=>({bind:(...values)=>({first:async()=>sqlite.prepare(sql).get(...values)??null,run:async()=>sqlite.prepare(sql).run(...values)})})};
 const input={db,actor:staff,album,galleryId:gallery,version:1,manifest:{studio:s.workspace,project:s.project,gallery,revision:1,approvedAt:ts,records:[{...photo,sourceSHA256:sha}]},
 originals:[{studioId:s.workspace,projectId:s.project,assetId:id,versionId:id,kind:'verified-original',sha256:sha,sourceRef:'fixture-original'}]};
 const pin=await persistApprovedAlbumSelection(input);assert.match(pin.selectionSha256,/^[a-f0-9]{64}$/);
 const read=()=>JSON.stringify(sqlite.prepare('SELECT * FROM photo_album_selection_pins').all()),before=read();
 r.source(one,[12,34,56,78]);r.store.approve(lead,s,r.decision('approve',one,0));r.source(three,[2,3,4,5]);assert.deepEqual(r.view(three),held);
 r.store.approve(lead,s,r.decision('approve',three,1));r.store.suppress(lead,s,r.decision('suppress',null,2));
 assert.equal(read(),before);assert.deepEqual(await readAlbumSelectionPin(input),pin);assert.equal(sqlite.prepare('PRAGMA foreign_key_check').all().length,0);
 }finally{sqlite.close()}
});

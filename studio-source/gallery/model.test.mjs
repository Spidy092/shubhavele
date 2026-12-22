import {test} from 'node:test';import assert from 'node:assert/strict';import {EMPTY,toggle,makeApproval,exportCSV,exportManifest,filterPhotos,validGroup,validName} from './model.mjs';
const p=[{id:'b',name:'IMG_0001.jpg',ceremony:'Reception'},{id:'a',name:'IMG_0001.jpg',ceremony:'Mehendi'},{id:'c',name:'=BAD,"x".jpg',ceremony:'+run'}];
test('Family suggests without changing couple picks or approvals',()=>{const s=toggle(EMPTY(),'family','b',p);assert.deepEqual(s.couple,[]);assert.deepEqual(s.family,['b']);assert.throws(()=>makeApproval(s,p),/at least one/);assert.throws(()=>toggle(s,'studio','a',p));assert.throws(()=>toggle(s,'couple','missing',p))});
test('Historic approved rows immutable; latest approval idempotent by selected set; duplicate filenames stable',()=>{let s=toggle(toggle(EMPTY(),'couple','b',p),'couple','a',p);s.sources.a={sha256:'aaa',path:'Mehendi/IMG_0001.jpg'};let first=makeApproval(s,p,'2030-01-01');assert.deepEqual(first.snapshot.rows.map(r=>r.id),['a','b']);assert.equal(first.snapshot.rows[0].path,'Mehendi/IMG_0001.jpg');assert.equal(makeApproval(first.state,[...p].reverse(),'different').created,false);const second=makeApproval(toggle(first.state,'couple','a',p),p,'2030-01-02');assert.equal(second.state.approvals.length,2);assert.equal(first.state.approvals.length,1);assert.deepEqual(second.snapshot.rows.map(r=>r.id),['b']);assert.equal(second.state.approvals[0].rows.length,2);const csv=exportCSV(first.snapshot);assert.equal(csv,exportCSV(second.state.approvals[0]));assert.ok(csv.includes('Mehendi/IMG_0001.jpg'));assert.equal(csv.split('\r\n').length,4)});
test('Missing proofs cannot silently approve partial selections',()=>{const s=toggle(EMPTY(),'couple','a',p);assert.throws(()=>makeApproval(s,p.filter(x=>x.id!=='a')),/has changed/)});
test('Escapes CSV syntax and spreadsheet-active cells',()=>{let snap=makeApproval(toggle(EMPTY(),'couple','c',p),p).snapshot;assert.match(exportCSV(snap),/\x27=BAD,""x""/);assert.match(exportCSV(snap),/\x27\+run/);snap.rows[0].name='  @ref.jpg';assert.ok(exportCSV(snap).includes("'  @ref.jpg"))});
test('Filter composes group and independent picks',()=>{const s=toggle(toggle(EMPTY(),'family','b',p),'couple','a',p);assert.deepEqual(filterPhotos(p,'Reception','couple',s),[]);assert.deepEqual(filterPhotos(p,'Reception','family',s).map(x=>x.id),['b']);assert.deepEqual(filterPhotos(p,'','unpicked',s).map(x=>x.id),['b','c'])});
test('Original filename spacing accepted, paths excluded; ceremony bounds',()=>{assert.ok(validName(' IMG 01.jpg '));assert.ok(!validName('../a.jpg'));assert.ok(!validName('.'));assert.ok(!validGroup('  '));assert.ok(!validGroup('a'.repeat(91)));assert.ok(validGroup('ಅರಿಶಿನ'))});
test('Optional exact target gates approval without limiting family suggestions and a changed note freezes a new version',()=>{let s=toggle(EMPTY(),'couple','a',p);s.target=2;assert.throws(()=>makeApproval(s,p),/exactly 2/);s=toggle(s,'couple','b',p);s.notes.a='Keep original crop';const v1=makeApproval(s,p);assert.equal(v1.snapshot.rows[0].note,'Keep original crop');const q={...v1.state,notes:{a:'Tighter crop please'}},v2=makeApproval(q,p);assert.equal(v2.snapshot.revision,2);assert.ok(exportCSV(v1.snapshot).includes('Keep original crop'));assert.ok(!exportCSV(v1.snapshot).includes('Tighter crop please'))});

test('Exact approved JSON preserves raw metadata, no unapproved rows or preview bytes',()=>{
 const proofs=[
  {id:'a',name:'-portrait.jpg',ceremony:'ಹರಿಶಿನ',src:'preview-bytes-a'},
  {id:'b',name:"'-portrait.jpg",ceremony:'Reception',src:'preview-bytes-b'},
  {id:'c',name:'family.jpg',ceremony:'Reception',src:'preview-bytes-c'}
 ];
 let s=toggle(toggle(toggle(EMPTY(),'couple','a',proofs),'couple','b',proofs),'family','c',proofs);
 s.sources={a:{sha256:'a'.repeat(64),path:'Wedding, day 1/-portrait.jpg'},b:{sha256:'b'.repeat(64),path:"Wedding, day 1/'-portrait.jpg"}};
 s.notes.a='Keep this crop.';
 const first=makeApproval(s,proofs,'2030-01-01T10:00:00Z');
 const json=exportManifest(first.snapshot),csv=exportCSV(first.snapshot);
 assert.deepEqual(JSON.parse(json),{
  schema:'shubhavele.approved-gallery-selection.v1',revision:1,approved_at:'2030-01-01T10:00:00Z',
  rows:[
   {proof_id:'a',ceremony:'ಹರಿಶಿನ',original_filename:'-portrait.jpg',source_relative_path:'Wedding, day 1/-portrait.jpg',source_sha256:'a'.repeat(64),couple_note:'Keep this crop.'},
   {proof_id:'b',ceremony:'Reception',original_filename:"'-portrait.jpg",source_relative_path:"Wedding, day 1/'-portrait.jpg",source_sha256:'b'.repeat(64),couple_note:''}
  ]
 });
 assert.equal(csv.split("\"'-portrait.jpg\"").length,3,'both safe spreadsheet cell values remain unchanged');
 const latest=makeApproval(toggle(first.state,'couple','a',proofs),proofs,'2030-01-01T11:00:00Z');
 assert.equal(exportManifest(latest.state.approvals[0]),json);
 assert.equal(exportCSV(latest.state.approvals[0]),csv);
 assert.deepEqual(JSON.parse(exportManifest(latest.snapshot)).rows.map(r=>r.proof_id),['b']);
 assert.throws(()=>exportManifest({rows:[]}),/No approved revision/);
});

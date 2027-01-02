import test from 'node:test';import assert from 'node:assert/strict';import {album,spread,setLayout,setFrame,freezeProof,activeBoxes,review,status,summary,move,clone,applyOfflineReview} from './model.mjs';
const photos=[{id:'a',name:'same.jpg'},{id:'b',name:'same.jpg'},{id:'c',name:'c.jpg'}];
function fixture(){const a=album('Two ceremonies'),s=a.spreads[0];setFrame(s.left,0,'a');setFrame(s.right,0,'b');return [a,s];}
test('independent layouts, clamps focus and excludes hidden boxes from a proof',()=>{const [a,s]=fixture();setLayout(s,'left','trio');setFrame(s.left,1,'b',-7,150);assert.deepEqual(s.left.boxes[1],{id:'b',x:0,y:100});setFrame(s.left,2,'c');setLayout(s,'left','mat');const p=freezeProof(a,photos);assert.equal(p.snapshot.spreads[0].left.boxes.length,1);assert.equal(p.snapshot.spreads[0].right.layout,'hero');assert.deepEqual(Object.keys(p.assets),['a','b']);assert(!JSON.stringify(p).includes('c.jpg'));assert.equal(s.left.boxes[2].id,'c');});
test('proof requires each visible frame available; matches IDs, not duplicate filenames',()=>{const [a,s]=fixture();setFrame(s.right,0,'gone');assert.throws(()=>freezeProof(a,photos),/right frame 1/);setFrame(s.right,0,'b');assert.equal(freezeProof(a,photos).assets.b.id,'b');});
test('reorder and captions remain private after freeze, no duplicate proof',()=>{const [a,s]=fixture(),p=freezeProof(a,photos);assert.throws(()=>freezeProof(a,photos),/already/);s.title='Edited';a.spreads.push(spread());move(a.spreads,1,0);assert.equal(p.snapshot.spreads[0].title,'');assert.equal(p.snapshot.spreads.length,1);});
test('approval and changes tied to exact spread + specific revision',()=>{const [a,s]=fixture();const p=freezeProof(a,photos);assert.throws(()=>review(p,'x','approved',''),/not in/);assert.throws(()=>review(p,s.id,'changes','  '),/note/);review(p,s.id,'approved','Good');review(p,s.id,'note','Can keep');assert.equal(summary(p).complete,true);review(p,s.id,'changes','Adjust crop');assert.equal(status(p,s.id),'changes');s.title='Adjusted';const p2=freezeProof(a,photos);assert.equal(status(p2,s.id),'pending');assert.equal(p2.number,2);});
test('portable review import checks bound revision, is atomic, rejects replay',()=>{const [a,s]=fixture(),p=freezeProof(a,photos);const res={kind:'shubhavele.album.review.1',id:'review1',revision:p.id,reviewer:'Family',spreads:[{id:s.id,decision:'approved',note:'Yes'}]};assert.throws(()=>applyOfflineReview(p,{...res,revision:'other'}));assert.throws(()=>applyOfflineReview(p,{...res,spreads:[{...res.spreads[0],id:'other'}]}));assert.deepEqual(p.reviews,{});applyOfflineReview(p,res);assert.equal(summary(p).complete,true);assert.match(p.reviews[s.id][0].reviewer,/offline file/);assert.throws(()=>applyOfflineReview(p,res),/already/);});
test('photo transformations belong to the working frame and freeze independently',async()=>{
 const {adjustFrame}=await import('./model.mjs');
 const [a,s]=fixture(),frame=s.left.boxes[0];
 const first=freezeProof(a,photos);
 adjustFrame(frame,'rotation',90);adjustFrame(frame,'zoom',150);
 const second=freezeProof(a,photos);
 assert.equal(first.snapshot.spreads[0].left.boxes[0].rotation,undefined);
 assert.equal(second.snapshot.spreads[0].left.boxes[0].rotation,90);
 assert.throws(()=>adjustFrame(frame,'rotation',45));
 assert.throws(()=>adjustFrame(frame,'zoom',301));
 setFrame(s.left,0,'c');
 assert.equal(s.left.boxes[0].zoom,undefined);
 assert.equal(second.snapshot.spreads[0].left.boxes[0].zoom,150);
});
test('equivalent frame adjustment order does not create a duplicate local proof',async()=>{
 const {adjustFrame,draftSnapshot}=await import('./model.mjs');
 const [a,s]=fixture(),extra=spread();setFrame(extra.left,0,'b');setFrame(extra.right,0,'c');a.spreads.push(extra);
 const frame=s.left.boxes[0];adjustFrame(frame,'zoom',150);adjustFrame(frame,'rotation',90);
 const first=freezeProof(a,photos),original=JSON.stringify(first);
 adjustFrame(frame,'zoom',100);adjustFrame(frame,'rotation',0);adjustFrame(frame,'rotation',90);adjustFrame(frame,'zoom',150);
 assert.deepEqual(draftSnapshot(a),first.snapshot);
 assert.throws(()=>freezeProof(a,photos),{code:'ALBUM_DUPLICATE_PROOF'});assert.equal(a.proofs.length,1);
 adjustFrame(frame,'zoom',175);const changed=freezeProof(a,photos),changedOriginal=JSON.stringify(changed);
 assert.equal(changed.number,2);assert.equal(changed.snapshot.spreads[0].left.boxes[0].zoom,175);
 move(a.spreads,0,1);const reordered=freezeProof(a,photos);
 assert.equal(reordered.number,3);assert.deepEqual(reordered.snapshot.spreads.map(row=>row.id),[extra.id,s.id]);
 assert.equal(JSON.stringify(first),original);assert.equal(JSON.stringify(changed),changedOriginal);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spread,LAYOUTS,activePages} from './model.mjs';
import {encodeLayoutCard,newSpreadFromLayout} from './model.mjs';
test('a layout file contains only current built-in arrangements, never hidden or visible project data',()=>{
 for(const mode of ['pages','panorama'])for(const layout of Object.keys(LAYOUTS)){
  const s=spread();s.mode=mode;s.title='private caption';s.approvals=['private'];s.paymentId='private';
  for(const side of ['left','right','panorama']){
   s[side].layout=layout;s[side].boxes.forEach(b=>Object.assign(b,{id:'private photo',x:2,y:98}));
  }
  const text=encodeLayoutCard(s),card=JSON.parse(text);
  assert.deepEqual(Object.keys(card),['kind','mode',...activePages(s)]);assert.ok(!text.includes('private'));
  const fresh=newSpreadFromLayout(text);assert.notEqual(fresh.id,s.id);assert.notEqual(fresh.id,newSpreadFromLayout(text).id);
  assert.equal(fresh.title,'');assert.equal(fresh.mode,mode);
  for(const side of activePages(s))assert.equal(fresh[side].layout,layout);
  for(const side of ['left','right','panorama'])assert.deepEqual(fresh[side].boxes,Array(4).fill({id:'',x:50,y:50}));
 }
});
test('wrong version, private fields, unknown geometry, malformed or oversized are not interpreted as a layout',()=>{
 const base={kind:'shubhavele.album.layout.1',mode:'pages',left:'mat',right:'hero'};
 for(const o of [[],null,{...base,extra:'x'},{...base,left:'unknown'},{...base,left:'toString'},{...base,left:{}},{...base,kind:'2'},{...base,mode:'panorama'},{...base,panorama:'mat'}])assert.throws(()=>newSpreadFromLayout(JSON.stringify(o)),/layout-only/);
 for(const s of ['x','x'.repeat(1025),JSON.stringify({...base}).replace('"mat"','"constructor"')])assert.throws(()=>newSpreadFromLayout(s),/layout-only/);
});

test('ambiguous duplicate members do not become a valid layout-only card',()=>{
 const cards=[
  '{"kind":"shubhavele.album.layout.1","mode":"pages","left":"contact","left":"mat","right":"hero"}',
  '{"kind":"shubhavele.album.layout.1","mode":"pages","left":{"fictional":"hidden"},"left":"mat","right":"hero"}',
  '{"kind":"shubhavele.album.layout.1","mode":"pages","left":42,"left":"mat","right":"hero"}',
  String.raw`{"kind":"shubhavele.album.layout.1","mode":"pages","l\u0065ft":"contact","left":"mat","right":"hero"}`,
 ];
 for(const card of cards)assert.throws(()=>newSpreadFromLayout(card),/layout-only/);
});
test('ordinary JSON escaped keys and values keep the existing geometry',()=>{
 const card=String.raw`{"kind":"shubhavele.album.layout.1","mode":"pages","l\u0065ft":"m\u0061t","right":"hero"}`;
 const fresh=newSpreadFromLayout(card);assert.equal(fresh.left.layout,'mat');assert.equal(fresh.right.layout,'hero');
});

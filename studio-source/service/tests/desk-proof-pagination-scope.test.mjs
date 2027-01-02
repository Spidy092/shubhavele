import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Only the ordinary proof pagination prefix and existing local controls run.
// No real media, object URLs, fetch, private records, permissions or requests.
const source=readFileSync(new URL('../desk.mjs',import.meta.url),'utf8');
const take=(start,end)=>{const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b)};
const declarations=take(' let proofEpoch=0,',' async function previewProofs()');
const prefix=take(' async function previewProofs(){','  const tasks=');
const handlers=take(" $('proof-prev').onclick="," window.addEventListener('pagehide',clearProofs);");
const scope=take(" const path=()=>'/api/studios/'"," const context=");
const slice=source.match(/const tasks=(items\.slice\([^\n]+?\))\.map\(item=>/)?.[1];
assert.ok(slice,'existing ordinary proof-page range');
function fixture(){
 const nodes=new Map(['studio','gallery','proof-grid','proof-pages','proof-prev','proof-next','proof-page-status'].map(id=>[id,{
  value:'',textContent:'',hidden:false,disabled:false,children:[],
  replaceChildren(){this.children=[]},append(child){this.children.push(child)}
 }]));
 return new Function('nodes',`
 const $=id=>nodes.get(id),URL={revokeObjectURL(){throw Error('No real URL allowed')}};
 const document={createElement(tag){if(tag!=='p')throw Error('Only empty text allowed');return {textContent:''}}};
 let detail=null,visible=[];
 `+declarations+scope+prefix+`visible=`+slice+`.map(item=>item.assetId);}
 `+handlers+`
 return {
  async show(studio,gallery,total){
   $('studio').value=studio;$('gallery').value=gallery;
   detail={latestRevision:{items:Array.from({length:total},(_,i)=>({assetId:'fictional-'+(i+1)}))}};
   visible=[];await previewProofs();
  },
  next(){if(!$('proof-next').disabled)$('proof-next').onclick()},
  previous(){if(!$('proof-prev').disabled)$('proof-prev').onclick()},
  view:()=>({page:proofPage,status:$('proof-page-status').textContent,
   previousDisabled:$('proof-prev').disabled,nextDisabled:$('proof-next').disabled,
   hidden:$('proof-pages').hidden,visible:[...visible]})
 };
 `)(nodes);
}
const ids=(first,count)=>Array.from({length:count},(_,i)=>'fictional-'+(first+i));

test('a different studio with the same gallery identifier starts on its first proof page',async()=>{
 const f=fixture();await f.show('fictional-studio-a','fictional-gallery',40);f.next();f.next();
 assert.equal(f.view().status,'Page 3 of 4');assert.deepEqual(f.view().visible,ids(25,12));
 await f.show('fictional-studio-b','fictional-gallery',40);
 assert.equal(f.view().status,'Page 1 of 4');assert.equal(f.view().previousDisabled,true);
 assert.deepEqual(f.view().visible,ids(1,12));
});

test('a different gallery selected through the existing load path starts on its first proof page',async()=>{
 const f=fixture();await f.show('fictional-studio','fictional-gallery-a',25);f.next();
 assert.equal(f.view().status,'Page 2 of 3');
 await f.show('fictional-studio','fictional-gallery-b',25);
 assert.equal(f.view().status,'Page 1 of 3');assert.deepEqual(f.view().visible,ids(1,12));
});

test('same-gallery refresh preserves page, clamps shorter revisions and keeps empty state hidden',async()=>{
 const f=fixture();await f.show('fictional-studio','fictional-gallery',30);f.next();f.next();
 await f.show('fictional-studio','fictional-gallery',30);
 assert.equal(f.view().status,'Page 3 of 3');assert.equal(f.view().nextDisabled,true);assert.deepEqual(f.view().visible,ids(25,6));
 await f.show('fictional-studio','fictional-gallery',14);
 assert.equal(f.view().status,'Page 2 of 2');assert.deepEqual(f.view().visible,ids(13,2));
 f.previous();assert.equal(f.view().status,'Page 1 of 2');assert.deepEqual(f.view().visible,ids(1,12));
 await f.show('fictional-studio','fictional-gallery',0);
 assert.equal(f.view().hidden,true);assert.deepEqual(f.view().visible,[]);
 await f.show('fictional-studio','fictional-gallery',1);
 assert.equal(f.view().status,'Page 1 of 1');assert.equal(f.view().hidden,true);assert.equal(f.view().nextDisabled,true);
 assert.deepEqual(f.view().visible,ids(1,1));
});

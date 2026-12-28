import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Exact current catalogue tile presentation; no account or actual image fetch.
// The native browser follow-up separately verifies computed accessibility.
const source=readFileSync(new URL('../src/studio/customer-collection.ts',import.meta.url),'utf8');
const start=source.indexOf('      tile.dataset.group = group;');
const end=source.indexOf("      tile.addEventListener('click'",start);
assert.ok(start>=0&&end>start);
const project=new Function('tile','options','group','document','option','thumbnail',source.slice(start,end));

function fixture(index,mode){
 const children=[],tile={dataset:{},attrs:{},append(...items){children.push(...items);},setAttribute(k,v){this.attrs[k]=v;}};
 const make=tag=>({tag,id:'',attrs:{},hidden:false,textContent:'',setAttribute(k,v){this.attrs[k]=v;}});
 let fail;
 const image={tag:'img',alt:''},option={value:'fictional-catalogue-fixture',text:'Fictional design title'};
 project(tile,{childElementCount:index},'Wedding',{createElement:make},option,(_id,unavailable)=>{
  if(mode==='missing'){unavailable();return;}
  fail=()=>{const i=children.indexOf(image);if(i>=0)children.splice(i,1);unavailable();};
  return image;
 });
 const fallback=children.find(n=>n.className==='design-art-fallback'),label=children.find(n=>n.className==='design-tile-label');
 return {tile,children,option,fallback,label,fail};
}
function unavailable(f){
 assert.equal(f.fallback.hidden,false);assert.equal(f.fallback.textContent,'Artwork unavailable');
 assert.ok(f.fallback.id);assert.equal(f.tile.attrs['aria-describedby'],f.fallback.id);
 assert.notEqual(f.fallback.attrs['aria-hidden'],'true');
 assert.equal(f.tile.attrs['aria-labelledby'],f.label.id);assert.equal(f.label.textContent,f.option.text);
 assert.deepEqual(f.children.map(n=>n.tag),['span','span']);
}
test('missing artwork is exposed as a separate description without changing visible design label',()=>{
 unavailable(fixture(0,'missing'));
});
test('failed image adds the existing fallback as a description only after the failure',()=>{
 const f=fixture(1,'loading');
 assert.equal(f.fallback.hidden,true);assert.equal(f.tile.attrs['aria-describedby'],undefined);
 assert.equal(f.children[0].alt,'');f.fail();unavailable(f);
});
test('normal artwork keeps no unavailable description and label/fallback IDs are unique across current tiles',()=>{
 const f=fixture(2,'success'),g=fixture(3,'missing');
 assert.equal(f.fallback.hidden,true);assert.equal(f.tile.attrs['aria-describedby'],undefined);
 assert.equal(f.tile.attrs['aria-labelledby'],f.label.id);assert.equal(f.label.textContent,f.option.text);
 assert.equal(f.children[0].alt,'');
 assert.equal(new Set([f.fallback.id,f.label.id,g.fallback.id,g.label.id]).size,4);
});

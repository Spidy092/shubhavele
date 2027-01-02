import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {album,activePages,setLayout} from './model.mjs';

// Existing ordinary inspector controls only, blank spread and inert redraw.
// No actual storage, media, proof, export, print, route or approval.
const source=readFileSync(new URL('./index.js',import.meta.url),'utf8');
const start=source.indexOf(' function changed(){persist();draw();}'),end=source.indexOf(' function paintCrop(input)',start);
assert.ok(start>=0&&end>start,'existing inspector change handler');
const handler=source.slice(start,end);
const cases=[
 {name:'side',value:'right',side:'right',which:0,format:'square',mode:'pages',layout:'contact',writes:0},
 {name:'frame',value:'2',side:'left',which:2,format:'square',mode:'pages',layout:'contact',writes:0},
 {name:'format',value:'portrait',side:'left',which:1,format:'portrait',mode:'pages',layout:'contact',writes:1},
 {name:'mode',value:'panorama',side:'panorama',which:0,format:'square',mode:'panorama',layout:'contact',writes:1},
 {name:'layout',value:'trio',side:'left',which:0,format:'square',mode:'pages',layout:'trio',writes:1}
];
function fixture(c,focused){
 const state=album('Fictional blank album');setLayout(state.spreads[0],'left','contact');
 const el={dataset:{input:c.name},value:c.value},body={id:'body'},outside={id:'outside'};
 const document={activeElement:focused?el:outside},calls=[],writes=[];
 let draws=0;const replacement={id:c.name,focus(options){calls.push(options);document.activeElement=this}};
 const host={querySelector(selector){assert.equal(selector,'[data-input="'+c.name+'"]');return replacement;}};
 const draw=()=>{draws++;if(document.activeElement===el)document.activeElement=body};
 const persist=()=>writes.push(JSON.stringify(state));
 const run=Function('state','document','host','el','activePages','setLayout','draw','persist',
  "let cur=0,side='left',which=1;"+handler+"setValue(el);return {side,which};");
 const selection=run(state,document,host,el,activePages,setLayout,draw,persist);
 return {...selection,format:state.format,mode:state.spreads[0].mode,layout:state.spreads[0].left.layout,draws,writes,calls,
  focus:document.activeElement.id,finalState:JSON.stringify(state)};
}
function sameOrdinaryResult(f,c){
 for(const key of ['side','which','format','mode','layout'])assert.equal(f[key],c[key],key);
 assert.equal(f.draws,1);assert.equal(f.writes.length,c.writes);
 if(c.writes)assert.equal(f.writes[0],f.finalState,'existing single draft write contains resulting state');
}
for(const c of cases){
 test('focused '+c.name+' inspector control remains focused after its existing redraw',()=>{
  const f=fixture(c,true);sameOrdinaryResult(f,c);
  assert.equal(f.focus,c.name);assert.deepEqual(f.calls,[{preventScroll:true}]);
 });
 test('unfocused '+c.name+' inspector redraw does not steal unrelated focus',()=>{
  const f=fixture(c,false);sameOrdinaryResult(f,c);
  assert.equal(f.focus,'outside');assert.deepEqual(f.calls,[]);
 });
}

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Existing ordinary Lab report and actual two Album view class anchors.
// Blank fictional DOM only: no real proof, storage, media, print or export.
const source=readFileSync(new URL('./lab.mjs',import.meta.url),'utf8');
const albumSource=readFileSync(new URL('./index.js',import.meta.url),'utf8');
const specStart=source.indexOf('const measurements'),specEnd=source.indexOf('export function estimate',specStart);
const reportStart=source.indexOf('  form.onsubmit = (e) => {'),reportEnd=source.indexOf('\n  return () => {',reportStart);
assert.ok(specStart>=0&&specEnd>specStart&&reportStart>=0&&reportEnd>reportStart);
const specSource=source.slice(specStart,specEnd).replace('export function readSpec','function readSpec');
const reportSource=source.slice(reportStart,reportEnd);
const work=albumSource.match(/<div class="(al-work)"><div class="al-table">/)?.[1];
const review=albumSource.match(/<div class="(al-work al-review-grid)"><div class="al-table">/)?.[1];
assert.ok(work&&review&&albumSource.includes('<div class="al-stage">')&&albumSource.includes('<div class="al-book"'));
const guidance='Dashed boxes show safe areas. Bleed lies outside the trim. Estimates allow for 0 mm of outer bleed.';
const missing='Open the layout desk to check original files.';
function fixture(view){
 const messages=[],guides=[],writes=[];
 const form={},output={append(line){messages.push(line.textContent)}};
 const clear=()=>{messages.length=0;guides.length=0};
 const storage='fictional-profile';
 const localStorage={setItem(key,value){writes.push([key,value])}};
 const document={createElement(){return {dataset:{},style:{},setAttribute(){},textContent:''}}};
 const book={getBoundingClientRect:()=>({width:200,height:100}),append:g=>guides.push(g),querySelectorAll:()=>[]};
 const classes=(view==='working'?work:view==='review'?review:'').split(' ');
 // Model only the exact existing descendant selectors and optional CSS
 // class exclusion, using the actual mounted view class anchors above.
 const editor={querySelector(selector){
  const match=selector.match(/^\.al-work(?::not\(\.([a-z-]+)\))? \.al-stage \.al-book$/);
  assert.ok(match,'expected ordinary Lab view selector');
  return classes.includes('al-work')&&(!match[1]||!classes.includes(match[1]))?book:null;
 }};
 const data={width:'10',height:'10',bleed:'0',margin:'1',gutter:'1',ppi:'300',colour:'Synthetic',output:'Fictional'};
 const FormData=function(){return Object.entries(data)};
 Function('form','output','clear','storage','localStorage','document','editor','FormData','estimate',
  specSource+'\n'+reportSource+'\nform.onsubmit({preventDefault(){}});')(
   form,output,clear,storage,localStorage,document,editor,FormData,()=>assert.fail('No frames or media in this fixture'));
 return {messages,guides,writes};
}
test('existing working layout still gets its ordinary geometry report and one optional preference attempt',()=>{
 const f=fixture('working');assert.deepEqual(f.messages,[guidance]);assert.equal(f.guides.length,2);assert.equal(f.writes.length,1);
});
test('review-pattern view cannot be mistaken for the working layout by the ordinary Lab report',()=>{
 const f=fixture('review');assert.deepEqual(f.messages,[missing]);assert.equal(f.guides.length,0);assert.equal(f.writes.length,0);
});
test('no rendered working layout retains the existing unavailable guidance',()=>{
 const f=fixture('absent');assert.deepEqual(f.messages,[missing]);assert.equal(f.guides.length,0);assert.equal(f.writes.length,0);
});

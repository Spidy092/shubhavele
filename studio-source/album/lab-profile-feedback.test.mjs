import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Existing read-only planning report, with a fictional blank book and fake
// optional profile store. No actual storage, photos, print, export or lab order.
const source=readFileSync(new URL('./lab.mjs',import.meta.url),'utf8');
const specStart=source.indexOf('const measurements'),specEnd=source.indexOf('export function estimate',specStart);
const reportStart=source.indexOf('  form.onsubmit = (e) => {'),reportEnd=source.indexOf('\n  return () => {',reportStart);
assert.ok(specStart>=0&&specEnd>specStart&&reportStart>=0&&reportEnd>reportStart);
const specSource=source.slice(specStart,specEnd).replace('export function readSpec','function readSpec');
const reportSource=source.slice(reportStart,reportEnd);
const guidance='Dashed boxes show safe areas. Bleed lies outside the trim. Estimates allow for 0 mm of outer bleed.';
const notice='Lab profile could not be remembered on this device. The current check can continue.';
function fixture({fail=false,invalid=false}={}){
 const messages=[],guides=[],writes=[];
 const form={},output={append(line){messages.push(line.textContent)}};
 const clear=()=>{messages.length=0;guides.length=0};
 const storage='fictional-profile';
 const localStorage={setItem(key,value){writes.push([key,value]);if(fail)throw Error('Fictional profile storage unavailable.')}};
 const document={createElement(){return {dataset:{},style:{},setAttribute(){},textContent:''}}};
 const book={getBoundingClientRect:()=>({width:200,height:100}),append:g=>guides.push(g),querySelectorAll:()=>[]};
 const editor={querySelector:()=>book};
 const data={width:invalid?'':'10',height:'10',bleed:'0',margin:'1',gutter:'1',ppi:'300',colour:'Synthetic',output:'Fictional'};
 const FormData=function(){return Object.entries(data)};
 Function('form','output','clear','storage','localStorage','document','editor','FormData','estimate',
  specSource+'\n'+reportSource+'\nform.onsubmit({preventDefault(){}});')(
   form,output,clear,storage,localStorage,document,editor,FormData,()=>assert.fail('No frames or media in this fixture'));
 return {messages,guides,writes};
}
test('unavailable optional profile storage does not prevent the current ordinary geometry report',()=>{
 const f=fixture({fail:true});
 assert.deepEqual(f.messages,[notice,guidance]);
 assert.equal(f.guides.length,2);assert.equal(f.writes.length,1);assert.equal(f.writes[0][0],'fictional-profile');
});
test('successful optional profile keeps the existing ordinary report and single preference attempt',()=>{
 const f=fixture();
 assert.deepEqual(f.messages,[guidance]);assert.equal(f.guides.length,2);assert.equal(f.writes.length,1);
});
test('invalid entered geometry remains rejected before any preference attempt or guide',()=>{
 const f=fixture({invalid:true});
 assert.deepEqual(f.messages,['Check Trimmed page width (mm)']);assert.equal(f.guides.length,0);assert.equal(f.writes.length,0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {portableHTML} from './portable.mjs';

// Inert generated ordinary form and event handlers. Prior completion text is a
// fixture fact only: never submit a review, create a file, or download anything.
const completion='Review saved. Return the downloaded JSON file to your photographer. Nothing is sent automatically.';
const edited='Review edited after the previous download. Download another copy before returning it. Nothing is sent automatically.';
function fixture(){
 const proof={id:'fictional-proof',number:1,source:'sample',snapshot:{title:'Fictional album',spreads:[{id:'first',title:'Fictional spread'}]}};
 const html=portableHTML(proof,()=>'<p>Fictional blank spread</p>','');
 const handlers=new Map(),selectHandlers=new Map(),attrs=new Map([['aria-required','false']]);
 let text='',writes=0;
 const output={get textContent(){return text},set textContent(value){text=value;writes++}};
 const control=(kind,value)=>({value,matches(selector){assert.equal(selector,'select,textarea,#reviewer');return kind!=='unrelated'}});
 const select=Object.assign(control('select','changes'),{addEventListener(type,handler){selectHandlers.set(type,handler)}});
 const textarea=Object.assign(control('textarea','Fictional retained note'),{getAttribute(name){return attrs.get(name)},setAttribute(name,value){attrs.set(name,value)}});
 const reviewer=control('#reviewer','Fictional reviewer'),unrelated=control('unrelated','');
 const row={querySelector(sel){if(sel==='select')return select;if(sel==='textarea')return textarea;throw Error('Unexpected selector '+sel)}};
 const form={addEventListener(type,handler){handlers.set(type,handler)}};
 const fallback={hidden:false},controls=[{hidden:true},{hidden:true},{hidden:true}];
 const document={
  querySelector(sel){if(sel==='[data-review]')return {};if(sel==='output')return output;if(sel==='form')return form;if(sel==='[data-review-fallback]')return fallback;throw Error('Unexpected selector '+sel)},
  querySelectorAll(sel){if(sel==='[data-page]')return [row];if(sel==='[data-review-controls]')return controls;throw Error('Unexpected selector '+sel)}
 };
 new Function('document',html.match(/<script>([\s\S]*?)<\/script>/)[1])(document); // attach listeners only.
 return {
  output,select,textarea,reviewer,unrelated,prime(value){text=value;writes=0},
  fire(type,target){handlers.get(type)?.({target})},
  writes:()=>writes,values:()=>[select.value,textarea.value,reviewer.value],
  required:()=>attrs.get('aria-required'),fallback,controls
 };
}
test('ordinary edits invalidate only the simulated previous completion receipt once',()=>{
 const f=fixture();f.prime(completion);const values=f.values();
 f.fire('input',f.reviewer);assert.equal(f.output.textContent,edited);
 f.fire('change',f.select);f.fire('input',f.textarea);assert.equal(f.writes(),1);
 assert.deepEqual(f.values(),values);
 assert.equal(f.required(),'true');assert.equal(f.fallback.hidden,true);assert.ok(f.controls.every(x=>!x.hidden));
});
test('each native review field can invalidate completion through ordinary input or change',()=>{
 for(const [field,type] of [['reviewer','input'],['select','change'],['textarea','input'],['textarea','change']]){
  const f=fixture();f.prime(completion);const values=f.values();f.fire(type,f[field]);
  assert.equal(f.output.textContent,edited,field+' '+type);
  assert.deepEqual(f.values(),values);assert.equal(f.writes(),1);
 }
});
test('initial or error feedback and unrelated input retain their existing presentation',()=>{
 for(const status of ['', 'Please give a decision on each spread and a note for requested changes.', 'This review file is too large. Your notes are still here.']){
  const f=fixture();f.prime(status);f.fire('input',f.reviewer);f.fire('change',f.select);
  assert.equal(f.output.textContent,status);assert.equal(f.writes(),0);
 }
 const f=fixture();f.prime(completion);f.fire('input',f.unrelated);assert.equal(f.output.textContent,completion);assert.equal(f.writes(),0);
});

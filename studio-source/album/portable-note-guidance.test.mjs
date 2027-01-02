import test from 'node:test';
import assert from 'node:assert/strict';
import {portableHTML} from './portable.mjs';

test('offline review describes the current per-spread note requirement without changing decisions or notes',()=>{
 const proof={id:'fictional-proof',number:1,source:'sample',snapshot:{title:'Fictional album',spreads:[{id:'first',title:'First spread'},{id:'second',title:'Second spread'}]}};
 const html=portableHTML(proof,()=>'<p>Fictional blank spread</p>','');
 const articles=[...html.matchAll(/<article data-page="[^"]*">([\s\S]*?)<\/article>/g)].map(m=>m[1]);
 assert.equal(articles.length,2);
 const rows=articles.map((markup,i)=>{
  assert.match(markup,/Spread notes \(required for requested changes\)<textarea aria-required="false"/);
  const tag=markup.match(/<textarea([^>]*)>/)[1];
  assert.doesNotMatch(tag,/\srequired(?:\s|=|$)/,'native required semantics unchanged');
  const listeners=new Map(),attrs=new Map([['aria-required',tag.match(/aria-required="([^"]+)"/)[1]]]);
  const select={value:'',addEventListener:(name,handler)=>listeners.set(name,handler)};
  const textarea={value:'Retained fictional note '+i,getAttribute:name=>attrs.get(name),setAttribute:(name,value)=>attrs.set(name,value)};
  return {select,textarea,querySelector(sel){assert.ok(sel==='select'||sel==='textarea');return sel==='select'?select:textarea},
   change(value){select.value=value;listeners.get('change')?.()}};
 });
 const controls=[{hidden:true},{hidden:true},{hidden:true},{hidden:true}],fallback={hidden:false},form={addEventListener(type){assert.ok(['submit','input','change'].includes(type))}};
 const document={
  querySelector(sel){if(sel==='[data-review]')return {};if(sel==='output')return {textContent:''};if(sel==='form')return form;if(sel==='[data-review-fallback]')return fallback;throw Error('Unexpected selector '+sel)},
  querySelectorAll(sel){if(sel==='[data-page]')return rows;if(sel==='[data-review-controls]')return controls;throw Error('Unexpected selector '+sel)}
 };
 const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
 new Function('document',script)(document); // attach only; never submit, create a file or download.
 const required=()=>rows.map(r=>r.textarea.getAttribute('aria-required'));
 assert.deepEqual(required(),['false','false']);
 rows[0].change('changes');assert.deepEqual(required(),['true','false']);
 rows[1].change('changes');assert.deepEqual(required(),['true','true']);
 rows[0].change('approved');assert.deepEqual(required(),['false','true']);
 rows[1].change('');assert.deepEqual(required(),['false','false']);
 assert.deepEqual(rows.map(r=>r.select.value),['approved','']);
 assert.deepEqual(rows.map(r=>r.textarea.value),['Retained fictional note 0','Retained fictional note 1']);
 assert.equal(fallback.hidden,true);
 assert.ok(controls.every(control=>!control.hidden));
 assert.match(html,/data-review-fallback><strong>Viewing only\./);
 assert.match(html,/not an approval record/);
});

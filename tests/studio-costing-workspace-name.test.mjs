import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../studio-source/service/costing-pilot.mjs',import.meta.url),'utf8');
function pageMarkup(){
 const page=source.slice(source.indexOf('function page(path) {'),source.indexOf('export const costingPilot='));
 assert.ok(page.startsWith('function page(path)'));
 class InertResponse{constructor(body){this.body=body;}}
 return Function('engineeringPilotReferenceText','ownerPilotDraft','css','Response',
  page+'\nreturn page("/desk/costing/");')(()=> 'Fictional planning reference',{},'',InertResponse).body;
}
function fixture(){
 const helper=source.match(/  function renderWorkspaceName\(\)\{[\s\S]*?\n  \}/)?.[0];
 assert.ok(helper,'ordinary selected name presentation helper');
 const form={hidden:false},workspace={value:'',selectedOptions:[]},label={hidden:false,textContent:'Prior fictional workspace'};
 const run=Function('form','workspace','$',helper+'\nrenderWorkspaceName();');
 return {form,workspace,label,render:()=>run(form,workspace,id=>{assert.equal(id,'workspace-name');return label;})};
}
test('actual page includes a hidden wrap-safe passive selected workspace label',()=>{
 const markup=pageMarkup();
 assert.match(markup,/<select id="workspace" required><\/select><\/label><p id="workspace-name" class="hint" hidden><\/p>/);
 assert.match(source,/#workspace-name\{overflow-wrap:anywhere\}/);
});
test('selected name is rendered in full as literal text, including long bilingual and HTML-shaped names',()=>{
 const f=fixture(),name='ಕನ್ನಡ '.repeat(20)+'Fictional <Studio> & "name"';
 f.workspace.value='fictional-a';f.workspace.selectedOptions=[{textContent:name}];
 f.render();assert.equal(f.label.hidden,false);assert.equal(f.label.textContent,'Selected workspace: '+name);
 assert.equal(f.workspace.value,'fictional-a');
});
test('refreshing selected option replaces text and placeholder clears it',()=>{
 const f=fixture();f.workspace.value='fictional-a';f.workspace.selectedOptions=[{textContent:'Fictional A'}];
 f.render();f.workspace.value='fictional-b';f.workspace.selectedOptions=[{textContent:'Fictional B'}];
 f.render();assert.equal(f.label.textContent,'Selected workspace: Fictional B');
 f.workspace.value='';f.workspace.selectedOptions=[{textContent:'Choose a workspace'}];
 f.render();assert.equal(f.label.hidden,true);assert.equal(f.label.textContent,'');
});
test('hidden form or empty selected option clears prior text',()=>{
 const f=fixture();f.workspace.value='fictional-a';f.workspace.selectedOptions=[{textContent:'Fictional A'}];f.render();
 f.form.hidden=true;f.render();assert.equal(f.label.hidden,true);assert.equal(f.label.textContent,'');
 f.form.hidden=false;f.workspace.selectedOptions=[];f.render();assert.equal(f.label.hidden,true);assert.equal(f.label.textContent,'');
});
test('existing selection restore, read recovery and pagehide call only passive presentation after matching state changes',()=>{
 assert.match(source,/workspace\.value=selected\|\|"";renderWorkspaceName\(\);return;\}/);
 assert.match(source,/selected=workspace\.value\|\|null;resetDraft\(\);workspace\.value=selected\|\|"";renderWorkspaceName\(\);/);
 assert.match(source,/form\.hidden=false;renderWorkspaceName\(\);refresh\.disabled=false/);
 assert.match(source,/form\.hidden=true;renderWorkspaceName\(\);empty\("Checking access before calculating/);
 assert.match(source,/form\.hidden=true;workspace\.replaceChildren\(\);renderWorkspaceName\(\);/);
 assert.match(source,/form\.hidden=true;workspace\.replaceChildren\(\);renderWorkspaceName\(\);actor=null;selected=null;resetDraft\(\);/);
});

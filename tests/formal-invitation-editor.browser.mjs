import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,expect} from '@playwright/test';

const root=fileURLToPath(new URL('..',import.meta.url));
const projectId='fictional-formal-project';
const base=await readFile(new URL('../src/styles/base.css',import.meta.url),'utf8');
const css=await readFile(new URL('../public/app/studio.css',import.meta.url),'utf8');
// Actual new component plus actual frozen G contract bundled into a local
// inert editor host. NOT the existing /app/ route, native storage, authority
// or actual save. No network requests, image/audio/guest preview or media.
const contents=`
import * as C from './workers/shared/naadu-formal-v8.mjs';
import * as UI from './public/app/formal-invitation-editor.js';
const projectId='fictional-formal-project';
const pins=structuredClone(C.NAADU_FORMAL_V8_PINS),manifest=structuredClone(C.NAADU_FORMAL_V8_MANIFEST);
let draft=C.emptyNaaduFormalV8Draft(),enabled=true,currentProject=projectId,live=true,commits=0,receipt=null,component=null;
draft.title='Fictional celebration';
draft.sections.push({id:'ordinary-text',type:'text',enabled:true,title:'Ordinary section',text:'Fictional unrelated copy',imageAssetId:'',imageAlt:'',images:[]});
draft.ceremonies=[
 {id:'function-one',enabled:true,title:'Fictional first function',date:'2027-02-14',time:'10:00',timeZone:'Asia/Kolkata',venue:'Fictional hall'},
 {id:'function-two',enabled:false,title:'Fictional hidden function',date:'2027-02-14',time:'',timeZone:'',venue:''}
];
draft=C.normalizeNaaduFormalV8Draft(draft,{projectId});
const read=()=>({projectId:currentProject,pins,manifest,localEnabled:enabled,draft});
const isCurrent=()=>live&&currentProject===projectId;
function action(name,options={}){
 const previous=draft;
 const result=UI.planFormalSectionChange(read(),C,name,options);
 draft=C.validateNaaduFormalV8Transition(previous,{...previous,sections:result.sections,formalBindings:result.formalBindings},{projectId});
 if(result.receipt)receipt=result.receipt;
 return structuredClone(draft);
}
function mount(sectionId){
 component?.dispose();
 const host=document.querySelector('#formal-host');host.replaceChildren();
 component=UI.createFormalInvitationEditor({doc:document,sectionId,contract:C,readCurrent:read,isCurrent,onApply:update=>{
   if(update.projectId!==projectId||!isCurrent())return false;
   const i=draft.formalBindings.findIndex(b=>b.sectionId===update.sectionId);
   if(i<0||JSON.stringify(draft.formalBindings[i])!==JSON.stringify(update.expectedBinding))return false;
   const next=structuredClone(draft);next.formalBindings[i]=update.nextBinding;
   draft=C.validateNaaduFormalV8Transition(draft,next,{projectId});commits++;return true;
 }});
 if(component)host.append(component.element);
 return Boolean(component);
}
function updateDraft(fn){
 const next=structuredClone(draft);fn(next);
 draft=C.validateNaaduFormalV8Transition(draft,next,{projectId});
}
window.formalFixture={
 state:()=>structuredClone(draft),commits:()=>commits,pending:()=>component?.hasPendingEdits()??false,
 action,mount,receipt:()=>structuredClone(receipt),undo:()=>action('undo',{receipt}),
 removeFunction:()=>updateDraft(d=>{d.ceremonies=d.ceremonies.filter(c=>c.id!=='function-one')}),
 editUnrelated:()=>updateDraft(d=>{d.sections.find(s=>s.id==='ordinary-text').text='New unrelated fictional copy'}),
 setWording:(id,title,text)=>updateDraft(d=>{const section=d.sections.find(s=>s.id===id);section.title=title;section.text=text}),
 cloneCurrent:()=>{draft=structuredClone(draft)},
 reorderPeople:()=>updateDraft(d=>{d.formalBindings.find(b=>b.sectionId==='formal-one').parties.reverse()}),
 deleteFirstPerson:()=>updateDraft(d=>{d.formalBindings.find(b=>b.sectionId==='formal-one').parties.shift()}),
 stale:()=>{live=false;currentProject='fictional-other-project'},
 gateCases:()=>{
  const valid=read();const changed=structuredClone(manifest);changed.formal.media=true;
  const wrongPin=structuredClone(pins);wrongPin.renderer=4;
  return [valid,{...valid,localEnabled:false},{...valid,pins:wrongPin},{...valid,draft:{...draft,templateId:'classic-ivory'}},{...valid,manifest:changed},{...valid,manifest:null}]
    .map(ctx=>UI.formalEditorAvailable(ctx,C));
 },
};
action('add',{sectionId:'formal-one'});
mount('formal-one');
`;
const bundle=(await build({stdin:{contents,resolveDir:root},platform:'browser',bundle:true,format:'iife',write:false,target:'es2022'})).outputFiles[0].text;
let browser;
test.before(async()=>{assert.ok(process.env.LOCAL_CHROMIUM);browser=await chromium.launch({headless:true,executablePath:process.env.LOCAL_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']})});
test.after(async()=>{await browser?.close()});
async function fixture(t){
 const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 t.after(()=>ctx.close());const requests=[],errors=[];
 await ctx.route('**/*',route=>{requests.push(route.request().url());return route.abort()});
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.setContent('<!doctype html><html><style>'+base+'\n'+css+'</style><body><main class="studio-wrap studio-card"><h2>Edit invitation</h2><form class="studio-form"><ul id="section-list" class="studio-section-list"><li data-section="formal-one"><p>Formal invitation</p><label>Section title<input value=""></label><label>Section text<textarea></textarea></label><div id="formal-host"></div></li></ul><button type="submit">Save changes</button></form></main></body></html>');
 await page.addScriptTag({content:bundle});
 await expect(page.getByRole('group',{name:'Formal invitation details'})).toBeVisible();
 return {page,requests,errors};
}
const state=page=>page.evaluate(()=>window.formalFixture.state());
const binding=(draft,id)=>draft.formalBindings.find(b=>b.sectionId===id);
const finish=f=>{assert.deepEqual(f.requests,[]);assert.deepEqual(f.errors,[])};
const name='ಕನ್ನಡ · हिन्दी · Fictional '+('LongName'.repeat(12));
const role='Fictional host role',honorific='Fictional honorific';
test('exact local manifest and stored pins gate actual formal controls, no fallback or sample facts',{timeout:45000},async t=>{
 const f=await fixture(t);assert.deepEqual(await f.page.evaluate(()=>window.formalFixture.gateCases()),[true,false,false,false,false,false]);
 assert.deepEqual(binding(await state(f.page),'formal-one').parties,[]);
 assert.deepEqual(binding(await state(f.page),'formal-one').functionIds,[]);
 await expect(f.page.getByText('No inviting people added.')).toBeVisible();
 await expect(f.page.getByRole('checkbox',{name:'Fictional first function'})).not.toBeChecked();
 await expect(f.page.getByRole('checkbox',{name:'Fictional hidden function (hidden)'})).not.toBeChecked();
 finish(f);
});

test('native keyboard valid add/edit/remove and canonical function refs preserve independent exact host inputs',{timeout:45000},async t=>{
 const f=await fixture(t),p=f.page;
 await p.getByRole('button',{name:'Add inviting person'}).focus();await p.keyboard.press('Enter');
 const nameField=p.getByRole('textbox',{name:'Name (required)'});await expect(nameField).toBeFocused();
 assert.equal(await p.evaluate(()=>window.formalFixture.pending()),true);
 await p.getByRole('button',{name:'Add person to draft'}).click();
 await expect(nameField).toBeFocused();await expect(p.getByText('Enter a name.')).toBeVisible();assert.equal(await p.evaluate(()=>window.formalFixture.commits()),0);
 await nameField.fill(name);await p.getByRole('textbox',{name:'Role (optional)'}).fill(role);await p.getByRole('textbox',{name:'Honorific (optional)'}).fill(honorific);
 await p.evaluate(()=>window.formalFixture.cloneCurrent());await nameField.press('Enter');
 assert.deepEqual(binding(await state(p),'formal-one').parties,[{name,role,honorific}]);assert.equal(await p.evaluate(()=>window.formalFixture.pending()),false);
 await expect(p.getByRole('button',{name:'Edit inviting person 1'})).toBeFocused();
 await p.getByRole('button',{name:'Edit inviting person 1'}).click();
 await p.getByRole('textbox',{name:'Role (optional)'}).fill('Updated fictional role');
 // Updating a separate function while a person edit is staged must not
 // discard typed local fields or overwrite the new canonical reference.
 await p.getByRole('checkbox',{name:'Fictional first function'}).check();
 await expect(p.getByRole('textbox',{name:'Role (optional)'})).toHaveValue('Updated fictional role');
 await p.getByRole('button',{name:'Apply person changes'}).click();
 assert.deepEqual(binding(await state(p),'formal-one'),{kind:'formal-invitation',version:1,sectionId:'formal-one',parties:[{name,role:'Updated fictional role',honorific}],functionIds:['function-one']});
 await p.getByRole('checkbox',{name:'Fictional hidden function (hidden)'}).check();
 assert.deepEqual(binding(await state(p),'formal-one').functionIds,['function-one','function-two']);
 await p.evaluate(()=>{window.formalFixture.removeFunction();window.formalFixture.mount('formal-one')});
 await expect(p.getByText('Fictional first function',{exact:true})).toHaveCount(0);
 await expect(p.getByText('A selected function is missing. Remove its reference to resolve this.')).toBeVisible();
 await p.getByRole('button',{name:'Remove missing function reference 1'}).click();
 assert.deepEqual(binding(await state(p),'formal-one').functionIds,['function-two']);
 await p.getByRole('button',{name:'Edit inviting person 1'}).click();await p.getByRole('textbox',{name:'Name (required)'}).fill('Unapplied');await p.getByRole('button',{name:'Cancel',exact:true}).click();
 assert.equal(binding(await state(p),'formal-one').parties[0].name,name);
 await p.getByRole('button',{name:'Remove inviting person 1'}).click();
 assert.deepEqual(binding(await state(p),'formal-one').parties,[]);await expect(p.getByRole('button',{name:'Add inviting person'})).toBeFocused();finish(f);
});

test('same-draft pair add/duplicate/hide/move/delete/undo preserves stable IDs, independent metadata and unrelated newer edit',{timeout:45000},async t=>{
 const f=await fixture(t),p=f.page;
 await p.getByRole('button',{name:'Add inviting person'}).click();await p.getByRole('textbox',{name:'Name (required)'}).fill('Fictional host one');
 await p.getByRole('button',{name:'Add person to draft'}).click();await p.getByRole('checkbox',{name:'Fictional first function'}).check();
 await p.evaluate(()=>{window.formalFixture.setWording('formal-one','Fictional formal heading','Fictional host wording');window.formalFixture.action('duplicate',{sectionId:'formal-one',newSectionId:'formal-two'});window.formalFixture.mount('formal-two')});
 const original=structuredClone(binding(await state(p),'formal-one'));
 let d=await state(p);assert.equal(d.sections.find(s=>s.id==='formal-two').enabled,false);
 assert.equal(d.sections.find(s=>s.id==='formal-two').text,'Fictional host wording');
 await p.getByRole('button',{name:'Edit inviting person 1'}).click();await p.getByRole('textbox',{name:'Name (required)'}).fill('Fictional independent copy');
 await p.getByRole('button',{name:'Apply person changes'}).click();
 d=await state(p);assert.deepEqual(binding(d,'formal-one'),original);assert.equal(binding(d,'formal-two').parties[0].name,'Fictional independent copy');
 await p.evaluate(()=>{window.formalFixture.action('visibility',{sectionId:'formal-one',enabled:false});window.formalFixture.action('move',{sectionId:'formal-two',position:0})});
 d=await state(p);assert.deepEqual(d.sections.map(s=>s.id),['formal-two','ordinary-text','formal-one']);assert.deepEqual(binding(d,'formal-one'),original);
 const copied=structuredClone(binding(d,'formal-two')),copiedSlot=structuredClone(d.sections[0]);
 await p.evaluate(()=>{window.formalFixture.action('delete',{sectionId:'formal-two'});window.formalFixture.editUnrelated();window.formalFixture.undo();window.formalFixture.mount('formal-two')});
 d=await state(p);assert.deepEqual(d.sections.map(s=>s.id),['formal-two','ordinary-text','formal-one']);
 assert.deepEqual(binding(d,'formal-two'),copied);assert.deepEqual(d.sections[0],copiedSlot);
 assert.equal(d.sections[1].text,'New unrelated fictional copy');assert.equal(d.sections[2].enabled,false);assert.deepEqual(binding(d,'formal-one'),original);
 assert.equal(await p.getByRole('checkbox',{name:'Fictional first function'}).isChecked(),true);finish(f);
});
test('stale local editor cannot apply pending person to another current context',{timeout:45000},async t=>{
 const f=await fixture(t),p=f.page;
 await p.getByRole('button',{name:'Add inviting person'}).click();const input=p.getByRole('textbox',{name:'Name (required)'});await input.fill('Fictional staged name');
 await p.evaluate(()=>window.formalFixture.stale());await p.getByRole('button',{name:'Add person to draft'}).click();
 await expect(p.getByText('This formal invitation changed. Reopen the section before applying edits.')).toBeVisible();
 await expect(input).toHaveValue('Fictional staged name');assert.equal(await p.evaluate(()=>window.formalFixture.commits()),0);
 assert.deepEqual(binding(await state(p),'formal-one').parties,[]);finish(f);
});
test('actual formal controls reflow at five widths and 200% root text with long mixed script names',{timeout:60000},async t=>{
 const f=await fixture(t),p=f.page;
 await p.getByRole('button',{name:'Add inviting person'}).click();await p.getByRole('textbox',{name:'Name (required)'}).fill(name);
 await p.getByRole('textbox',{name:'Role (optional)'}).fill(role);await p.getByRole('textbox',{name:'Honorific (optional)'}).fill(honorific);
 await p.getByRole('button',{name:'Add person to draft'}).click();
 const capture=process.env.FORMAL_EDITOR_CAPTURES;if(capture)await mkdir(capture,{recursive:true});
 for(const width of [320,360,390,768,1440])for(const scale of [100,200]){
  await p.setViewportSize({width,height:844});await p.evaluate(scale=>document.documentElement.style.fontSize=scale+'%',scale);
  const sizes=await p.evaluate(()=>{const e=document.querySelector('[data-formal-editor]');return {scroll:e.scrollWidth,client:e.clientWidth,doc:document.documentElement.scrollWidth,view:innerWidth}});
  assert.ok(sizes.scroll<=sizes.client+1&&sizes.doc<=sizes.view+1,JSON.stringify({width,scale,...sizes}));
  const add=p.getByRole('button',{name:'Add inviting person'});assert.ok((await add.boundingBox()).height>=44);
  const check=await p.getByRole('checkbox',{name:'Fictional first function'}).boundingBox();assert.ok(check.width>=16*scale/100&&check.height>=16*scale/100,JSON.stringify({width,scale,check}));
  await add.focus();assert.equal(await add.evaluate(el=>document.activeElement===el),true);
  if(capture&&(width===320||width===1440))await p.screenshot({path:resolve(capture,'formal-editor-'+width+'-'+scale+'.png'),fullPage:true});
 }
 finish(f);
});

test('post-delete missing-function binding undo fails without discarding original local receipt or unrelated draft',async t=>{
 const f=await fixture(t),p=f.page;
 await p.getByRole('checkbox',{name:'Fictional first function'}).check();
 await p.evaluate(()=>{window.formalFixture.removeFunction();window.formalFixture.mount('formal-one');window.formalFixture.action('delete',{sectionId:'formal-one'})});
 const before=await state(p),receipt=await p.evaluate(()=>window.formalFixture.receipt());
 assert.deepEqual(receipt.binding.functionIds,['function-one']);assert.equal(before.formalBindings.length,0);
 const result=await p.evaluate(()=>{try{window.formalFixture.undo();return 'unexpected'}catch(error){return error.code}});
 assert.equal(result,'formal_function_not_found');assert.deepEqual(await state(p),before);assert.deepEqual(await p.evaluate(()=>window.formalFixture.receipt()),receipt);
 finish(f);
});

test('peer regression same-context stale rendered person index cannot stage another person; exact fresh clone remains editable',{timeout:45000},async t=>{
 const f=await fixture(t),p=f.page;
 for(const name of ['Fictional person A','Fictional person B']){
  await p.getByRole('button',{name:'Add inviting person'}).click();await p.getByRole('textbox',{name:'Name (required)'}).fill(name);
  await p.getByRole('button',{name:'Add person to draft'}).click();
 }
 await p.evaluate(()=>window.formalFixture.cloneCurrent());
 await p.getByRole('button',{name:'Edit inviting person 1'}).click();await expect(p.getByRole('textbox',{name:'Name (required)'})).toHaveValue('Fictional person A');
 await p.getByRole('button',{name:'Cancel',exact:true}).click();
 await p.evaluate(()=>window.formalFixture.reorderPeople());
 await p.getByRole('button',{name:'Edit inviting person 1'}).click();
 assert.equal(await p.evaluate(()=>window.formalFixture.pending()),false);
 await expect(p.getByText('This formal invitation changed. Reopen the section before applying edits.')).toBeVisible();
 assert.equal(await p.evaluate(()=>window.formalFixture.commits()),2);
 assert.deepEqual(binding(await state(p),'formal-one').parties.map(x=>x.name),['Fictional person B','Fictional person A']);
 await p.evaluate(()=>window.formalFixture.mount('formal-one'));
 await p.getByRole('button',{name:'Edit inviting person 1'}).click();await expect(p.getByRole('textbox',{name:'Name (required)'})).toHaveValue('Fictional person B');
 await p.getByRole('button',{name:'Cancel',exact:true}).click();
 await p.evaluate(()=>window.formalFixture.deleteFirstPerson());
 await p.getByRole('button',{name:'Edit inviting person 1'}).click();
 assert.equal(await p.evaluate(()=>window.formalFixture.pending()),false);
 await expect(p.getByText('This formal invitation changed. Reopen the section before applying edits.')).toBeVisible();
 assert.equal(await p.evaluate(()=>window.formalFixture.commits()),2);
 assert.deepEqual(binding(await state(p),'formal-one').parties.map(x=>x.name),['Fictional person A']);finish(f);
});

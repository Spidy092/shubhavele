import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Exact current local Naadu editor action callbacks, no real DOM/storage/accounts.
const source=readFileSync(new URL('../src/studio/guest-naadu.js',import.meta.url),'utf8');
const start=source.indexOf('      const addAction=(name,disabled,update)=>{');
const end=source.indexOf("      row.append(input('Section",start);
assert.ok(start>=0&&end>start);
const actionsCode=source.slice(start,end);
const mount=new Function('element','locked','draft','i','s','renderSections','save','sectionStatus','list','add','actions','crypto',
  'let removed=null;'+actionsCode+';return ()=>removed;');
const sections=()=>['alpha','bravo','charlie','delta'].map((id,i)=>({id,type:'text',title:id+' title',text:id+' text',enabled:i!==1}));

function fixture(index,{locked=false,items=sections()}={}){
 const draft={sections:structuredClone(items)},before=structuredClone(draft.sections),events=[],buttons=[],list={children:[]},sectionStatus={textContent:''};
 const focus=(id,type)=>({focus(){events.push(['focus',id,type]);}});
 const add=focus(null,'add');
 const renderSections=()=>{
  events.push(['render']);sectionStatus.textContent='';
  list.children=draft.sections.map((section,i)=>{
   const input=focus(section.id,'title');
   const up={...focus(section.id,'Move up'),disabled:i===0},down={...focus(section.id,'Move down'),disabled:i===draft.sections.length-1};
   return {querySelector(selector){
    if(selector==='input')return input;
    if(selector==='button[aria-label="Move up section '+(i+1)+'"]')return up;
    if(selector==='button[aria-label="Move down section '+(i+1)+'"]')return down;
    return null;
   }};
  });
 };
 const save=()=>events.push(['save',structuredClone(draft.sections)]);
 const element=(_,name)=>({name,setAttribute(){},addEventListener(_,handler){this.click=()=>{if(!this.disabled)handler();};}});
 renderSections();events.length=0;
 const removed=mount(element,locked,draft,index,draft.sections[index],renderSections,save,sectionStatus,list,add,{append:b=>buttons.push(b)},{randomUUID:()=> 'fictional-copy'});
 const button=name=>buttons.find(b=>b.name===name);
 return {draft,before,events,sectionStatus,button,removed};
}
function move(index,name,expectedIds,expectedFocus,position){
 const f=fixture(index),id=f.before[index].id;
 assert.equal(f.button(name).disabled,false);f.button(name).click();
 const expected=expectedIds.map(x=>f.before.find(s=>s.id===x));
 assert.deepEqual(f.draft.sections,expected);assert.deepEqual(f.events,[['render'],['save',expected],['focus',id,expectedFocus]]);
 assert.equal(f.sectionStatus.textContent,'Section moved to position '+position+' of 4.');
}

test('ordinary local middle move retains the same moved-section keyboard action and announces saved-order position',()=>{
 move(1,'Move down',['alpha','charlie','bravo','delta'],'Move down',3);
 move(2,'Move up',['alpha','charlie','bravo','delta'],'Move up',2);
});
test('ordinary local move reaching either end focuses its remaining enabled movement action',()=>{
 move(1,'Move up',['bravo','alpha','charlie','delta'],'Move down',1);
 move(2,'Move down',['alpha','bravo','delta','charlie'],'Move up',4);
});
test('disabled endpoint and locked action do not reorder, save or focus',()=>{
 for(const [index,name] of [[0,'Move up'],[3,'Move down']]){
  const f=fixture(index);assert.equal(f.button(name).disabled,true);f.button(name).click();
  assert.deepEqual(f.draft.sections,f.before);assert.deepEqual(f.events,[]);assert.equal(f.sectionStatus.textContent,'');
 }
 const f=fixture(1,{locked:true});f.button('Move down').click();assert.deepEqual(f.draft.sections,f.before);assert.deepEqual(f.events,[]);
});
test('existing duplicate/delete title focus, hidden copy and undo receipt remain unchanged',()=>{
 const copy=fixture(1);copy.button('Duplicate').click();
 const expected=[...copy.before.slice(0,2),{...copy.before[1],id:'fictional-copy',enabled:false},...copy.before.slice(2)];
 assert.deepEqual(copy.draft.sections,expected);assert.deepEqual(copy.events,[['render'],['save',expected],['focus','fictional-copy','title']]);assert.equal(copy.sectionStatus.textContent,'Section 3 is a hidden copy.');
 const remove=fixture(1);remove.button('Remove').click();const kept=remove.before.filter((_,i)=>i!==1);
 assert.deepEqual(remove.draft.sections,kept);assert.deepEqual(remove.removed(),{section:remove.before[1],index:1});
 assert.deepEqual(remove.events,[['render'],['save',kept],['focus','charlie','title']]);
 assert.equal(remove.sectionStatus.textContent,'Section removed. You can undo the last removal in this tab.');
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FORMAL_BLOCK,formalBlockBinding,formalReviewMarker,compileFormalBlock} from '../src/studio/formal-invitation-block.mjs';
const project=()=>({id:'owner-project-A',draft:{templateId:'naadu',title:'Synthetic celebration',sections:[
 {id:'intro',type:'text',title:'Welcome',text:'Read first',enabled:true},
 {id:'formal',type:'text',title:'ನಮ್ಮ ಆಹ್ವಾನ',text:"Please join us.\nಎಲ್ಲರಿಗೂ ಸ್ವಾಗತ.",enabled:true}],
 ceremonies:[{id:'a',enabled:true,title:'Fictional first function',date:'2028-01-02',time:'00:15',timeZone:'Asia/Kolkata',venue:'Fictional Hall'},
 {id:'b',enabled:true,title:'Private rehearsal',date:'2028-01-01',time:'10:00',timeZone:'Asia/Kolkata',venue:'Private place'},
 {id:'c',enabled:false,title:'Hidden function',date:'2028-01-03',time:'09:00',timeZone:'Asia/Kolkata',venue:'Hidden location'}]}});
const binding=()=>({kind:'formal-invitation',version:1,projectId:'owner-project-A',sectionId:'formal',
 parties:[{name:'ಕಾವ್ಯ <A>',role:'Host by choice'},{name:'ميرا',honorific:'Mx'}],functionIds:['c','a']});
test('each formal block uses only entered names/roles and canonical selected functions; old reviewed facts do not silently change',async()=>{
 const p=project(),b=binding(), before=structuredClone(p);const token=await formalReviewMarker(p,b);
 const reviewed=()=>compileFormalBlock(p,b,{mode:'reviewed-proof',trustedReviewMarker:token});
 const first=await reviewed();assert.equal(first.state,'rendered');assert.equal(first.position,1);
 assert.match(first.html,/ಕಾವ್ಯ &lt;A&gt;/);assert.match(first.html,/Asia\/Kolkata/);assert.match(first.html,/2028-01-02T00:15/);
 assert.doesNotMatch(first.html,/Private rehearsal|Private place|Hidden function|Hidden location|<A>/);
 assert.deepEqual(p,before);p.draft.ceremonies[0].venue='Fictional Garden';p.draft.ceremonies[0].date='2028-01-05';
 const after=await compileFormalBlock(p,b);assert.match(after.html,/Fictional Garden/);assert.match(after.html,/2028-01-05T00:15/);
 assert.doesNotMatch(after.html,/Fictional Hall|2028-01-02/);assert.equal((await reviewed()).state,'needs-review');
 assert.notEqual(await formalReviewMarker(p,b),token);assert.match(first.html,/Fictional Hall/);
});
test('reorder/hide/show reuses section identity without touching project facts; removing or making a function unreachable cannot expose stale data',async()=>{
 const p=project(),b=binding();p.draft.sections.reverse();assert.equal((await compileFormalBlock(p,b)).position,0);
 const stored=structuredClone(b);p.draft.sections[0].enabled=false;
 assert.deepEqual(await compileFormalBlock(p,b),{state:'hidden',html:''});assert.deepEqual(b,stored);assert.equal(p.draft.ceremonies.length,3);
 p.draft.sections[0].enabled=true;const old=await formalReviewMarker(p,b);p.draft.ceremonies[0].enabled=false;
 assert.doesNotMatch((await compileFormalBlock(p,b)).html,/Fictional Hall|first function/);assert.equal((await compileFormalBlock(p,b,{mode:'reviewed-proof',trustedReviewMarker:old})).state,'needs-review');
 p.draft.ceremonies.shift();assert.deepEqual(await compileFormalBlock(p,b),{state:'needs-edit',reason:'function_reference_removed',html:''});
 p.draft.sections.shift();assert.deepEqual(await compileFormalBlock(p,b),{state:'unplaced',reason:'section_removed',html:''});
});
test('text-only is valid without photos, names, rituals or calendar data; unreviewed or edited wording cannot be a reviewed proof',async()=>{
 const p=project(),b=binding();b.parties=[];b.functionIds=[];p.draft.sections[1].title='';p.draft.sections[1].text='You are invited.';
 const r=await compileFormalBlock(p,b);assert.equal(r.html,'<section class="formal-invitation" id="formal-formal"><p class="formal-wording" dir="auto">You are invited.</p></section>');
 assert.equal((await compileFormalBlock(p,b,{mode:'reviewed-proof'})).state,'needs-review');
 const token=await formalReviewMarker(p,b);p.draft.sections[1].text='Changed wording.';
 assert.equal((await compileFormalBlock(p,b,{mode:'reviewed-proof',trustedReviewMarker:token})).state,'needs-review');
 p.draft.sections[1].text='';assert.equal((await compileFormalBlock(p,b)).reason,'invitation_wording_required');
});
test('schema rejects guessed design/section/version, scope, invented dates or arbitrary metadata; HTML not executable',async()=>{
 const p=project(),b=binding();
 assert.ok(Object.isFrozen(FORMAL_BLOCK.fields.parties));assert.ok(Object.isFrozen(formalBlockBinding(b).parties[0]));
 for(const override of [{kind:'other'},{version:'1'},{functionIds:['a','a']},{functionIds:[' ']},{venue:'shadow copy'},{parties:[{name:'',role:'Anything'}]},{parties:[{name:'A',phone:'not in schema'}]}])assert.throws(()=>formalBlockBinding({...b,...override}));
 await assert.rejects(()=>compileFormalBlock({...p,id:'owner-project-B'},b),{code:'formal_project_mismatch'});
 await assert.rejects(()=>compileFormalBlock({...p,draft:{...p.draft,templateId:'little-moon'}},b),{code:'formal_design_unsupported'});
 p.draft.sections[1].type='gallery';await assert.rejects(()=>compileFormalBlock(p,b),{code:'formal_placement_unsupported'});
 p.draft.sections[1].type='text';p.draft.sections[1].text='<img src=x onerror=bad()>';assert.match((await compileFormalBlock(p,b)).html,/&lt;img/);
 await assert.rejects(()=>compileFormalBlock(p,b,{mode:'publish'}),{code:'unknown_formal_mode'});
 assert.equal((await compileFormalBlock({...p,draft:{...p.draft,sections:[{type:'text',title:'Dynamic'}]}},{...b,sectionId:'section-1'})).state,'unplaced');
});

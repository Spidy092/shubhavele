import test from 'node:test';
import assert from 'node:assert/strict';
import {NAADU_FORMAL_V8_PINS,NAADU_FORMAL_V8_MANIFEST,matchesNaaduFormalV8Pins,matchesNaaduFormalV8Manifest,
 emptyNaaduFormalV8Draft,normalizeNaaduFormalV8Draft,validateNaaduFormalV8Transition,
 copyNaaduFormalV8Binding,formalNaaduV8Review,compileNaaduFormalV8Blocks} from '../workers/shared/naadu-formal-v8.mjs';
import {emptyInvitation,renderInvitationHtml,normalizeInvitation} from '../workers/shared/invitations.mjs';
import {formalBlockBinding,formalReviewMarker} from '../src/studio/formal-invitation-block.mjs';

// Pure actual existing canonical normalizer and formal compiler, fictional
// values only. No app route, storage, account, approval or guest release.
const projectId='fictional-invitation-v8',ctx={projectId};
const clone=structuredClone;
const fails=(fn,code)=>assert.throws(fn,e=>e instanceof TypeError&&e.code===code);
const text=(id,title,wording,enabled=true)=>({id,type:'text',enabled,title,text:wording,imageAssetId:'',imageAlt:'',images:[]});
const binding=(sectionId,functionIds=[],name='Fictional Host Cafe\u0301')=>({kind:'formal-invitation',version:1,sectionId,
 parties:[{name,role:'Host',honorific:''}],functionIds});
function fixture(){
 return {...emptyNaaduFormalV8Draft(),title:'Fictional invitation',sections:[
  text('first','Ordinary note','Fictional ordinary text'),
  text('formal-a','Formal sample A','Fictional wording <not markup>'),
  text('formal-b','Formal sample B','Second fictional wording')],
  ceremonies:[
   {id:'ceremony-a',enabled:true,title:'Fictional first function',date:'2028-02-29',time:'23:15',timeZone:'Asia/Kolkata',venue:'Fictional Hall A'},
   {id:'ceremony-b',enabled:true,title:'Fictional second function',date:'2028-03-01',time:'00:15',timeZone:'Asia/Kolkata',venue:'Fictional Hall B'},
   {id:'ceremony-hidden',enabled:false,title:'Fictional hidden function',date:'2028-03-02',time:'09:00',timeZone:'Asia/Kolkata',venue:'Fictional hidden hall'}],
  // Deliberately reverse binding order; canonical order follows sections.
  formalBindings:[binding('formal-b',['ceremony-b'],'Second fictional host'),binding('formal-a',['ceremony-b','ceremony-a','ceremony-hidden'])]};
}
const block=(r,id)=>r.blocks.find(b=>b.sectionId===id);

test('exact Naadu-only proposed v8 pin and immutable manifest; older base drafts/renderers untouched',()=>{
 const blank=emptyNaaduFormalV8Draft();
 assert.deepEqual(blank._versions,{schema:2,template:8,renderer:8});assert.deepEqual(blank.formalBindings,[]);
 assert.deepEqual(normalizeNaaduFormalV8Draft(blank,ctx),blank);
 assert.ok(Object.isFrozen(NAADU_FORMAL_V8_PINS)&&Object.isFrozen(NAADU_FORMAL_V8_MANIFEST.formal.partyLimits));
 assert.ok(matchesNaaduFormalV8Pins({...NAADU_FORMAL_V8_PINS}));assert.ok(matchesNaaduFormalV8Manifest(clone(NAADU_FORMAL_V8_MANIFEST)));
 assert.equal(matchesNaaduFormalV8Pins({schema:2,template:8,renderer:'8'}),false);
 assert.equal(matchesNaaduFormalV8Pins({...NAADU_FORMAL_V8_PINS,extra:false}),false);
 const changed=clone(NAADU_FORMAL_V8_MANIFEST);changed.formal.maxParties=33;
 assert.equal(matchesNaaduFormalV8Manifest(changed),false);
 assert.equal(matchesNaaduFormalV8Manifest({...NAADU_FORMAL_V8_MANIFEST,approved:true}),false);
 const legacy={...emptyInvitation('naadu'),title:'Fictional old',sections:[text('old','Old','Old wording')]};
 for(const pins of [{schema:1,template:1,renderer:1},{schema:1,template:4,renderer:4}]){
  const old={...clone(legacy),_versions:pins},before=JSON.stringify(old),html=renderInvitationHtml(old);
  fails(()=>normalizeNaaduFormalV8Draft(old,ctx),'formal_version_unsupported');
  assert.equal(JSON.stringify(old),before);assert.equal(renderInvitationHtml(old),html);
  assert.equal(normalizeInvitation(old).formalBindings,undefined);
 }
 fails(()=>normalizeNaaduFormalV8Draft({...blank,templateId:'classic-ivory'},ctx),'formal_version_unsupported');
 fails(()=>normalizeNaaduFormalV8Draft(blank,{}),'formal_project_mismatch');
 fails(()=>normalizeNaaduFormalV8Draft({...blank,formalBindings:undefined},ctx),'invalid_formal_draft');
});

test('canonical same draft metadata, exact existing text slot, strict unsupported data and stable IDs',()=>{
 const input=fixture(),before=JSON.stringify(input);
 const out=normalizeNaaduFormalV8Draft(input,ctx);
 assert.deepEqual(out.formalBindings.map(x=>x.sectionId),['formal-a','formal-b']);
 assert.deepEqual(out.formalBindings[0].functionIds,['ceremony-b','ceremony-a','ceremony-hidden']);
 assert.equal(out.formalBindings[0].parties[0].name,'Fictional Host Cafe\u0301');
 assert.notEqual(out.formalBindings[0].parties[0].name,out.formalBindings[0].parties[0].name.normalize('NFC'));
 assert.equal(out.formalBindings[0].projectId,undefined);
 assert.deepEqual(out.ceremonies,input.ceremonies);assert.deepEqual(out.sections,input.sections);
 assert.equal(JSON.stringify(input),before);
 const actualCompiler=formalBlockBinding({...out.formalBindings[0],projectId});
 const {projectId:ignored,...metadata}=actualCompiler;assert.deepEqual(metadata,out.formalBindings[0]);
 const mutate=(update,code)=>{const d=fixture();update(d);fails(()=>normalizeNaaduFormalV8Draft(d,ctx),code);};
 mutate(d=>d.formalBindings[0].projectId='other-project','invalid_formal_binding');
 mutate(d=>d.formalBindings[0].venue='fabricated','invalid_formal_binding');
 mutate(d=>d.formalBindings[0].parties[0].unreviewed='sample','invalid_party');
 mutate(d=>d.formalBindings.push(clone(d.formalBindings[0])),'duplicate_formal_binding');
 mutate(d=>d.formalBindings[0].sectionId='nonexistent-slot','formal_section_missing');
 mutate(d=>d.sections[2].type='gallery','formal_placement_unsupported');
 mutate(d=>d.sections[1].imageAssetId='fictional-asset-id','formal_placement_unsupported');
 mutate(d=>d.sections[1].imageAlt='unsupported caption','formal_placement_unsupported');
 mutate(d=>d.sections[0].id='has-newline\n','invalid_formal_section');
 mutate(d=>delete d.sections[0].id,'invalid_formal_section');
 mutate(d=>d.sections[0].enabled='true','invalid_formal_section');
 mutate(d=>d.sections[0].extra='unsupported','invalid_formal_section');
 mutate(d=>d.ceremonies[0].extra='unsupported','invalid_formal_ceremony');
 mutate(d=>d.extra='unsupported','invalid_formal_draft');
 mutate(d=>d.formalBindings[0].functionIds=['a','a'],'duplicate_function_reference');
 mutate(d=>d.formalBindings[0].functionIds=['bad\n'],'invalid_function_id');
 mutate(d=>{delete d.formalBindings[0].parties[0]},'invalid_formal_binding');
 mutate(d=>d.formalBindings[0].parties[0].name='','party_name_required');
});

test('hide reorder delete/undo and independent duplicate binding preserve stable slot and canonical values',async()=>{
 const original=normalizeNaaduFormalV8Draft(fixture(),ctx), before=JSON.stringify(original);
 let edited=clone(original);
 edited.sections[1].enabled=false;
 edited.sections.reverse();
 const hidden=normalizeNaaduFormalV8Draft(edited,ctx);
 assert.deepEqual(hidden.formalBindings.map(b=>b.sectionId),['formal-b','formal-a']);
 assert.deepEqual(hidden.formalBindings.find(b=>b.sectionId==='formal-a'),original.formalBindings[0]);
 const privateResult=await compileNaaduFormalV8Blocks(hidden,ctx);
 assert.equal(block(privateResult,'formal-a').state,'hidden');assert.equal(block(privateResult,'formal-a').html,'');
 assert.equal(block(privateResult,'formal-b').position,0);
 assert.deepEqual((await formalNaaduV8Review(hidden,ctx)).markers.map(m=>m.sectionId),['formal-b']);
 const removedSlot=clone(hidden.sections.find(s=>s.id==='formal-a')),removedBinding=clone(hidden.formalBindings.find(b=>b.sectionId==='formal-a'));
 edited=clone(hidden);edited.sections=edited.sections.filter(s=>s.id!=='formal-a');
 fails(()=>normalizeNaaduFormalV8Draft(edited,ctx),'formal_section_missing');
 edited.formalBindings=edited.formalBindings.filter(b=>b.sectionId!=='formal-a');
 const deleted=validateNaaduFormalV8Transition(hidden,edited,ctx);
 assert.equal(deleted.formalBindings.length,1);assert.equal(deleted.sections.some(s=>s.id==='formal-a'),false);
 const restored=clone(deleted);restored.sections.splice(1,0,removedSlot);restored.formalBindings.push(removedBinding);
 assert.deepEqual(validateNaaduFormalV8Transition(deleted,restored,ctx),hidden);
 const copy=copyNaaduFormalV8Binding(removedBinding,'formal-copy',ctx);
 assert.equal(copy.sectionId,'formal-copy');assert.deepEqual(copy.parties,removedBinding.parties);
 assert.notEqual(copy.parties,removedBinding.parties);assert.notEqual(copy.parties[0],removedBinding.parties[0]);
 copy.parties[0].name='Changed fictional copy';assert.notEqual(copy.parties[0].name,removedBinding.parties[0].name);
 const d=clone(hidden);d.sections.push({...clone(removedSlot),id:'formal-copy',enabled:false});d.formalBindings.push(copy);
 const copied=validateNaaduFormalV8Transition(hidden,d,ctx);
 const result=await compileNaaduFormalV8Blocks(copied,ctx);
 assert.equal(block(result,'formal-copy').state,'hidden');assert.equal(block(result,'formal-copy').html,'');
 assert.equal(copied.formalBindings.find(b=>b.sectionId==='formal-a').parties[0].name,removedBinding.parties[0].name);
 fails(()=>copyNaaduFormalV8Binding(removedBinding,'formal-a',ctx),'invalid_formal_copy');
 assert.equal(JSON.stringify(original),before);
});

test('only newly selected unknown function rejected; retained removed references remain recoverable, hidden does not emit',async()=>{
 const old=normalizeNaaduFormalV8Draft(fixture(),ctx);
 const unknown=clone(old);unknown.formalBindings[0].functionIds.push('unknown-fact');
 fails(()=>validateNaaduFormalV8Transition(old,unknown,ctx),'formal_function_not_found');
 const deleted=clone(old);deleted.ceremonies=deleted.ceremonies.filter(c=>c.id!=='ceremony-a');
 const stale=validateNaaduFormalV8Transition(old,deleted,ctx);
 assert.ok(stale.formalBindings[0].functionIds.includes('ceremony-a'));
 const preview=await compileNaaduFormalV8Blocks(stale,ctx);
 assert.equal(preview.status,'needs-edit');assert.equal(block(preview,'formal-a').reason,'function_reference_removed');
 assert.equal(block(preview,'formal-a').html,'');assert.equal(block(preview,'formal-b').state,'rendered');
 assert.deepEqual(await formalNaaduV8Review(stale,ctx),{status:'needs-edit',markers:[]});
 const hidden=clone(stale);hidden.sections.find(s=>s.id==='formal-a').enabled=false;
 const checked=validateNaaduFormalV8Transition(stale,hidden,ctx);
 assert.equal((await compileNaaduFormalV8Blocks(checked,ctx)).status,'ready');
 assert.equal(block(await compileNaaduFormalV8Blocks(checked,ctx),'formal-a').html,'');
 const repaired=clone(stale);repaired.formalBindings[0].functionIds=repaired.formalBindings[0].functionIds.filter(id=>id!=='ceremony-a');
 const canReview=validateNaaduFormalV8Transition(stale,repaired,ctx);
 assert.equal((await formalNaaduV8Review(canReview,ctx)).status,'ready');
 const unrelated=clone(stale);unrelated.formalBindings[1].functionIds.push('ceremony-a');
 fails(()=>validateNaaduFormalV8Transition(stale,unrelated,ctx),'formal_function_not_found');
});

test('actual compiler private facts and exact visible markers, wrong review never produces reviewed artifact',async()=>{
 const draft=normalizeNaaduFormalV8Draft(fixture(),ctx);
 const preview=await compileNaaduFormalV8Blocks(draft,ctx);
 assert.equal(preview.status,'ready');
 const html=block(preview,'formal-a').html;
 assert.ok(html.includes('Fictional wording &lt;not markup&gt;'));
 assert.ok(html.includes('Fictional Host Cafe\u0301'));
 assert.ok(html.indexOf('Fictional first function')<html.indexOf('Fictional second function'));
 assert.ok(html.includes('Fictional Hall A')&&html.includes('2028-02-29 23:15')&&html.includes('Asia/Kolkata'));
 assert.ok(!html.includes('Fictional hidden function')&&!html.includes('Fictional hidden hall'));
 const review=await formalNaaduV8Review(draft,ctx);
 assert.equal(review.status,'ready');assert.deepEqual(review.markers.map(m=>m.sectionId),['formal-a','formal-b']);
 assert.ok(review.markers.every(m=>/^[0-9a-f]{64}$/.test(m.marker)));
 assert.equal(review.markers[0].marker,await formalReviewMarker({id:projectId,draft},{...draft.formalBindings[0],projectId}));
 const req={...ctx,mode:'reviewed-proof'};
 for(const bad of [undefined,[],[review.markers[0]], [...review.markers].reverse(),
  [{...review.markers[0],marker:'0'.repeat(64)},review.markers[1]],
  [review.markers[0],review.markers[0]]]){
  const result=await compileNaaduFormalV8Blocks(draft,{...req,trustedMarkers:bad});
  assert.equal(result.status,'needs-review');assert.ok(result.blocks.every(b=>b.html===''));
 }
 const reviewed=await compileNaaduFormalV8Blocks(draft,{...req,trustedMarkers:review.markers});
 assert.deepEqual(reviewed,preview); // exact rendered facts, no authority assertion
 const changed=clone(draft);changed.ceremonies[0].venue='Changed fictional venue';
 assert.equal((await compileNaaduFormalV8Blocks(changed,{...req,trustedMarkers:review.markers})).status,'needs-review');
 const missingWording=clone(draft);missingWording.sections.find(x=>x.id==='formal-b').text='';
 assert.equal((await formalNaaduV8Review(missingWording,ctx)).status,'needs-edit');
 const withheld=await compileNaaduFormalV8Blocks(missingWording,{...req,trustedMarkers:review.markers});
 assert.equal(withheld.status,'needs-edit');assert.ok(withheld.blocks.every(b=>b.html===''));
 const hidden=clone(draft);for(const s of hidden.sections)if(s.id.startsWith('formal-'))s.enabled=false;
 assert.deepEqual(await formalNaaduV8Review(hidden,ctx),{status:'not-required',markers:[]});
 const allHidden=await compileNaaduFormalV8Blocks(hidden,req);
 assert.equal(allHidden.status,'not-required');assert.ok(allHidden.blocks.every(b=>b.html===''));
});

test('formal binding cannot silently disappear while its stable text slot survives; empty optional lists valid',async()=>{
 const prior=normalizeNaaduFormalV8Draft(fixture(),ctx);
 const dropped=clone(prior);dropped.formalBindings=dropped.formalBindings.filter(b=>b.sectionId!=='formal-a');
 // A valid ordinary text slot may have no binding, but converting an
 // existing formal slot without its paired deletion loses metadata.
 fails(()=>validateNaaduFormalV8Transition(prior,dropped,ctx),'formal_binding_removal_requires_section_delete');
 assert.equal(validateNaaduFormalV8Transition(null,dropped,ctx).sections[1].type,'text');
 const deleted=clone(prior);deleted.sections=deleted.sections.filter(s=>s.id!=='formal-a');
 deleted.formalBindings=deleted.formalBindings.filter(b=>b.sectionId!=='formal-a');
 assert.ok(!validateNaaduFormalV8Transition(prior,deleted,ctx).formalBindings.some(b=>b.sectionId==='formal-a'));
 const edited=clone(prior);edited.formalBindings[0].parties=[];edited.formalBindings[0].functionIds=[];
 const optional=validateNaaduFormalV8Transition(prior,edited,ctx);
 const review=await formalNaaduV8Review(optional,ctx);
 assert.equal(review.status,'ready');assert.equal(review.markers.length,2);
 const result=await compileNaaduFormalV8Blocks(optional,ctx);
 assert.equal(block(result,'formal-a').state,'rendered');
 assert.ok(block(result,'formal-a').html.includes('Fictional wording'));
 assert.ok(!block(result,'formal-a').html.includes('inviting-parties')&&!block(result,'formal-a').html.includes('formal-functions'));
});

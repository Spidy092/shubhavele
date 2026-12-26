import test from 'node:test';
import assert from 'node:assert/strict';
import { privateLayoutComparison } from '../workers/application/template-comparison.mjs';
import { normalizeInvitation,renderInvitationHtml } from '../workers/shared/invitations.mjs';
import { currentTemplatePins,resolveTemplateVersion } from '../workers/application/template-version.mjs';

// Existing comparator receives the authoritative saved/frozen pins from
// invitationPins (the actual application caller). This fixture exercises
// only that pure comparator and common renderer; no route or actual account.
const v1=Object.freeze({schema:1,template:1,renderer:1});
const v4=Object.freeze({schema:1,template:4,renderer:4});
const id='fictional-layout',version=7;
const params=(text='')=>new URLSearchParams(text);
function freeze(value){
 if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}
 return value;
}
function draft(pins,templateId='naadu'){
 const input=normalizeInvitation({
  templateId,title:'Fictional celebration',
  sections:[{id:'shown',type:'text',enabled:true,title:'Visible note',text:'Visible fictional content'},
    {id:'kept-hidden',type:'text',enabled:false,title:'Hidden note',text:'Private fictional copy'}],
  ...(templateId==='naadu'?{ceremonies:[{id:'source-only',enabled:true,title:'Source-only fictional ceremony',date:'2030-02-03',time:'09:00',timeZone:'Asia/Kolkata',venue:'Fictional venue'}]}:{}),
 });
 return freeze(pins===undefined?input:{...input,_versions:pins});
}
const compare=(d,q)=>privateLayoutComparison({draft:d,id,version,query:params(q)});
test('exact existing V1 pair preserves original draft, hidden section and unsupported source ceremony disclosure',()=>{
 assert.deepEqual(currentTemplatePins('naadu'),v1);
 assert.deepEqual(currentTemplatePins('classic-ivory'),v1);
 assert.deepEqual(resolveTemplateVersion('naadu',1),v1);
 const original=draft(v1),before=JSON.stringify(original);
 const offer=compare(original);
 assert.equal(offer.draft,original);
 assert.deepEqual(offer.notice,{href:'/preview/'+id+'/?compare=classic-ivory&v=7',targetName:'Classic Ivory'});
 const read=compare(original,'compare=classic-ivory&v=7');
 assert.equal(read.draft.templateId,'classic-ivory');
 assert.equal(Object.hasOwn(read.draft,'ceremonies'),false);
 assert.deepEqual(read.notice,{active:true,href:'/preview/'+id+'/',targetName:'Classic Ivory',
  retainedSections:[{type:'text',enabled:true},{type:'text',enabled:false}],sourceOnlyCeremonies:1});
 // Mirrors existing caller's render-only target pin handling, no route.
 const renderedTarget=renderInvitationHtml({...read.draft,_versions:undefined},{preview:true});
 const renderedSource=renderInvitationHtml(original,{preview:true});
 assert.match(renderedTarget,/Visible fictional content/);
 assert.doesNotMatch(renderedTarget,/Private fictional copy|Source-only fictional ceremony/);
 assert.match(renderedSource,/Source-only fictional ceremony/);
 assert.equal(JSON.stringify(original),before);
 const stale=compare(original,'compare=classic-ivory&v=6');
 assert.equal(stale.status,409);assert.equal(stale.draft,original);assert.equal(stale.notice.stale,true);
});
test('saved V4 source remains on its own renderer rather than offering the solely reviewed V1 pair',()=>{
 const original=draft(v4),before=JSON.stringify(original);
 assert.deepEqual(resolveTemplateVersion('naadu',4),v4);
 assert.deepEqual(currentTemplatePins('naadu'),v1,'the default is not the saved pin');
 const own=compare(original);
 assert.deepEqual(own,{draft:original});
 assert.deepEqual(compare(original,'compare=classic-ivory&v=7'),{unsupported:true});
 assert.match(renderInvitationHtml(own.draft,{preview:true}),/guest-section-shown/);
 assert.equal(JSON.stringify(original),before);
});
test('missing, malformed, mismatched or unknown saved pins do not advertise or perform comparison',()=>{
 for(const pins of [undefined,null,{}, {schema:1,template:1,renderer:4},{schema:1,template:4,renderer:1},
  {schema:2,template:1,renderer:1},{schema:'1',template:1,renderer:1},{schema:1,template:9,renderer:9}]){
  const source=draft(pins),before=JSON.stringify(source);
  assert.deepEqual(compare(source),{draft:source});
  assert.deepEqual(compare(source,'compare=classic-ivory&v=7'),{unsupported:true});
  assert.equal(JSON.stringify(source),before);
 }
 const other=draft(v1,'classic-ivory');
 assert.deepEqual(compare(other),{draft:other});
 assert.deepEqual(compare(other,'compare=classic-ivory&v=7'),{unsupported:true});
});

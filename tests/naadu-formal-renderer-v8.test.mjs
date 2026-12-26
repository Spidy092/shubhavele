import test from 'node:test';
import assert from 'node:assert/strict';
import {renderInvitationHtml} from '../workers/shared/invitations.mjs';
import {emptyNaaduFormalV8Draft,formalNaaduV8Review} from '../workers/shared/naadu-formal-v8.mjs';
import {renderNaaduFormalV8Html} from '../workers/shared/naadu-formal-renderer-v8.mjs';

const projectId='fictional-project';
const v4={schema:1,template:4,renderer:4};
const text=(id,title,copy,enabled=true)=>({id,type:'text',title,text:copy,enabled});
const binding=(sectionId,parties=[{name:'Fictional <A> & B',honorific:'Entered honorific',role:'Entered role'}],functionIds=['function-a','function-hidden'])=>({kind:'formal-invitation',version:1,sectionId,parties,functionIds});
function fixture(){
 return {...emptyNaaduFormalV8Draft(),title:'Fictional invitation',celebrants:'Synthetic guests',eventDate:'2028-02-29',eventTime:'17:30',venue:'Fictional venue',
  description:'Existing introduction',mapUrl:'https://example.invalid/directions',coverImageAssetId:'fixture-cover',coverImageAlt:'Fictional cover',
  sections:[text('before','Existing note','Existing note content'),text('formal-one','Entered <Title>','Entered words </section> & <script>\nSecond line'),
   {id:'gallery-one',type:'gallery',title:'Existing gallery',text:'Existing caption',enabled:true,images:[{assetId:'fixture-gallery',alt:'Fictional & alternate'}]},
   text('hidden-note','Hidden note','Hidden original content',false),text('after','Existing ending','Ending unchanged')],
  ceremonies:[{id:'function-a',enabled:true,title:'Entered function',date:'2028-02-28',time:'00:30',timeZone:'Asia/Kolkata',venue:'Entered function venue'},
   {id:'function-hidden',enabled:false,title:'Hidden function',date:'2028-03-01',time:'08:00',timeZone:'UTC',venue:'Hidden function venue'}],
  formalBindings:[binding('formal-one')]};
}
const legacy=(draft,options={})=>{const {formalBindings,_versions,...base}=draft;return renderInvitationHtml({...base,_versions:v4},options);};
const links=html=>Array.from((html.match(/<nav class="guest-nav"[\s\S]*?<\/nav>/)||[''])[0].matchAll(/href="#([^"]+)"/g),m=>m[1]);
const partialSlot=(html,id)=>html.match(new RegExp('<section id="guest-section-'+id+'"[\\s\\S]*?</div></section>'))?.[0];
const body=html=>html.slice(html.indexOf('<body>'));
const style=html=>html.slice(html.indexOf('<style>'),html.indexOf('</style>'));
const expectUnique=(html,ids)=>{for(const id of ids)assert.equal(html.split('id="'+id+'"').length,2,id);};

test('optional unbound and fully hidden V8 use byte-identical old V4 output, with no formal marker required',async()=>{
 const draft=fixture();draft.formalBindings=[];
 const before=structuredClone(draft);
 const out=await renderNaaduFormalV8Html(draft,{projectId,mode:'reviewed-proof'});
 assert.equal(out.status,'not-required');assert.equal(out.html,legacy(draft));assert.deepEqual(draft,before);
 const hidden=fixture();hidden.sections[1].enabled=false;
 const hiddenOut=await renderNaaduFormalV8Html(hidden,{projectId,mode:'reviewed-proof'});
 assert.equal(hiddenOut.status,'not-required');assert.equal(hiddenOut.html,legacy(hidden));assert.ok(!hiddenOut.html.includes('Entered words'));
 assert.ok(!hiddenOut.html.includes('fictional-project'));assert.ok(!links(hiddenOut.html).includes('guest-section-formal-one'));
});

test('exact reviewed formal slot only changes its owned text markup; all V4 nonformal body, media, nav and old style remain',async()=>{
 const draft=fixture(),original=structuredClone(draft);
 const {status,markers}=await formalNaaduV8Review(draft,{projectId});assert.equal(status,'ready');
 const originalMedia=[],newMedia=[];
 const resolve=(calls,id)=>{calls.push(id);return '/fictional/'+id+'?v=1&mode=test';};
 const old=legacy(draft,{mediaUrl:id=>resolve(originalMedia,id)});
 const out=await renderNaaduFormalV8Html(draft,{projectId,mode:'reviewed-proof',trustedMarkers:markers,mediaUrl:id=>resolve(newMedia,id)});
 assert.equal(out.status,'ready');assert.deepEqual(draft,original);assert.deepEqual(newMedia,originalMedia);assert.deepEqual(newMedia,['fixture-cover','fixture-gallery']);
 assert.ok(out.html.includes('src="/fictional/fixture-gallery?v=1&amp;mode=test" alt="Fictional &amp; alternate"'));
 assert.ok(out.html.includes('href="https://example.invalid/directions"'));
 assert.ok(style(out.html).startsWith(style(old)));assert.equal(body(out.html).replace(partialSlot(out.html,'formal-one'),'SLOT'),body(old).replace(partialSlot(old,'formal-one'),'SLOT'));
 assert.deepEqual(links(out.html),links(old));expectUnique(out.html,links(out.html));
 assert.ok(out.html.includes('aria-labelledby="heading-formal-formal-one"'));
 expectUnique(out.html,['formal-formal-one','heading-formal-formal-one']);
 assert.ok(out.html.includes('Entered &lt;Title&gt;'));assert.ok(out.html.includes('Fictional &lt;A&gt; &amp; B'));
 assert.ok(out.html.includes('Entered words &lt;/section&gt; &amp; &lt;script&gt;<br>Second line'));
 assert.ok(out.html.includes('datetime="2028-02-28T00:30"'));assert.ok(out.html.includes('Asia/Kolkata'));assert.ok(!out.html.includes('Hidden function'));
 assert.ok(!out.html.includes('<script'));assert.ok(!out.html.includes('fictional-project'));assert.ok(!out.html.includes(markers[0].marker));
});

test('private preview discloses review uncertainty, incomplete slot omitted from navigation and never stale, reviewed artifact withheld',async()=>{
 const draft=fixture();
 const ready=await renderNaaduFormalV8Html(draft,{projectId});
 assert.equal(ready.status,'ready');assert.match(ready.html,/Invitation preview/);assert.match(ready.html,/Formal review not established/);
 assert.ok(ready.html.includes('Entered words'));
 const invalid=structuredClone(draft);invalid.ceremonies=invalid.ceremonies.filter(c=>c.id!=='function-a');
 const bad=await renderNaaduFormalV8Html(invalid,{projectId});
 assert.equal(bad.status,'needs-edit');assert.match(bad.html,/Incomplete formal sections omitted/);
 assert.ok(!bad.html.includes('Entered words'));assert.ok(!bad.html.includes('Entered function venue'));assert.ok(!links(bad.html).includes('guest-section-formal-one'));
 assert.ok(bad.html.includes('Existing note content'));expectUnique(bad.html,links(bad.html));
 assert.deepEqual(await renderNaaduFormalV8Html(invalid,{projectId,mode:'reviewed-proof',trustedMarkers:[]}),{status:'needs-edit',html:''});
 const blank=structuredClone(draft);blank.sections[1].text='';
 assert.equal((await renderNaaduFormalV8Html(blank,{projectId})).status,'needs-edit');
});

test('reviewed-proof empty on absent, extra, stale or other-project marker; version mismatch rejected',async()=>{
 const draft=fixture(),{markers}=await formalNaaduV8Review(draft,{projectId});
 const withheld={status:'needs-review',html:''};
 for(const supplied of [undefined,[],[...markers,...markers],[{sectionId:'formal-one',marker:'0'.repeat(64)}]])assert.deepEqual(await renderNaaduFormalV8Html(draft,{projectId,mode:'reviewed-proof',trustedMarkers:supplied}),withheld);
 const changed=structuredClone(draft);changed.formalBindings[0].parties[0].role='Changed host input';
 assert.deepEqual(await renderNaaduFormalV8Html(changed,{projectId,mode:'reviewed-proof',trustedMarkers:markers}),withheld);
 assert.deepEqual(await renderNaaduFormalV8Html(draft,{projectId:'other-project',mode:'reviewed-proof',trustedMarkers:markers}),withheld);
 await assert.rejects(()=>renderNaaduFormalV8Html({...draft,_versions:v4},{projectId}),/formal_version_unsupported/);
 await assert.rejects(()=>renderNaaduFormalV8Html(draft,{projectId,mode:'unsupported'}),/unknown_formal_mode/);
});

test('reordered same-title formal slots use exact unique existing navigation and independent copies',async()=>{
 const draft=fixture();draft.sections.splice(1,0,text('formal-copy','Entered <Title>','Independent words'));
 draft.formalBindings.unshift(binding('formal-copy',[{name:'Other fictional person'}],[]));
 const out=await renderNaaduFormalV8Html(draft,{projectId});
 const ids=links(out.html);assert.ok(ids.indexOf('guest-section-formal-copy')<ids.indexOf('guest-section-formal-one'));expectUnique(out.html,ids);
 assert.match(out.html,/Entered &lt;Title&gt; \(1\)/);assert.match(out.html,/Entered &lt;Title&gt; \(2\)/);
 assert.ok(out.html.includes('Independent words'));assert.ok(out.html.includes('Other fictional person'));
 const hidden=structuredClone(draft);hidden.sections.find(s=>s.id==='formal-copy').enabled=false;
 const hiddenOut=await renderNaaduFormalV8Html(hidden,{projectId});
 assert.ok(!links(hiddenOut.html).includes('guest-section-formal-copy'));assert.ok(!hiddenOut.html.includes('Other fictional person'));
 assert.ok(hiddenOut.html.includes('Entered words'));
});

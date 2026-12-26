import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {normalizeInvitation, getInvitationAssetIds, renderInvitationHtml} from '../workers/shared/invitations.mjs';
import {currentTemplatePins, resolveTemplateVersion, compatibleRevisionPins} from '../workers/application/template-version.mjs';

// Verbatim draft-only fictional JSON captured by the actual G disposable copy
// test after its native persistence. No identifiers/media or synthetic mapping.
const copiedBytes="{\"templateId\":\"classic-ivory\",\"title\":\"Fictional newer title\",\"description\":\"Fictional wording\",\"celebrants\":\"Fictional names\",\"eventDate\":\"2028-02-29\",\"eventTime\":\"11:10\",\"venue\":\"Fictional hall\",\"address\":\"Fictional address\",\"mapUrl\":\"\",\"coverImageAssetId\":\"\",\"coverImageAlt\":\"\",\"sections\":[{\"id\":\"hidden-text\",\"type\":\"text\",\"enabled\":false,\"title\":\"Hidden title\",\"text\":\"Hidden wording\",\"imageAssetId\":\"\",\"imageAlt\":\"\",\"images\":[]},{\"id\":\"visible-note\",\"type\":\"note\",\"enabled\":true,\"title\":\"Note\",\"text\":\"Visible wording\",\"imageAssetId\":\"\",\"imageAlt\":\"\",\"images\":[]}],\"_versions\":{\"schema\":1,\"template\":1,\"renderer\":1}}";
const copied=()=>JSON.parse(copiedBytes);
const sha256=s=>createHash('sha256').update(s).digest('hex');

test('exact native copied Classic Ivory V1 target normalizes and renders without source-only content',()=>{
 assert.equal(sha256(copiedBytes),'cb45d9ca054c078ed4ba6246a2c3fd05300b86ab9c24bebefb8fb4b754d5adc5');
 const snapshot=copied();
 const { _versions, ...content }=snapshot;
 assert.equal(snapshot.templateId,'classic-ivory');
 assert.deepEqual(_versions,{schema:1,template:1,renderer:1});
 assert.deepEqual(resolveTemplateVersion(snapshot.templateId,1),_versions);
 assert.deepEqual(currentTemplatePins(snapshot.templateId),_versions);
 assert.equal(compatibleRevisionPins(snapshot),true);
 assert.deepEqual(normalizeInvitation(content,{templateId:'classic-ivory',requireTitle:true}),content);
 assert.deepEqual(getInvitationAssetIds(snapshot),[]);
 assert.equal(snapshot.mapUrl,'');
 assert.equal(snapshot.coverImageAlt,'');
 assert.equal(Object.hasOwn(snapshot,'ceremonies'),false);
 assert.equal(Object.hasOwn(snapshot,'formalBindings'),false);
 assert.equal(Object.hasOwn(snapshot,'_formalReview'),false);
 assert.deepEqual(snapshot.sections.map(s=>[s.id,s.enabled]),[['hidden-text',false],['visible-note',true]]);
 let resolverCalls=0;
 const html=renderInvitationHtml(snapshot,{preview:true,mediaUrl:()=>{resolverCalls++;throw Error('Unexpected media resolution')}});
 assert.match(html,/data-template="classic-ivory" data-layout="editorial"/);
 assert.match(html,/<p class="notice">Invitation preview<\/p>/);
 assert.match(html,/<h1>Fictional newer title<\/h1>/);
 assert.match(html,/Fictional names/);
 assert.match(html,/Fictional wording/);
 assert.match(html,/datetime="2028-02-29"/);
 assert.match(html,/datetime="11:10"/);
 assert.match(html,/Fictional hall\s+Fictional address/);
 assert.match(html,/<h2 id="section-visible-note">Note<\/h2>/);
 assert.match(html,/Visible wording/);
 assert.doesNotMatch(html,/Hidden title|Hidden wording|section-hidden-text|section-ceremonies|<a class="directions"|<img\b|guest-section-/);
 assert.equal(resolverCalls,0);
 assert.equal(JSON.stringify(snapshot),copiedBytes);
});

test('ordinary canonical target text correction round-trips at fixed V1 and is safely escaped',()=>{
 const snapshot=copied();
 const edited=normalizeInvitation({...snapshot,title:'Fictional <Names> & date',sections:snapshot.sections.map(s=>s.id==='visible-note'?{...s,text:'Fictional <note> & details'}:s)},{templateId:'classic-ivory',requireTitle:true});
 const next={...edited,_versions:snapshot._versions};
 assert.equal(compatibleRevisionPins(next),true);
 assert.deepEqual(getInvitationAssetIds(next),[]);
 const html=renderInvitationHtml(next,{preview:true,mediaUrl:()=>{throw Error('Unexpected media resolution')}});
 assert.match(html,/<h1>Fictional &lt;Names&gt; &amp; date<\/h1>/);
 assert.match(html,/Fictional &lt;note&gt; &amp; details/);
 assert.doesNotMatch(html,/Fictional <Names>|Fictional <note>|Hidden wording|<img\b/);
 assert.equal(JSON.stringify(snapshot),copiedBytes);
});

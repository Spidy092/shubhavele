import test from 'node:test';
import assert from 'node:assert/strict';
import {renderInvitationHtml} from '../workers/shared/invitations.mjs';

const section=(id,title,extra={})=>({id,title,type:'text',enabled:true,text:'Fictional body '+id,...extra});
const pins={renderer:4,schema:1,template:4};
const invitation=(sections,extra={})=>({templateId:'naadu',title:'Fictional invitation',sections,_versions:pins,...extra});
function links(html){
 const nav=html.match(/<nav class="guest-nav"[^>]*>(.*?)<\/nav>/s)?.[1]??'';
 return [...nav.matchAll(/<a href="#([^"]+)">([^<]+)<\/a>/g)].map(([,target,label])=>[target,label]);
}
const normalized=label=>label.replace(/\s+/gu,' ').trim();
function assertUniqueTargets(html,expected){
 const actual=links(html);assert.deepEqual(actual,expected);
 assert.equal(new Set(actual.map(([,v])=>normalized(v))).size,actual.length);
 for(const [target] of actual)assert.equal(html.split('id="'+target+'"').length,2,target);
}
test('literal suffix and repeated titles do not collide in generated V4 navigation',()=>{
 const snapshot=invitation([section('first','Story'),section('second','Story'),section('literal','Story (1)')]),before=structuredClone(snapshot);
 const html=renderInvitationHtml(snapshot);
 assertUniqueTargets(html,[['guest-section-first','Story (2)'],['guest-section-second','Story (3)'],['guest-section-literal','Story (1)']]);
 assert.match(html,/<h2 id="section-first">Story<\/h2>/);assert.match(html,/<h2 id="section-second">Story<\/h2>/);assert.match(html,/<h2 id="section-literal">Story \(1\)<\/h2>/);
 assert.deepEqual(snapshot,before);
});
test('fixed built-in label and literal nested suffixes remain distinct; literal headings preserved',()=>{
 const snapshot=invitation([section('a','Event details'),section('b','Event details (1)'),section('c','Event details (1)'),section('d','Event details (1) (1)')],{venue:'Fictional venue'});
 const html=renderInvitationHtml(snapshot);
 assertUniqueTargets(html,[['guest-details','Event details (2)'],['guest-section-a','Event details (3)'],['guest-section-b','Event details (1) (2)'],['guest-section-c','Event details (1) (3)'],['guest-section-d','Event details (1) (1)']]);
 assert.match(html,/<h2 id="event-details">Event details<\/h2>/);assert.match(html,/<h2 id="section-a">Event details<\/h2>/);
 assert.match(html,/<h2 id="section-b">Event details \(1\)<\/h2>/);
});
test('whitespace equivalent literal label is reserved without altering its heading',()=>{
 const html=renderInvitationHtml(invitation([section('a','Story'),section('b','Story'),section('literal','Story  (1)')]));
 assertUniqueTargets(html,[['guest-section-a','Story (2)'],['guest-section-b','Story (3)'],['guest-section-literal','Story  (1)']]);
 assert.match(html,/<h2 id="section-literal">Story  \(1\)<\/h2>/);
});
test('hidden and empty sections do not reserve suffixes; order follows visible stable IDs',()=>{
 const sections=[section('b','Story'),section('hidden','Story (1)',{enabled:false}),section('empty','',{text:''}),section('a','Story')];
 const html=renderInvitationHtml(invitation(sections));
 assertUniqueTargets(html,[['guest-section-b','Story (1)'],['guest-section-a','Story (2)']]);
 assert.doesNotMatch(html,/guest-section-hidden|guest-section-empty|Fictional body hidden/);
 const reordered=renderInvitationHtml(invitation([sections[3],sections[1],sections[2],sections[0]]));
 assertUniqueTargets(reordered,[['guest-section-a','Story (1)'],['guest-section-b','Story (2)']]);
});
test('noncolliding labels unchanged; V1 remains without generated navigation',()=>{
 const sections=[section('a','Story'),section('b','Story'),section('c','Travel')];
 assertUniqueTargets(renderInvitationHtml(invitation(sections)),[['guest-section-a','Story (1)'],['guest-section-b','Story (2)'],['guest-section-c','Travel']]);
 const html=renderInvitationHtml({templateId:'naadu',title:'Fictional invitation',sections});
 assert.deepEqual(links(html),[]);assert.doesNotMatch(html,/guest-section-a/);assert.match(html,/<h2 id="section-a">Story<\/h2>/);
});

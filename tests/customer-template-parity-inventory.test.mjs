import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {renderInvitationHtml,emptyInvitation,INVITATION_TEMPLATES} from '../workers/shared/invitations.mjs';
const root=fileURLToPath(new URL('..',import.meta.url));
const matrix=JSON.parse(readFileSync(resolve(root,'docs/phase0/evidence/customer-template-parity-29.json'),'utf8'));
const gitBlob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const read=p=>readFileSync(resolve(root,p));
test('exact source audit, 29 pinned original demo and layout records',()=>{
 assert.equal(matrix.rows.length,29);assert.equal(new Set(matrix.rows.map(x=>x.id)).size,29);
 assert.equal(gitBlob(read('design/asset-library/asset-registry.json')),matrix.registryBlob);
 assert.equal(gitBlob(read('workers/shared/invitations.mjs')),matrix.rendererBlob);
 assert.equal(gitBlob(read('workers/shared/invitation-themes.mjs')),matrix.themeBlob);
 for(const row of matrix.rows){
  const file='src/templates/'+row.id+'/',demo=read(file+'demo.json'),src=read(file+'Invitation.astro');
  assert.equal(gitBlob(demo),row.demoSha,row.id+' demo source changed');
  assert.equal(gitBlob(src),row.sourceSha,row.id+' layout source changed');
  const d=JSON.parse(demo);assert.equal(d.id,row.id);assert.deepEqual(d.opening,row.opening);assert.equal(d.scene,row.scene);
  const lines=src.toString('utf8').split('\n');for(const [marker,line] of row.sourceMarkers)assert.ok(lines[line-1].includes(marker),row.id+' '+marker);
  assert.ok(lines[row.riskMarker.line-1],row.id+' risk source line');
 }
});
test('real generic renderer baseline: all 29 V1 and V4 remain data-driven static content, not original scenes',()=>{
 assert.deepEqual(new Set(matrix.rows.map(x=>x.id)),new Set(Object.keys(INVITATION_TEMPLATES)));
 for(const row of matrix.rows){
  const draft={...emptyInvitation(row.id),title:'Fictional test title',celebrants:'Synthetic A & Synthetic B',description:'Fixture copy',eventDate:'2028-06-19',eventTime:'16:30',venue:'Fixture venue',address:'Fixture address',sections:[{id:'visible',type:'text',enabled:true,title:'Visible fixture',text:'Safe guest copy'},{id:'hidden',type:'gallery',enabled:false,title:'PRIVATE HIDDEN ROW',images:[{assetId:'private-hidden-photo',alt:'PRIVATE HIDDEN PHOTO'}]}]};
  if(row.id==='naadu')draft.ceremonies=[{id:'one',enabled:true,title:'Fixture ceremony',date:'2028-06-19',time:'16:30',timeZone:'Asia/Kolkata',venue:'Fixture venue'}];
  const v1=renderInvitationHtml(draft,{mediaUrl:id=>'/fixture/'+id});
  const v4=renderInvitationHtml({...draft,_versions:{schema:1,template:4,renderer:4}},{mediaUrl:id=>'/fixture/'+id});
  for(const [key,html] of [['v1',v1],['v4',v4]]){
   assert.ok(html.includes('Fictional test title'),row.id+' '+key);
   assert.ok(html.includes('Visible fixture'));assert.ok(html.includes('Fixture venue'));assert.ok(html.includes('Synthetic A &amp; Synthetic B'));
   assert.ok(!html.includes('PRIVATE HIDDEN ROW'));assert.ok(!html.includes('private-hidden-photo'));
   assert.doesNotMatch(html,/<(?:script|audio|video)\b/i);
   for(const [m] of row.sourceMarkers)assert.ok(!html.includes(m),row.id+' '+key+' original interactive marker unexpectedly rendered');
  }
  assert.ok(!v1.includes('id="guest-section-visible"'));assert.ok(v4.includes('id="guest-section-visible"'));assert.ok(v4.includes('href="#guest-section-visible"'));
 }
});

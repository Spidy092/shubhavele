import {test} from 'node:test';
import assert from 'node:assert/strict';
import {approvedAlbumIntake} from '../approved-album-intake.mjs';
function scenario(){
 const scope={studioId:'studio-a',projectId:'project-a'}, approvedAt='2028-01-01T00:00:00.000Z';
 const photo=character=>({assetId:'sha256:'+character.repeat(64),fileName:'DSC_001.jpg',ceremony:'Welcome',sourceSHA256:character.repeat(64)});
 const a=photo('a'),b=photo('b'),family=photo('f');
 return {scope,albumId:'album-a',
  frozen:{...scope,galleryId:'g',approvalId:'approved-pass-2',revision:{version:2,items:[a,b,family]},approval:{version:2,approvedAt,assetIds:[b.assetId,a.assetId]}},
  manifest:{studio:scope.studioId,project:scope.projectId,gallery:'g',revision:2,approvedAt,records:[structuredClone(b),structuredClone(a)]},
  originals:[a,b,family].map(x=>({...scope,assetId:x.assetId,versionId:x.assetId,sha256:x.sourceSHA256,kind:'verified-original',sourceRef:'store:'+x.assetId}))};
}
test('matches exact ordered couple-approved original versions despite same filenames',()=>{
 const x=scenario(), a=approvedAlbumIntake(x);
 assert.equal(a.state,'draft');assert.equal(a.revision,2);
 assert.deepEqual(a.photos.map(p=>p.sha256),['b'.repeat(64),'a'.repeat(64)]);
 assert(Object.isFrozen(a.photos));assert.equal(a.approvalId,'approved-pass-2');
});
test('an altered manifest, different account, or untrusted preview cannot supply a photo',()=>{
 const x=scenario();
 assert.throws(()=>approvedAlbumIntake({...x,manifest:{...x.manifest,records:[...x.manifest.records].reverse()}}),{code:'MANIFEST_CHANGED'});
 assert.throws(()=>approvedAlbumIntake({...x,scope:{...x.scope,studioId:'studio-b'}}),{code:'ALBUM_SCOPE'});
 x.originals[1].kind='review-preview';
 assert.throws(()=>approvedAlbumIntake(x),{code:'ORIGINAL_UNAVAILABLE'});
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {privateDraftUploadAllowed} from '../workers/application/private-draft-upload-pilot.mjs';

const owner='fixture-owner-immutable-01',team='fixture-team-immutable-02',outsider='fixture-other-immutable-03';
const limits={MAX_UPLOAD_BYTES:'2000000',MAX_IMAGE_DIMENSION:'3000',MAX_IMAGES_PER_INVITATION:'10'};
const prod={APP_ENV:'production',PRIVATE_DRAFT_UPLOAD_PILOT_ENABLED:'true',
 PRIVATE_DRAFT_UPLOAD_PILOT_SUBJECTS:JSON.stringify([owner,team]),...limits};
const actor=id=>({id,emailVerified:true});

test('production requires explicit private pilot, exact verified immutable allowlisted subject and all valid caps',()=>{
 for(const id of [owner,team])assert.equal(privateDraftUploadAllowed(prod,actor(id)),true);
 for(const identity of [null,undefined,{id:owner},{id:owner,emailVerified:false},{id:owner,emailVerified:'true'},
   {id:outsider,emailVerified:true,email:owner},{id:owner.toUpperCase(),emailVerified:true},{id:owner+' ',emailVerified:true}])
  assert.equal(privateDraftUploadAllowed(prod,identity),false);
 for(const key of ['PRIVATE_DRAFT_UPLOAD_PILOT_ENABLED','PRIVATE_DRAFT_UPLOAD_PILOT_SUBJECTS',...Object.keys(limits)]){
  const missing={...prod};delete missing[key];
  assert.equal(privateDraftUploadAllowed(missing,actor(owner)),false,key);
 }
 for(const value of [true,'TRUE','1','false',' true'])assert.equal(privateDraftUploadAllowed({...prod,PRIVATE_DRAFT_UPLOAD_PILOT_ENABLED:value},actor(owner)),false);
 for(const value of ['','null','{}','["*"]','["owner@example.invalid"]','["'+owner+'","'+owner+'"]',
   JSON.stringify([owner,'bad subject']),JSON.stringify([owner,...Array.from({length:16},(_,i)=>'fixture-extra-subject-'+i)]),'not-json'])
  assert.equal(privateDraftUploadAllowed({...prod,PRIVATE_DRAFT_UPLOAD_PILOT_SUBJECTS:value},actor(owner)),false);
 for(const [key,max] of [['MAX_UPLOAD_BYTES',12000000],['MAX_IMAGE_DIMENSION',8192],['MAX_IMAGES_PER_INVITATION',64]]){
  for(const value of ['0','-1','',String(max+1),'1.5','2e1',' 2','02',2,'Infinity'])
   assert.equal(privateDraftUploadAllowed({...prod,[key]:value},actor(owner)),false,key+' '+String(value));
  for(const value of ['1',String(max)])assert.equal(privateDraftUploadAllowed({...prod,[key]:value},actor(owner)),true,key+' '+value);
 }
});
test('existing development and staging route behavior is preserved; invalid environment is denied',()=>{
 for(const APP_ENV of ['development','staging'])assert.equal(privateDraftUploadAllowed({APP_ENV},null),true);
 for(const APP_ENV of [undefined,'Production','test',''])assert.equal(privateDraftUploadAllowed({APP_ENV},actor(owner)),false);
});

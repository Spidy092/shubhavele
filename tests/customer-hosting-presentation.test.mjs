import test from 'node:test';
import assert from 'node:assert/strict';
import {customerHostingPresentation as project} from '../public/app/customer-hosting-presentation.js';
const origin='https://localhost:8787',now=Date.parse('2030-01-01T00:00:00Z'),expiry=now+86400000;
const publicId='00000000-0000-4000-8000-000000000001',path='/i/'+publicId+'/';
const live={state:'live',publicId,publicPath:path,url:path,liveGeneration:1,pending:null,hostingExpiresAt:expiry,qrAvailable:true,entitled:true};
const opts={origin,now};
const absent=state=>({state,publicId:null,publicPath:null,url:null,liveGeneration:0,pending:null});
test('actual canonical live DTO uses only explicit expiry and QR capability; a live update keeps the verified original link',()=>{
 for(const pending of [null,{kind:'live',generation:2}]){
  assert.deepEqual(project({...live,pending},opts),{state:'live',link:origin+path,canCopy:true,canDownloadQr:true,hostingExpiresAt:expiry});
 }
 assert.equal(project({...live,qrAvailable:false},opts).canDownloadQr,false);
 const {hostingExpiresAt,...unknown}=live;
 assert.equal(project(unknown,opts).hostingExpiresAt,null);
});
test('pending withdrawal retains view-only known link, not a fresh copy or QR invitation',()=>{
 assert.deepEqual(project({...live,pending:{kind:'tombstone',generation:2}},opts),{state:'withdrawal-pending',link:origin+path,canCopy:false,canDownloadQr:false,hostingExpiresAt:expiry});
});
test('uncertain prior live response is view-only and does not certify expiry; elapsed old clock cannot advertise it',()=>{
 assert.deepEqual(project(live,{...opts,uncertain:true}),{state:'last-known',link:origin+path,canCopy:false,canDownloadQr:false,hostingExpiresAt:null});
 for(const clock of [expiry,expiry+1])assert.deepEqual(project(live,{...opts,now:clock}),{state:'unavailable',link:null,canCopy:false,canDownloadQr:false,hostingExpiresAt:null});
});
test('nonpublished, withdrawn and expired states do not invent a live URL or QR',()=>{
 for(const state of ['unpublished','expired','not-published']){
  const x=project({...absent(state),qrAvailable:true},opts);
  assert.equal(x.state,state);assert.equal(x.link,null);assert.equal(x.canCopy,false);assert.equal(x.canDownloadQr,false);
  assert.equal(project({...live,state},opts).state,'unavailable');
 }
 assert.equal(project({...absent('expired'),hostingExpiresAt:now-1},opts).hostingExpiresAt,now-1);
});
test('malformed or mismatched canonical path, expiry, pending identity and clock fail unavailable',()=>{
 for(const patch of [{url:'/app/'},{url:'https://evil.invalid'+path},{url:path+'?x=1'},{publicPath:'/i/other/'},{publicId:'invalid'},{liveGeneration:0},{hostingExpiresAt:'2030-01-02'},{hostingExpiresAt:0},{hostingExpiresAt:NaN},{pending:{kind:'tombstone',generation:1}},{pending:{kind:'unknown',generation:2}},{pending:undefined}]){
  assert.deepEqual(project({...live,...patch},opts),{state:'unavailable',link:null,canCopy:false,canDownloadQr:false,hostingExpiresAt:null});
 }
 for(const arg of [{...opts,now:null},{...opts,origin:'https://localhost:8787/'},{...opts,origin:'javascript:alert(1)'}])assert.equal(project(live,arg).state,'unavailable');
});
test('no price, term, grace, refund, alias or renewal inferred from arbitrary untrusted extra fields',()=>{
 const x=project({...live,hostingDays:365,hostingMonths:12,graceDays:15,alias:'new-name',renewalAvailable:true,refund:'confirmed'},opts);
 assert.deepEqual(x,project(live,opts));
});

test('malformed pending receipt remains unavailable on unconfirmed refresh',()=>{
 for(const pending of [undefined,{},[],{kind:'live',generation:1},{kind:'tombstone',generation:0},{kind:'unknown',generation:2}]){
  const invalid={...live,pending};
  assert.equal(project(invalid,opts).state,'unavailable');
  assert.deepEqual(project(invalid,{...opts,uncertain:true}),{state:'unavailable',link:null,canCopy:false,canDownloadQr:false,hostingExpiresAt:null});
 }
 for(const pending of [null,{kind:'live',generation:2},{kind:'tombstone',generation:2}]){
  assert.deepEqual(project({...live,pending},{...opts,uncertain:true}),{state:'last-known',link:origin+path,canCopy:false,canDownloadQr:false,hostingExpiresAt:null});
 }
});

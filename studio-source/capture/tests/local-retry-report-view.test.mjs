import assert from 'node:assert/strict';
import {test} from 'node:test';
import {makeLocalRetryView} from '../fixtures/local-retry-report-view.mjs';

const a={workspace:'synthetic-workspace-a',project:'project-a',event:'event-a'};
const b={workspace:'synthetic-workspace-b',project:'project-b',event:'event-b'};
function report(scope,sequence=1){
 return {scope,kind:'local-retry-only',cursor:sequence,entries:[{
  ...scope,sequence,device:'test-device',function:'test-function',source:'test-source',
  status:'shorter-local',expectedBytes:2000,observedBytes:1000,message:'File is shorter than the saved reference.',
  nextAction:'Reselect the completed file.',path:'synthetic-internal-field',
 }],counts:{'shorter-local':777},fileName:'synthetic-unapproved-field'};
}

test('an operator may see only the current request, including after switching away and back to the same event',()=>{
 const view=makeLocalRetryView();
 assert.equal(view.begin(),null);
 view.select(a);
 const oldA=view.begin();
 view.select(b);
 const oldB=view.begin();
 assert.equal(view.accept(oldA,report(a)),false);
 assert.equal(view.current(),null);
 assert.equal(view.accept(oldB,report(b)),true);
 assert.deepEqual(view.current().scope,b);
 assert.equal(view.current().countOnPage,1);

 // An older A response has the same scope now, but not the current request.
 view.select(a);
 const unusedA=view.begin();
 const latestA=view.begin();
 assert.deepEqual(oldA.scope,latestA.scope);
 assert.equal(view.accept(oldA,report(a)),false);
 assert.equal(view.accept(unusedA,report(a)),false);
 assert.equal(view.current(),null);
 assert.equal(view.accept(latestA,report(b)),false);
 assert.equal(view.accept(latestA,{...report(a),entries:report(b).entries}),false);
 assert.equal(view.accept(latestA,{...report(a),kind:'cloud-inventory'}),false);
 assert.equal(view.accept(latestA,report(a,3)),true);
 const visible=view.current();
 assert.deepEqual(visible,{scope:a,caption:'Local retry checks (this page only)',countOnPage:1,cursor:3,entries:[{
  sequence:3,device:'test-device',function:'test-function',source:'test-source',
  status:'shorter-local',expectedBytes:2000,observedBytes:1000,message:'File is shorter than the saved reference.',
  nextAction:'Reselect the completed file.',
 }]});
 assert.equal(view.accept(latestA,report(a)),false);
 assert.equal(view.current(),visible);
 view.select(null);
 assert.equal(view.current(),null);
 assert.equal(view.begin(),null);
});

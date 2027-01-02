import test from 'node:test';
import assert from 'node:assert/strict';
import {buildExplicitCalendarCommand,validCalendarPlan,validCalendarReview,sameCalendarReviewContext} from '../public/app/customer-ceremony-calendar.js';
const contract='local-frozen-ceremony-calendar-review/v1',invitationId='12345678-1234-4234-8234-123456789abc',revisionId='22345678-1234-4234-8234-123456789abc',snapshotDigest='a'.repeat(64),draftVersion=3;
const fn=(id,enabled,title,date,time,timeZone)=>({id,enabled,title,date,time,timeZone,venue:'Fictional hall'});
const plan={contract,invitationId,revisionId,draftVersion,snapshotDigest,ceremonies:[fn('visible',true,'Fictional function','2030-01-02','09:30','Asia/Kolkata'),fn('hidden',false,'Private function','2030-01-02','10:00','Asia/Kolkata'),fn('date-only',true,'Date only','2030-01-03','','Asia/Kolkata')]};
const selections=[{id:'visible',status:'scheduled',startsAt:'2030-01-02T04:00:00Z'},{id:'date-only',status:'scheduled'}];
test('require explicit visible statuses and explicit well-formed UTC without inventing local conversion',()=>{
 assert.equal(validCalendarPlan(plan,invitationId,draftVersion),true);
 assert.equal(validCalendarPlan(plan,invitationId,draftVersion+1),false);
 assert.equal(validCalendarPlan({...plan,publicUrl:'https://foreign.invalid'},invitationId,draftVersion),false);
 assert.equal(buildExplicitCalendarCommand(plan,'',[]),null);
 assert.equal(buildExplicitCalendarCommand(plan,'scheduled',[]),null);
 assert.equal(buildExplicitCalendarCommand(plan,'scheduled',[...selections,{id:'hidden',status:'scheduled'}]),null);
 assert.equal(buildExplicitCalendarCommand(plan,'scheduled',[{id:'visible',status:'scheduled'},selections[1]]),null);
 assert.equal(buildExplicitCalendarCommand(plan,'scheduled',[{...selections[0],startsAt:'2030-01-02T04:00'},selections[1]]),null);
 assert.equal(buildExplicitCalendarCommand(plan,'scheduled',[selections[0],{...selections[1],startsAt:'2030-01-03T05:00:00Z'}]),null);
 assert.equal(buildExplicitCalendarCommand(plan,'canceled',selections),null);
 assert.deepEqual(buildExplicitCalendarCommand(plan,'canceled',[]),{invitationId,revisionId,draftVersion,eventState:'canceled',functions:[]});
 assert.deepEqual(buildExplicitCalendarCommand(plan,'scheduled',selections),{invitationId,revisionId,draftVersion,eventState:'scheduled',functions:selections});
});
test('exact safe review DTO excludes stale revision, hidden or raw ICS and wrong scope',()=>{
 const review={contract,invitationId,revisionId,draftVersion,snapshotDigest,reviewRef:'b'.repeat(64),asOf:'2027-01-02T00:00:00Z',summary:{eventStatus:'scheduled',heading:'Scheduled',functions:[
  {id:'visible',title:'Fictional function',status:'scheduled',label:'Scheduled',when:'2030-01-02 09:30 (Asia/Kolkata)',venue:'Fictional hall',calendarEntry:true},
  {id:'date-only',title:'Date only',status:'scheduled',label:'Scheduled',when:'2030-01-03 · time to be announced',venue:'Fictional hall',calendarEntry:false}
 ]}};
 assert.equal(validCalendarReview(review,plan),true);
 assert.equal(validCalendarReview({...review,reviewRef:'x'},plan),false);
 assert.equal(validCalendarReview({...review,draftVersion:4},plan),false);
 assert.equal(validCalendarReview({...review,guestUrl:'https://foreign.invalid'},plan),false);
 assert.equal(validCalendarReview({...review,summary:{...review.summary,functions:[review.summary.functions[0]]}},plan),false);
 assert.equal(validCalendarReview({...review,summary:{...review.summary,functions:[{...review.summary.functions[0],ics:'BEGIN:VCALENDAR'},review.summary.functions[1]]}},plan),false);
});

test('held same-version review scope rejects a replaced saved object or changed exact marker',()=>{
 const inv={id:invitationId},marker={contract,invitationId,revisionId,draftVersion,snapshotDigest};
 const ctx={inv,ownerId:'fictional-owner',invitationId,draftVersion,marker,epoch:1,selection:2,ready:true,localCalendarReview:true};
 assert.equal(sameCalendarReviewContext(ctx,{...ctx,marker:{...marker}}),true);
 assert.equal(sameCalendarReviewContext(ctx,{...ctx,inv:{id:invitationId}}),false);
 assert.equal(sameCalendarReviewContext(ctx,{...ctx,marker:{...marker,revisionId:'32345678-1234-4234-8234-123456789abc'}}),false);
 assert.equal(sameCalendarReviewContext(ctx,{...ctx,marker:{...marker,snapshotDigest:'c'.repeat(64)}}),false);
 assert.equal(sameCalendarReviewContext(ctx,{...ctx,marker:null}),false);
 assert.equal(sameCalendarReviewContext(ctx,{...ctx,epoch:2}),false);
});

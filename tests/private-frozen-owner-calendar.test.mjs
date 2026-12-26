import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createStatusSheet,withFunctionStatus,withEventStatus} from '../src/studio/ceremony-lifecycle-proof.mjs';
import {projectPrivateFrozenOwnerCalendar as project} from '../src/studio/private-frozen-owner-calendar.mjs';
const hash=s=>createHash('sha256').update(s).digest('hex');
const invitationId='11111111-1111-4111-8111-111111111111',ownerId='22222222-2222-4222-8222-222222222222',revisionId='33333333-3333-4333-8333-333333333333';
const scope={projectRef:invitationId,revision:4};
const asOf='2030-01-01T00:00:00Z';
const ceremony=(id,extra={})=>({id,enabled:true,title:'Fictional, ceremony; \\ '+ 'ನಮಸ್ಕಾರ '.repeat(12),date:'2030-01-02',time:'09:30',timeZone:'Asia/Kolkata',venue:'Fictional; hall, west\\wing',...extra});
const draft={templateId:'naadu',_versions:{schema:1,template:1,renderer:1},title:'Fictional only',eventDate:'2030-01-02',eventTime:'09:00',ceremonies:[ceremony('scheduled'),ceremony('hidden',{enabled:false}),ceremony('pending'),ceremony('tba'),ceremony('cancelled'),ceremony('postponed'),ceremony('completed'),ceremony('past',{date:'2029-12-31'}),ceremony('no-instant'),ceremony('untitled',{title:''})]};
function sheetFor(inv=draft){
 let s=createStatusSheet(scope,inv,'scheduled');
 for(const id of ['scheduled','hidden','untitled'])s=withFunctionStatus(scope,inv,s,id,'scheduled','2030-01-02T04:00:00Z');
 s=withFunctionStatus(scope,inv,s,'past','scheduled','2029-12-31T04:00:00Z');
 for(const [id,status] of [['tba','tba'],['cancelled','canceled'],['postponed','postponed'],['completed','completed'],['no-instant','scheduled']])s=withFunctionStatus(scope,inv,s,id,status);
 return s;
}
function packet(inv=draft,sheet=sheetFor(inv),observedAt=asOf){
 const snapshotJson=JSON.stringify(inv),scheduleJson=JSON.stringify(sheet);
 return {frozen:{invitationId,ownerId,revisionId,draftVersion:4,snapshotJson},scheduleJson,
 authority:{contract:'private-frozen-owner-calendar/v1',invitationId,ownerId,revisionId,draftVersion:4,snapshotSha256:hash(snapshotJson),scheduleSha256:hash(scheduleJson),observedAt}};
}
test('deterministic folded RFC calendar for only confirmed visible future ceremony',()=>{
 const p=packet(),before=JSON.stringify(p),a=project(p),b=project(p);
 assert.equal(a.state,'ready');assert.deepEqual(a,b);assert.deepEqual(a.entries.map(x=>x.functionId),['scheduled']);assert.equal(JSON.stringify(p),before);
 const {ics}=a.entries[0],lines=ics.split('\r\n');assert.ok(lines.every(line=>Buffer.byteLength(line)<=75));assert.equal(ics.replaceAll('\r\n','').includes('\n'),false);
 const unfolded=ics.replace(/\r\n /g,'');assert.match(unfolded,/BEGIN:VCALENDAR\r\nVERSION:2.0/);
 assert.ok(unfolded.includes('UID:'+invitationId+'.scheduled@shubhavele\r\n'));assert.ok(unfolded.includes('DTSTAMP:20300101T000000Z\r\n'));assert.ok(unfolded.includes('DTSTART:20300102T040000Z\r\n'));
 assert.ok(unfolded.includes('SUMMARY:Fictional\\, ceremony\\; \\\\ '));assert.ok(unfolded.includes('LOCATION:Fictional\\; hall\\, west\\\\wing'));
 for(const forbidden of [ownerId,revisionId,'DTEND:','ATTENDEE:','URL:','ORGANIZER:','METHOD:','09:00'])assert.ok(!unfolded.includes(forbidden));
});
test('empty valid schedules distinguish unavailable invalid receipts',()=>{
 for(const state of ['tba','postponed','canceled','completed'])assert.deepEqual(project(packet(draft,withEventStatus(scope,draft,sheetFor(),state))),{state:'ready',entries:[]});
 assert.deepEqual(project(packet(draft,sheetFor(),'2030-01-02T04:00:00Z')),{state:'ready',entries:[]});
 const p=packet();for(const [k,v] of [['ownerId',revisionId],['revisionId',ownerId],['draftVersion',5],['snapshotSha256','0'.repeat(64)],['scheduleSha256','0'.repeat(64)],['observedAt','2030-02-30T00:00:00Z']])assert.deepEqual(project({...p,authority:{...p.authority,[k]:v}}),{state:'unavailable'});
 assert.deepEqual(project({...p,frozen:{...p.frozen,snapshotJson:p.frozen.snapshotJson+' '}}),{state:'unavailable'});
 assert.deepEqual(project({...p,authority:{...p.authority,get ownerId(){throw Error('getter')}}}),{state:'unavailable'});
});
test('unapproved pins, stale schedule and invalid or guessed local starts fail closed',()=>{
 for(const _versions of [undefined,{schema:1,template:4,renderer:4},{schema:2,template:8,renderer:8},{schema:'1',template:1,renderer:1}])assert.deepEqual(project(packet({...draft,_versions},sheetFor())),{state:'unavailable'});
 assert.deepEqual(project(packet({...draft,ceremonies:draft.ceremonies.map(x=>({...x,venue:'changed'}))},sheetFor())),{state:'unavailable'});
 const bad=sheetFor();bad.functions.find(x=>x.id==='scheduled').startsAt='2030-01-02T09:30:00Z';assert.deepEqual(project(packet(draft,bad)),{state:'unavailable'});
});
test('DST fold requires an explicit trusted chosen UTC and DST gap cannot match',()=>{
 const inv={...draft,ceremonies:[ceremony('fold',{date:'2030-11-03',time:'01:30',timeZone:'America/New_York'})]};
 const s=createStatusSheet(scope,inv,'scheduled');
 assert.deepEqual(project(packet(inv,withFunctionStatus(scope,inv,s,'fold','scheduled'))),{state:'ready',entries:[]});
 for(const [utc,expected] of [['2030-11-03T05:30:00Z','20301103T053000Z'],['2030-11-03T06:30:00Z','20301103T063000Z']])assert.ok(project(packet(inv,withFunctionStatus(scope,inv,s,'fold','scheduled',utc))).entries[0].ics.includes('DTSTART:'+expected));
 const gap={...inv,ceremonies:[ceremony('fold',{date:'2030-03-10',time:'02:30',timeZone:'America/New_York'})]};
 const invalid={...createStatusSheet(scope,gap,'scheduled'),functions:[{id:'fold',status:'scheduled',startsAt:'2030-03-10T07:30:00Z'}]};assert.deepEqual(project(packet(gap,invalid)),{state:'unavailable'});
});

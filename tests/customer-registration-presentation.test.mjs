import test from 'node:test';
import assert from 'node:assert/strict';
import {registrationDraftFeeIllustration as illustrate} from '../public/app/customer-registration-presentation.js';
const l={currency:'INR',precision:2,minTicketMinor:100,maxTicketMinor:100000,maxCapacity:20,quantityLimit:3,feeMinor:125,feePayer:'attendee',feeBasis:'per_ticket'};

test('guest pays per-ticket fee with exact decimal examples',()=>{
 const result=illustrate(l,2500,10);
 assert.match(result,/1 ticket: ticket amount INR 25\.00, platform fee INR 1\.25 paid by guest; guest total INR 26\.25/);
 assert.match(result,/3 tickets: ticket amount INR 75\.00, platform fee INR 3\.75 paid by guest; guest total INR 78\.75/);
 assert.match(result,/not a final price or payment/);
});
test('organizer fee is separate from guest total, charged per registration in illustration',()=>{
 const result=illustrate({...l,feePayer:'organizer',feeBasis:'per_registration'},2500,10);
 assert.match(result,/3 tickets: ticket amount INR 75\.00, platform fee INR 1\.25 paid by organizer; guest total INR 75\.00/);
 assert.doesNotMatch(result,/settlement|revenue|organizer receives/);
});
test('per-registration guest fee is not multiplied',()=>{
 assert.match(illustrate({...l,feeBasis:'per_registration'},2500,10),/3 tickets: ticket amount INR 75\.00, platform fee INR 1\.25 paid by guest; guest total INR 76\.25/);
});
test('organizer per-ticket and zero precision, zero fee, one allowed quantity',()=>{
 assert.match(illustrate({...l,currency:'JPY',precision:0,feePayer:'organizer'},2500,10),/3 tickets: ticket amount JPY 7500, platform fee JPY 375 paid by organizer; guest total JPY 7500/);
 const single=illustrate({...l,quantityLimit:1,feeMinor:0},2500,10);
 assert.match(single,/platform fee INR 0\.00 paid by guest; guest total INR 25\.00/);
 assert.doesNotMatch(single,/tickets:/);
});
test('missing, invalid, out of range or unsafe amounts show no illustration',()=>{
 for(const invalid of [null,0,99,100001,1.5,Infinity])assert.equal(illustrate(l,invalid,10),null);
 for(const invalid of [null,0,2,21,1.5])assert.equal(illustrate(l,2500,invalid),null);
 for(const bad of [{currency:'inr'},{precision:10},{feeMinor:-1},{feeBasis:'flat'},{feePayer:'unknown'}])assert.equal(illustrate({...l,...bad},2500,10),null);
 assert.equal(illustrate({...l,maxTicketMinor:Number.MAX_SAFE_INTEGER},Number.MAX_SAFE_INTEGER,10),null);
});

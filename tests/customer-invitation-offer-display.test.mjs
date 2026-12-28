import test from 'node:test';
import assert from 'node:assert/strict';
import {renderCustomerInvitationOffer as render} from '../tools/rehearsal/customer-invitation-offer-display.mjs';
import {formatPublicOfferAmountPaisa as format} from '../tools/rehearsal/public-invitation-offer-minor-units.mjs';

// Deliberately unrelated fictional amounts, not configured owner prices.
const pointer=Object.freeze({state:'published',offerId:'fixture-display',version:3});
const snapshot=Object.freeze({contract:'public-invitation-offer/v1',state:'published',offerId:pointer.offerId,version:pointer.version,
 currency:'INR',sellingAmountPaisa:185432,referenceAmountPaisa:245678,hostingCalendarMonths:12,
 hostingStartBasis:'first-successful-publication',advertisedTotalTaxInclusive:true});
const unavailable=render(null,null);
const disabled=html=>{
 assert.match(html,/<section aria-label="Invitation offer"><h2>Invitation offer<\/h2>/);
 assert.match(html,/<p>Checkout isn’t enabled here yet\.<\/p><button type="button" disabled>Continue to checkout<\/button><\/section>$/);
 assert.equal((html.match(/<button\b/g)||[]).length,1);
 assert.doesNotMatch(html,/<(?:form|a|input|script)\b|\b(?:href|action|onclick)=/i);
};
const noOtherTerms=html=>assert.doesNotMatch(html,/discount|saving|renewal|tax (?:rate|amount)|GST|%|payment confirmation|provider|merchant|fixture-display/i);

test('visible semantic price labels and crossed-out reference remain separate from exact selling and term',()=>{
 const html=render(snapshot,pointer);disabled(html);noOtherTerms(html);
 assert.ok(html.includes('<dt>Reference price</dt><dd><s>'+format(snapshot.referenceAmountPaisa)+'</s></dd>'));
 assert.ok(html.includes('<dt>Selling price</dt><dd>'+format(snapshot.sellingAmountPaisa)+'</dd>'));
 assert.ok(html.includes('₹2,456.78'));assert.ok(html.includes('₹1,854.32'));
 assert.match(html,/<dt>Hosting term<\/dt><dd>12 calendar months from first successful publication<\/dd>/);
 assert.match(html,/<p>Tax included\.<\/p>/);assert.doesNotMatch(html,/unavailable\. Check again later/);
});

test('explicit null reference (including future publisher-normalized equality) has no crossed-out price',()=>{
 const html=render({...snapshot,referenceAmountPaisa:null},pointer);disabled(html);noOtherTerms(html);
 assert.doesNotMatch(html,/<s>|Reference price|₹2,456\.78/);
 assert.ok(html.includes('<dt>Selling price</dt><dd>'+format(snapshot.sellingAmountPaisa)+'</dd>'));
 assert.match(html,/<p>Tax included\.<\/p>/);
 // Raw equal reference is invalid under the producer contract; display never
 // invents a publisher's normalization or a discount.
 assert.equal(render({...snapshot,referenceAmountPaisa:snapshot.sellingAmountPaisa},pointer),unavailable);
});

test('the supplied next current published revision replaces displayed values without retaining old prices',()=>{
 const nextPointer={...pointer,version:4};
 const next={...snapshot,version:4,sellingAmountPaisa:267891,referenceAmountPaisa:null};
 const first=render(snapshot,pointer),html=render(next,nextPointer);disabled(html);noOtherTerms(html);
 assert.ok(first.includes(format(snapshot.sellingAmountPaisa)));assert.ok(html.includes(format(next.sellingAmountPaisa)));
 assert.ok(html.includes('₹2,678.91'));assert.doesNotMatch(html,/₹1,854\.32|₹2,456\.78|Reference price|<s>/);
 assert.equal(render(snapshot,nextPointer),unavailable);
});

test('missing, withdrawn, stale, malformed or private input clears every advertised value',()=>{
 const cases=[[null,pointer],[snapshot,null],[snapshot,{...pointer,state:'withdrawn'}],
  [{...snapshot,state:'withdrawn'},pointer],[snapshot,{...pointer,version:2}],
  [{...snapshot,state:'private-draft'},pointer],[{...snapshot,privateActor:'private-data-sentinel'},pointer],
  [{...snapshot,sellingAmountPaisa:'185432'},pointer],[{...snapshot,advertisedTotalTaxInclusive:false},pointer],
  [{...snapshot,hostingStartBasis:'payment-confirmation'},pointer]];
 for(const [s,p] of cases){
  const html=render(s,p);assert.equal(html,unavailable);disabled(html);noOtherTerms(html);
  assert.match(html,/<p role="status">Invitation offer unavailable\. Check again later\.<\/p>/);
  assert.doesNotMatch(html,/₹|<dl>|Reference price|Selling price|Hosting term|Tax included|private-data-sentinel/);
 }
});

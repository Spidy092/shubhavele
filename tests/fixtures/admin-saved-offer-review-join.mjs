// Nonshipping test-only composition of existing local selection and passive
// presentation. Never imported by a product entrypoint or mounted as a route.
// The caller passes an actual server-returned local selection for this one
// request, not a browser-supplied receipt, durable read authority or delivery.
import {executeNativePricing} from '../../workers/application/pricing/index.mjs';
import {renderOperatorPricingDetail} from '../../workers/application/operator-pricing.mjs';
import {renderAdminSavedOfferReviewView} from '../../workers/application/admin-saved-offer-review-view.mjs';

const same=(actual,expected,keys)=>keys.every(key=>actual[key]===expected[key]);
const selectedKeys=['offerId','privateRevision','expectedPublicVersion','operationId'];
function confirmedCurrentReceipt(result,command,offer,latest){
 const receipt=result?.receipt,terms=receipt?.terms;
 return latest===true&&command?.action==='publish'&&result?.ok===true&&result.state==='selection-recorded'&&
  receipt&&typeof receipt.replayed==='boolean'&&same(receipt,command,selectedKeys)&&
  receipt.offerId===offer.id&&Number.isSafeInteger(receipt.privateRevision)&&receipt.privateRevision>0&&
  receipt.privateRevision===offer.revision&&offer.state==='private-draft'&&offer.publicDisplay===false&&offer.liveCheckout===false&&
  terms&&terms.currency===offer.currency&&terms.sellingAmountPaisa===offer.amountPaisa&&
  terms.referenceAmountPaisa===offer.referenceAmountPaisa&&terms.hostingCalendarMonths===offer.initialHostingMonths&&
  terms.hostingStartBasis===offer.initialHostingStartBasis&&terms.advertisedTotalTaxInclusive===true&&offer.advertisedTotalTaxInclusive===true;
}
const unavailable=status=>new Response('<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><main><h1>Private pricing review unavailable</h1></main></body></html>',
 {status,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store'}});

// Load the exact private revision from the actual authorized native history.
// A historical result is never displayed as a current recorded selection.
// This is a local mounted composition receipt, not a trusted production read
// carrier: no claim of current permission after response or cross-D1 atomicity.
export async function renderLocalPrivateOfferReview({env,proof,offerId,viewRevision,selection,command}){
 const response=await executeNativePricing(env,proof,{action:'history',offerId,beforeRevision:null});
 if(response.status!==200)return unavailable(response.status===403?403:503);
 const data=await response.json();
 if(data?.state!=='private-draft'||data.checkoutEnabled!==false||
  data.termsDraftEnabled!==true||data.advertisedPriceDraftEnabled!==true||
  typeof data.canEditDrafts!=='boolean'||!Array.isArray(data.offers)||
  !data.offers.length||!data.offers.every(o=>o.id===offerId))return unavailable(503);
 const offer=data.offers.find(o=>o.revision===viewRevision);
 if(!offer)return unavailable(503);
 const latest=offer.revision===data.offers[0].revision;
 const detail=renderOperatorPricingDetail(offer,data.offers,data.nextBeforeRevision,latest,data.canEditDrafts,true,true);
 if(detail.status!==200||!confirmedCurrentReceipt(selection,command,offer,latest))return detail;
 const html=await detail.text(),anchor='</main>';
 if(html.split(anchor).length!==2)return unavailable(503);
 const view=renderAdminSavedOfferReviewView('Draft revision '+offer.revision);
 return new Response(html.replace(anchor,view+anchor),{status:detail.status,headers:detail.headers});
}

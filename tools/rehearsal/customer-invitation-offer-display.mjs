// Isolated Node Customer presentation rehearsal. Calling the projection does
// not establish actual publisher authority, current cache freshness or checkout.
import {projectPublicInvitationOffer} from './public-invitation-offer-projection.mjs';
import {formatPublicOfferAmountPaisa} from './public-invitation-offer-minor-units.mjs';

// An inert fragment with an explicit unavailable checkout control in every
// state. Only formatter-owned money strings and the projected month count enter
// the HTML; no private labels, identifiers, draft terms or raw input are rendered.
const frame=content=>'<section aria-label="Invitation offer"><h2>Invitation offer</h2>'+content+
 '<p>Checkout isn’t enabled here yet.</p><button type="button" disabled>Continue to checkout</button></section>';
const unavailable=frame('<p role="status">Invitation offer unavailable. Check again later.</p>');

/** Render only the already-approved public-safe projection, not a product route.
 * The caller must obtain the actual authorized current published pair separately.
 */
export function renderCustomerInvitationOffer(snapshot,currentPublicOffer){
 const offer=projectPublicInvitationOffer(snapshot,currentPublicOffer);
 if(offer.state!=='available')return unavailable;
 const selling=formatPublicOfferAmountPaisa(offer.sellingAmountPaisa);
 const reference=offer.referenceAmountPaisa===null?null:formatPublicOfferAmountPaisa(offer.referenceAmountPaisa);
 if(selling===null||(offer.referenceAmountPaisa!==null&&reference===null))return unavailable;
 // Explicit visible labels keep the reference distinct even for a user whose
 // assistive technology does not announce strikethrough. No discount inference.
 return frame('<dl>'+(reference===null?'':'<dt>Reference price</dt><dd><s>'+reference+'</s></dd>')+
  '<dt>Selling price</dt><dd>'+selling+'</dd><dt>Hosting term</dt><dd>'+offer.hostingCalendarMonths+
  ' calendar months from first successful publication</dd></dl><p>Tax included.</p>');
}

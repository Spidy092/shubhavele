// Isolated Node rehearsal only: same positive safe-integer minor-unit contract as the public offer projection.
const positive=v=>Number.isSafeInteger(v)&&v>0;
/** Exact en-IN INR display for one positive safe integer minor-unit amount.
 * Presentation only; callers project an approved snapshot before displaying it.
 * Invalid amounts return null rather than a misleading zero or rounded price.
 */
export function formatPublicOfferAmountPaisa(amount){
 if(!positive(amount))return null;
 const paisa=BigInt(amount);
 const rupees=(paisa/100n).toLocaleString('en-IN');
 return `₹${rupees}.${String(paisa%100n).padStart(2,'0')}`;
}

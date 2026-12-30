// Read-only runtime candidate for the public-safe offer contract. Not mounted
// on a product route. The caller must establish authoritative and fresh current
// publication identity; no draft, permission, price publication or payment is
// inferred from the mere existence of a valid pair.
import {projectPublicInvitationOffer} from '../../tools/rehearsal/public-invitation-offer-projection.mjs';

// The internal transport accepts the exact compact serialized DTO, never a
// request-supplied object. The size bound is well above the scalar contract's
// maximum and canonical round-trip rejects duplicate keys, lossy numbers, and
// noncanonical serialization before the reviewed projector sees the data.
function parseCompactDTO(raw){
 if(typeof raw!=='string'||raw.length===0||raw.length>4096)return null;
 try{
  const value=JSON.parse(raw);
  return JSON.stringify(value)===raw?value:null;
 }catch{return null;}
}

/** Return the proposed public response field, unavailable if there is no pair.
 * Only call with freshly read, separately established authoritative public
 * snapshot/pointer JSON; this adapter itself cannot prove provider authority,
 * publication freshness, template mapping, or checkout eligibility.
 */
export function publicInvitationOfferField(snapshotJSON,currentPointerJSON){
 const snapshot=parseCompactDTO(snapshotJSON),pointer=parseCompactDTO(currentPointerJSON);
 return Object.freeze({publicInvitationOffer:projectPublicInvitationOffer(snapshot,pointer)});
}

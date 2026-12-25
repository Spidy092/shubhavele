// Standalone static presentation contract for REQ-103/112.
// Pure display-only projection: the caller supplies fictional, already-reviewed
// display records. No identity, grant, purchase, approval, asset, export or
// delivery operation is performed or authorized by this module.
const fields = ['opt_in','display_name','accent_hex','logo_url','contact'];
const text = (value,name) => {
  if(typeof value!=='string'||!value.trim()||value.length>240) throw new TypeError('Expected explicit display text: '+name);
  return value;
};
const optionalText = (value,name) => value===null ? null : text(value,name);

function displayBrand(value) {
  if(!value || typeof value!=='object' || Array.isArray(value) ||
    !fields.every(key=>Object.hasOwn(value,key)) || Object.keys(value).length!==fields.length ||
    typeof value.opt_in!=='boolean') throw new TypeError('Expected explicit Studio display fields');
  const accent=optionalText(value.accent_hex,'accent_hex');
  if(accent!==null && !/^#[0-9A-Fa-f]{6}$/.test(accent)) throw new TypeError('Expected six-digit display accent');
  return {
    opt_in:value.opt_in,
    display_name:optionalText(value.display_name,'display_name'),
    accent_hex:accent,
    // Opaque display reference only. This module never resolves or fetches it.
    logo_url:optionalText(value.logo_url,'logo_url'),
    // Proposed new display-only field; no existing persistence field implied.
    contact:optionalText(value.contact,'contact'),
  };
}
const sameBrand=(a,b)=>fields.every(key=>a[key]===b[key]);

export function projectFinishedBrandPresentation(input) {
  if(!input || typeof input!=='object' || !['direct','studio'].includes(input.mode) ||
    typeof input.supportedFinishedExport!=='boolean') throw new TypeError('Expected explicit presentation mode and supplied export-support flag');
  const projectRef=text(input.projectRef,'projectRef'), revisionRef=text(input.revisionRef,'revisionRef');
  const payee=text(input.suppliedPayee,'suppliedPayee');
  const display={
    state:'static-presentation-only',
    mode:input.mode,
    projectRef,revisionRef,
    brand:null,
    reviewLabel:'Direct invitation sample — no Studio attribution',
    // A supplied display fact, not a verified receipt or real transaction.
    receiptPayee:payee,
    deliveryPolicy:'One purchased Studio project may deliver the finished invitation to its client.',
    rawSourcePolicy:'No resale or distribution of raw template/source assets.',
    exportLabel:input.supportedFinishedExport
      ? 'A supported finished export is indicated by the fixture. No export action here.'
      : 'No supported finished export indicated by the fixture.',
  };
  // Direct presentation has no Studio attribution, even if a Studio snapshot
  // was accidentally supplied in the input fixture.
  if(input.mode==='direct') return {...display,deliveryPolicy:null};
  const current=displayBrand(input.currentBrand);
  if(current.opt_in) display.brand={...current};
  const supplied=input.approvedAppearance;
  // These are comparisons of *supplied display records*, not review issuance or
  // eligibility checks. A stale/mismatched record cannot label this preview as
  // an exact match, including a same-revision changed logo/contact.
  const matches=supplied && supplied.projectRef===projectRef && supplied.revisionRef===revisionRef &&
    sameBrand(current,displayBrand(supplied.brand));
  display.reviewLabel=matches
    ? 'Supplied fictional approval matches this exact displayed revision.'
    : 'Review needed for this displayed revision; this is a draft preview.';
  return display;
}

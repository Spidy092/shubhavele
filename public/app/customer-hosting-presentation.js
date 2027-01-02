// Descriptive projection of an already scoped owner publication response.
// Never authorizes publication, guest access, QR, renewal or payment.
const publicIdPattern=/^[a-zA-Z0-9_-]{16,96}$/;
const states=new Set(['live','unpublished','expired','not-published']);
const validEpoch=value=>Number.isSafeInteger(value)&&value>0&&value<=8640000000000000;
const empty=(state='unavailable',hostingExpiresAt=null)=>({state,link:null,canCopy:false,canDownloadQr:false,hostingExpiresAt});
function canonicalLink(status,origin){
  if(typeof status.publicId!=='string'||!publicIdPattern.test(status.publicId))return null;
  const path='/i/'+status.publicId+'/';
  // The actual owner endpoint supplies both identical path fields.
  if(status.publicPath!==path||status.url!==path)return null;
  try{
    const base=new URL(origin);
    if(base.origin!==origin||!['https:','http:'].includes(base.protocol))return null;
    return new URL(path,base).href;
  }catch{return null}
}
// Explicit versioned owner readback. The legacy expiry alias remains the
// paid-term end only for this contract; final guest cutoff is separate.
// Validate the server's observed phase against its own timestamp, never a
// browser-local default or derived current grace authorization.
const accessKeys=['contract','paidTermEndsAtMs','guestAccessEndsAtMs','graceDays','phase','observedAtMs'];
function exactGuestAccess(status,legacyExpiry){
  const v=status.hostingGuestAccess;
  if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).sort().join(',')!==accessKeys.slice().sort().join(',')||
    v.contract!=='hosting-guest-access/v1'||!validEpoch(v.paidTermEndsAtMs)||!validEpoch(v.guestAccessEndsAtMs)||
    !validEpoch(v.observedAtMs)||!Number.isSafeInteger(v.graceDays)||v.graceDays<0||v.graceDays>365||
    legacyExpiry!==v.paidTermEndsAtMs||v.guestAccessEndsAtMs!==v.paidTermEndsAtMs+v.graceDays*86400000)return null;
  const expected=v.observedAtMs<v.paidTermEndsAtMs?'active':v.observedAtMs<v.guestAccessEndsAtMs?'grace':'expired';
  if(v.phase!==expected||(status.state==='live'&&v.phase==='expired')||
     (status.state==='expired'&&v.phase!=='expired')||!['live','expired'].includes(status.state))return null;
  return Object.freeze({...v});
}
export function customerHostingPresentation(status,{origin,now,uncertain=false}={}){
  if(!validEpoch(now)||typeof uncertain!=='boolean'||!status||typeof status!=='object'||Array.isArray(status)||!states.has(status.state))return empty();
  const expiry=Object.hasOwn(status,'hostingExpiresAt')?status.hostingExpiresAt:null;
  if(expiry!==null&&!validEpoch(expiry))return empty();
  const modern=Object.hasOwn(status,'hostingGuestAccess');
  const access=modern?exactGuestAccess(status,expiry):null;
  if(modern&&!access)return empty();
  const cutoff=access?access.guestAccessEndsAtMs:expiry;
  // Do not alter the legacy projection shape. Modern metadata is only a
  // descriptive, confirmed server receipt; actionCutoffMs is internal scheduling.
  const addAccess=(view,disclose=true)=>access?{...view,actionCutoffMs:cutoff,...(disclose?{hostingGuestAccess:access}:{})}:view;
  if(status.state!=='live'){
    // A contradictory response must not render a live link or claim an exact state.
    if(status.url!==null||status.publicPath!==null||status.publicId!==null)return empty();
    return addAccess(empty(uncertain?'unavailable':status.state,uncertain?null:expiry),!uncertain);
  }
  const link=canonicalLink(status,origin);
  if(!link||!Number.isSafeInteger(status.liveGeneration)||status.liveGeneration<1)return empty();
  // A previously confirmed response is not a current observation at/after expiry.
  // Do not promote the browser clock to authoritative server expiry state.
  if(cutoff!==null&&cutoff<=now)return empty('unavailable');
  const pending=status.pending;
  if(pending!==null&&(!pending||typeof pending!=='object'||Array.isArray(pending)||!['live','tombstone'].includes(pending.kind)||!Number.isSafeInteger(pending.generation)||pending.generation<=status.liveGeneration))return empty();
  // An invalid prior receipt cannot become last-known merely because a later read failed.
  if(uncertain)return addAccess({...empty('last-known'),link},false);
  if(pending?.kind==='tombstone')return addAccess({...empty('withdrawal-pending',expiry),link});
  return addAccess({state:'live',link,canCopy:true,canDownloadQr:status.qrAvailable===true,hostingExpiresAt:expiry});
}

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
export function customerHostingPresentation(status,{origin,now,uncertain=false}={}){
  if(!validEpoch(now)||typeof uncertain!=='boolean'||!status||typeof status!=='object'||Array.isArray(status)||!states.has(status.state))return empty();
  const expiry=Object.hasOwn(status,'hostingExpiresAt')?status.hostingExpiresAt:null;
  if(expiry!==null&&!validEpoch(expiry))return empty();
  if(status.state!=='live'){
    // A contradictory response must not render a live link or claim an exact state.
    if(status.url!==null||status.publicPath!==null||status.publicId!==null)return empty();
    return empty(uncertain?'unavailable':status.state,uncertain?null:expiry);
  }
  const link=canonicalLink(status,origin);
  if(!link||!Number.isSafeInteger(status.liveGeneration)||status.liveGeneration<1)return empty();
  // A previously confirmed response is not a current observation at/after expiry.
  // Do not promote the browser clock to authoritative server expiry state.
  if(expiry!==null&&expiry<=now)return empty('unavailable');
  const pending=status.pending;
  if(pending!==null&&(!pending||typeof pending!=='object'||Array.isArray(pending)||!['live','tombstone'].includes(pending.kind)||!Number.isSafeInteger(pending.generation)||pending.generation<=status.liveGeneration))return empty();
  // An invalid prior receipt cannot become last-known merely because a later read failed.
  if(uncertain)return {...empty('last-known'),link};
  if(pending?.kind==='tombstone')return {...empty('withdrawal-pending',expiry),link};
  return {state:'live',link,canCopy:true,canDownloadQr:status.qrAvailable===true,hostingExpiresAt:expiry};
}

// Private mock-only projections, intentionally NOT wire-ready tag/API calls.
// No URL, click/visitor ID, IP, UA, names, email, order ID, price or form value.
export const vendors=Object.freeze(['meta_pixel','meta_capi','google_ads']);
export const publicSurface=Object.freeze({
  catalogue_view:['public_landing','public_catalogue'],
  template_view:['public_template'],
  checkout_started:['public_template'],
});
const metaEvent=Object.freeze({catalogue_view:'PageView',template_view:'ViewContent',checkout_started:'InitiateCheckout',purchase_confirmed:'Purchase'});
export const uuid=x=>typeof x==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x);
export const epoch=x=>Number.isSafeInteger(x)&&x>=0;
export const validRevision=x=>Number.isSafeInteger(x)&&x>0;
export const tenantOK=uuid;
export const exact=(value,keys)=>value!==null && typeof value==='object' && Object.keys(value).length===keys.length && keys.every(k=>Object.hasOwn(value,k));
export function allowed(vendor,e,c,notice) {
  if(!c || c.withdrawn!==false || c.tenant!==e.tenant || c.consentRef!==e.consentRef ||
     c.noticeVersion!==notice || c.noticeVersion!==e.noticeVersion || c.consentRevision!==e.consentRevision ||
     !validRevision(c.consentRevision) || !Object.hasOwn(metaEvent,e.name))return false;
  // Ads measurement and personalization are independent. Never translate a
  // generic marketing toggle into permission to send Google ad user data.
  if(vendor==='google_ads')return e.name==='purchase_confirmed' && c.ad_storage===true && c.ad_user_data===true;
  // Separate, explicit vendor disclosure; unknown is denied.
  return (vendor==='meta_pixel'||vendor==='meta_capi') && c.ad_storage===true && c.ad_user_data===true && c.meta_ads===true;
}
export function mockProjection(vendor,e,c,notice) {
  if(!allowed(vendor,e,c,notice) || !uuid(e.eventKey) || !epoch(e.eventTime))return null;
  if(vendor==='meta_pixel')return {provider:'meta_pixel',event:metaEvent[e.name],options:{eventID:e.eventKey}};
  if(vendor==='meta_capi')return {provider:'meta_capi',event_name:metaEvent[e.name],event_id:e.eventKey,event_time:Math.floor(e.eventTime/1000),action_source:'website'};
  const permission=v=>v===true?'granted':'denied';
  return {provider:'google_ads',event:'conversion',action:'verified_purchase',transaction_id:e.eventKey,
    consent:{analytics_storage:permission(c.analytics_storage),ad_storage:'granted',ad_user_data:'granted',ad_personalization:permission(c.ad_personalization)}};
}

// Public Test links resolve only verified captures, never a mutable draft.
import {annualTest} from './annual-razorpay-test.mjs';
import {checkedRevisionDraft} from './pinned-revision.mjs';
import {renderInvitationHtml} from '../shared/invitations.mjs';
import {addHostingCalendarMonthsIst} from './hosting-calendar-term.mjs';

export function siteAnnual(env){
 return env.APP_ENV==='site-test'&&env.RAZORPAY_TEST_OFFER_KEY===annualTest.key;
}
const unavailable=()=>{throw Object.assign(Error('Site Test publication unavailable'),{status:409,code:'site_test_publication_unavailable'})};
const key=id=>'site-test/annual/'+id+'.html';
async function purchases(env,publicId){
 if(!siteAnnual(env))unavailable();
 const {results}=await env.DB.prepare(`SELECT o.id,o.invitation_id,o.revision_id,o.idempotency_key,o.paid_at,
   i.owner_id,i.template_id FROM invitations i JOIN payment_orders o ON o.invitation_id=i.id
   WHERE i.public_id=? AND o.state='paid' AND o.payer_subject=i.owner_id
   AND o.provider='razorpay' AND o.provider_mode='test' AND o.merchant_ref=?
   AND o.amount_paisa=? AND o.currency='INR' AND o.hosting_offer=? AND o.hosting_days IS NULL
   AND o.paid_at>=o.created_at AND EXISTS(SELECT 1 FROM payment_captures c WHERE c.order_id=o.id
     AND c.provider=o.provider AND c.provider_mode=o.provider_mode AND c.merchant_ref=o.merchant_ref
     AND c.amount_paisa=o.amount_paisa AND c.currency=o.currency)
   ORDER BY o.paid_at,o.created_at,o.id`).bind(publicId,env.RAZORPAY_TEST_MERCHANT_REF,annualTest.amountPaisa,annualTest.key).all();
 return results;
}
async function readTerm(env,publicId,body=false){
 const orders=await purchases(env,publicId);
 if(!orders.length)return null;
 const first=orders[0],object=await env.PUBLISHED_HTML[body?'get':'head'](key(publicId));
 if(!object)return null;
 if(object.customMetadata?.purchase!==first.id||object.customMetadata.revision!==first.revision_id||
    first.idempotency_key.startsWith('renew:'))unavailable();
 let expiry=addHostingCalendarMonthsIst(object.uploaded.getTime(),annualTest.months);
 for(let i=1;i<orders.length;i++){
  const order=orders[i];
  if(order.idempotency_key!=='renew:'+orders[i-1].id||order.revision_id!==first.revision_id)unavailable();
  expiry=addHostingCalendarMonthsIst(Math.max(expiry,order.paid_at),annualTest.months);
 }
 const override=await env.PUBLISHED_HTML[body?'get':'head'](key(publicId)+'.current');
 const current=override??object;
 if(current.customMetadata?.purchase!==first.id||!current.customMetadata.revision)unavailable();
 return {object:current,expiry,first,last:orders.at(-1),generation:orders.length,
  original:!override,offline:current.customMetadata.offline==='true',receipts:orders.map(o=>({
   orderId:o.id,paidAt:o.paid_at,renewal:o.idempotency_key.startsWith('renew:')}))};
}
export async function publishSiteTest(env,order){
 if(!siteAnnual(env)||order?.status!=='paid')return;
 const row=await env.DB.prepare('SELECT public_id FROM invitations WHERE id=?').bind(order.invitationId).first();
 if(!row)unavailable();
 const orders=await purchases(env,row.public_id),first=orders[0];
 if(!first||!orders.some(o=>o.id===order.orderId))unavailable();
 if(orders.length===1&&!await env.PUBLISHED_HTML.head(key(row.public_id))){
  const revision=await env.DB.prepare('SELECT snapshot FROM revisions WHERE id=? AND invitation_id=?')
   .bind(first.revision_id,first.invitation_id).first();
  const html=renderInvitationHtml(checkedRevisionDraft(revision.snapshot,first.template_id),{
   mediaUrl:id=>'/i/test/'+row.public_id+'/media/'+id});
  await env.PUBLISHED_HTML.put(key(row.public_id),html,{onlyIf:{etagDoesNotMatch:'*'},
   customMetadata:{purchase:first.id,revision:first.revision_id}});
 }
 if(!await readTerm(env,row.public_id))unavailable();
}
export async function siteStatus(env,row,owner){
 const term=await readTerm(env,row.public_id);
 if(!term)return null;
 if(term.first.owner_id!==owner||term.first.invitation_id!==row.id)unavailable();
 const active=Date.now()<term.expiry&&!term.offline;
 return {state:active?'live':Date.now()>=term.expiry?'expired':'unpublished',
  publicationTag:term.object.etag,receipts:term.receipts,entitled:false,url:null,publicPath:null,pending:null,
  hostingExpiresAt:term.expiry,liveGeneration:term.generation,siteTestPath:active?'/i/test/'+row.public_id+'/':null,
  renewableOrderId:active?term.last.id:null,revisionId:term.first.revision_id};
}
// The first upload is the immutable hosting clock. Replace only the guest copy.
export async function updateGuestCopy(env,row,owner,tag,revisionId){
 const term=await readTerm(env,row.public_id);
 if(!term||term.first.owner_id!==owner||term.first.invitation_id!==row.id||
    term.object.etag!==tag||Date.now()>=term.expiry)unavailable();
 let html='',revision=term.object.customMetadata.revision;
 if(revisionId){
  const current=await env.DB.prepare(`SELECT r.snapshot,i.template_id FROM revisions r JOIN invitations i
   ON i.id=r.invitation_id AND i.draft_version=r.draft_version WHERE r.id=? AND i.id=? AND i.owner_id=?`)
   .bind(revisionId,row.id,owner).first();
  if(!current)unavailable();
  revision=revisionId;
  html=renderInvitationHtml(checkedRevisionDraft(current.snapshot,current.template_id),{
   mediaUrl:id=>'/i/test/'+row.public_id+'/media/'+id});
 }
 // Include a nonce in the bytes so repeated identical content cannot reuse a prior ETag.
 const written=await env.PUBLISHED_HTML.put(key(row.public_id)+'.current',html+'<!-- '+crypto.randomUUID()+' -->',{
  onlyIf:term.original?{etagDoesNotMatch:'*'}:{etagMatches:tag},
  customMetadata:{purchase:term.first.id,revision,offline:String(!revisionId)}});
 if(!written)unavailable();
 return siteStatus(env,row,owner);
}
export async function siteGuest(env,publicId,method,asset){
 const term=await readTerm(env,publicId,!asset);
 if(!term||term.offline||Date.now()>=term.expiry)return new Response(null,{status:404});
 if(asset){
  const image=await env.TEST_MEDIA.get(term.object.customMetadata.revision+'/'+asset);
  if(!image)return new Response(null,{status:404});
  return new Response(method==='HEAD'?null:image.body,{headers:{'Content-Type':image.httpMetadata.contentType}});
 }
 const response=new Response(method==='HEAD'?null:term.object.body,{headers:{
  'Content-Type':'text/html; charset=utf-8',
  'Expires':new Date(term.expiry).toUTCString(),'Cache-Control':'private, no-store',
  'Content-Security-Policy':"default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
 }});
 if(method==='HEAD')return response;
 const actions=await guestActions(env.DB,term.first.invitation_id);
 if(!actions)return response;
 const button='<div style="text-align:center;padding:1rem"><a style="display:inline-block;padding:.8rem 1.4rem;background:#752039;color:white;border-radius:.5rem;font:600 1rem system-ui" href="/i/test/'+publicId+'/responses">'+actions+'</a></div>';
 return new HTMLRewriter().on('main#invitation',{element(el){el.prepend(button,{html:true});}}).transform(response);
}
export const settings=(db,id)=>db.prepare('SELECT version,rsvp,guestbook FROM site_response_settings WHERE invitation_id=?').bind(id).first();

export async function guestActions(db,id){
 const s=await settings(db,id);
 return [s?.rsvp&&'RSVP',s?.guestbook&&'Guestbook'].filter(Boolean).join(' and ');
}

import {responses} from './responses.mjs';
import {renderSVG} from 'uqr';
import {siteOrigin,siteSession} from '../../workers/application/site-test-context.mjs';
import {siteGuest,siteStatus,publishSiteTest,updateGuestCopy} from '../../workers/application/site-test-hosting.mjs';
import {annualTest} from '../../workers/application/annual-razorpay-test.mjs';
import {currentTemplatePins} from '../../workers/application/template-version.mjs';
import {checkedRevisionDraft} from '../../workers/application/pinned-revision.mjs';
import {renderInvitationHtml,getInvitationAssetIds,normalizeInvitation} from '../../workers/shared/invitations.mjs';
import * as payments from '../../workers/application/payments.mjs';

const json=(value,status=200)=>Response.json(value,{status});
const fail=(status,code)=>{throw Object.assign(Error(code),{status,code})};
const absent=()=>fail(404,'not_found');
const uuid='[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
const responseRoute=new RegExp('^/(api/site-test/invitations|i/test)/('+uuid+')/responses$');
const guest=new RegExp('^/i/test/('+uuid+')/(?:media/('+uuid+'))?$');
const invitation=new RegExp('^/api/site-test/invitations/('+uuid+')/(orders|publication|qr)$');
const orderPath=/^\/api\/site-test\/orders\/(shv_[a-f0-9]{32})(?:\/(verify-razorpay|preview))?$/;
const empty={state:'not-published',url:null,entitled:false,publicPath:null,pending:null};
const exact=(x,keys)=>Object.keys(x).sort().join(',')===keys;

async function freeze(env,request,id,owner,version){
 const path=siteOrigin+'/api/invitations/'+id;
 const headers={cookie:request.headers.get('cookie'),'X-Invitation-Context':owner};
 const res=await env.CUSTOMER_APP.fetch(path,{headers,redirect:'manual'});
 if(!res.ok)absent();
 const body=await res.json(),inv=body.invitation??body;
 if(inv.id!==id||!Number.isSafeInteger(inv.version)||String(inv.version)!==version)fail(409,'reviewed_draft_changed');
 let snapshot;
 try{
  const draft=normalizeInvitation(inv.draft,{requireTitle:true,templateId:inv.templateId});
  snapshot=JSON.stringify({...draft,_versions:inv.draft._versions??currentTemplatePins(inv.templateId)});
  const checked=checkedRevisionDraft(snapshot,inv.templateId);
  renderInvitationHtml(checked,{mediaUrl:a=>'/i/test/media/'+a});
 }catch{fail(409,'payment_revision_unavailable')}
 const db=env.DB,now=Date.now();
 await db.batch([
  db.prepare(`INSERT INTO invitations(id,owner_id,public_id,template_id,draft,draft_version,created_at,updated_at)
   VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET draft=excluded.draft,draft_version=excluded.draft_version,
   template_id=excluded.template_id,updated_at=excluded.updated_at
   WHERE invitations.owner_id=excluded.owner_id AND invitations.draft_version<excluded.draft_version`)
   .bind(id,owner,crypto.randomUUID(),inv.templateId,snapshot,inv.version,now,now),
  db.prepare(`INSERT INTO revisions(id,invitation_id,draft_version,snapshot,created_at)
   SELECT ?,id,draft_version,draft,? FROM invitations WHERE id=? AND owner_id=? AND draft_version=? AND draft=?
   ON CONFLICT(invitation_id,draft_version) DO NOTHING`).bind(crypto.randomUUID(),now,id,owner,inv.version,snapshot)
 ]);
 const r=await db.prepare('SELECT id FROM revisions WHERE invitation_id=? AND draft_version=? AND snapshot=?').bind(id,inv.version,snapshot).first();
 if(!r)fail(409,'reviewed_draft_changed');
 for(const asset of getInvitationAssetIds(JSON.parse(snapshot),{enabledOnly:true})){
  if(!new RegExp('^'+uuid+'$').test(asset))fail(409,'invalid_media_reference');
  const image=await env.CUSTOMER_APP.fetch(path+'/uploads/'+asset,{headers,redirect:'manual'});
  const type=image.headers.get('Content-Type')?.split(';')[0];
  if(!image.ok||!['image/jpeg','image/png','image/webp'].includes(type))fail(409,'checkout_media_unavailable');
  await env.TEST_MEDIA.put(r.id+'/'+asset,await image.arrayBuffer(),{httpMetadata:{contentType:type},onlyIf:{etagDoesNotMatch:'*'}});
 }
 return r.id;
}

async function handle(req,bindings,fetcher){
 const url=new URL(req.url),path=url.pathname,method=req.method;
 if(url.origin!==siteOrigin||url.search||!bindings.TEST_DB||!bindings.TEST_HTML||!bindings.TEST_MEDIA)absent();
 const env={...bindings,APP_ORIGIN:siteOrigin,APP_ENV:'site-test',DB:bindings.TEST_DB,PUBLISHED_HTML:bindings.TEST_HTML,
  PAYMENT_TEST_PROVIDER:'razorpay',RAZORPAY_TEST_ENABLED:'true',PAYMENT_PRICE_PAISA:String(annualTest.amountPaisa),
  RAZORPAY_TEST_OFFER_KEY:annualTest.key,TEST_HOSTING_OFFER:JSON.stringify({key:annualTest.key})};
 const route=responseRoute.exec(path);
 if(route)return responses(req,env,route[2],route[1]==='api/site-test/invitations');
 const g=guest.exec(path);
 if(g&&['GET','HEAD'].includes(method))return siteGuest(env,g[1],method,g[2]);
 if(!/^rzp_test_[a-zA-Z0-9]+$/.test(env.RAZORPAY_TEST_KEY_ID)||!env.RAZORPAY_TEST_KEY_SECRET||!env.RAZORPAY_TEST_MERCHANT_REF)fail(503,'test_unavailable');
 if(method==='GET'&&path==='/api/site-test/offer')return json({hostingOffer:annualTest});
 if(!['GET','POST'].includes(method))absent();
 if(method==='POST'&&(req.headers.get('origin')!==siteOrigin||req.headers.get('content-type')?.split(';')[0]!=='application/json'))fail(403,'origin_not_allowed');
 const context=await siteSession(env,req);
 if(!context)fail(403,'verification_required');
 const ownerId=context.ownerId,options={teamTest:context,fetcher};
 let input;
 if(method==='POST'){
  if(Number(req.headers.get('content-length'))>2048)fail(413,'request_too_large');
  try{const text=await req.text();if(text.length>2048)throw Error();input=JSON.parse(text);if(!input||Array.isArray(input)||typeof input!=='object')throw Error()}catch{fail(400,'invalid_json')}
 }
 const m=invitation.exec(path),o=orderPath.exec(path);
 if(m){
  const invitationId=m[1],scope={ownerId,invitationId};
  const row=await env.DB.prepare('SELECT id,public_id FROM invitations WHERE id=? AND owner_id=?').bind(invitationId,ownerId).first();
  if(method==='GET'){
   if(m[2]==='qr'){
    const status=row&&await siteStatus(env,row,ownerId);
    if(!status?.siteTestPath)absent();
    return new Response(renderSVG(siteOrigin+status.siteTestPath,{border:4,ecc:'M'}),{headers:{
     'Content-Type':'image/svg+xml','Content-Disposition':'attachment; filename="invitation-qr.svg"'}});
   }
   if(m[2]==='publication')return json(row&&await siteStatus(env,row,ownerId)||empty);
   return json({order:row?await payments.readInvitationCheckout(env,scope):null});
  }
  if(m[2]==='publication'&&row){
   if(!exact(input,'action,tag')||!['publish','withdraw'].includes(input.action))fail(400,'invalid_publication');
   const current=await siteStatus(env,row,ownerId);
   if(!current||current.publicationTag!==input.tag||current.state==='expired')fail(409,'publication_changed');
   const revision=input.action==='publish'?await freeze(env,req,invitationId,ownerId,req.headers.get('X-Reviewed-Draft-Version')):null;
   return json(await updateGuestCopy(env,row,ownerId,input.tag,revision));
  }
  if(m[2]!=='orders')absent();
  if(exact(input,'customerPhone,resumeOrderId')){
   const order=await payments.resumePaymentOrder(env,{...scope,orderId:input.resumeOrderId},options);
   await publishSiteTest(env,order);
   return json(order);
  }
  if(input.hostingOfferKey!==annualTest.key)fail(409,'hosting_offer_changed');
  let revisionId;
  if(exact(input,'customerPhone,hostingOfferKey,renewalOf')){
   const status=row&&await siteStatus(env,row,ownerId);
   if(!status?.renewableOrderId||input.renewalOf!==status.renewableOrderId)fail(409,'renewal_changed');
   revisionId=status.revisionId;
  }else{
   if(!exact(input,'customerPhone,hostingOfferKey'))fail(400,'invalid_checkout_request');
   revisionId=await freeze(env,req,invitationId,ownerId,req.headers.get('X-Reviewed-Draft-Version'));
  }
  return json(await payments.createPaymentOrder(env,{...scope,revisionId,hostingOfferKey:annualTest.key,renewalOf:input.renewalOf},options));
 }
 if(o){
  const scope={ownerId,orderId:o[1]};
  if(method==='GET'){
   if(o[2]==='verify-razorpay')absent();
   const order=await payments.readPaymentOrder(env,scope);
   if(!o[2])return json(order);
   const r=await env.DB.prepare('SELECT snapshot FROM revisions WHERE id=? AND invitation_id=?').bind(order.revisionId,order.invitationId).first();
   return new Response(renderInvitationHtml(JSON.parse(r.snapshot),{preview:true,mediaUrl:id=>'/api/invitations/'+order.invitationId+'/uploads/'+id}),{headers:{'Content-Type':'text/html; charset=utf-8'}});
  }
  if(o[2]==='preview'||!exact(input,o[2]?'razorpay_order_id,razorpay_payment_id,razorpay_signature':''))fail(400,'invalid_payment_callback');
  const order=o[2]?await payments.verifyRazorpayCheckout(env,{...scope,callback:input},options):await payments.reconcilePaymentOrder(env,scope,options);
  await publishSiteTest(env,order);
  return json(order);
 }
 absent();
}
export async function siteFetch(req,env,fetcher){
 let r;
 try{r=await handle(req,env,fetcher)}catch(e){
  const known=Number.isInteger(e.status)&&e.status>=400&&e.status<=599&&/^[a-zA-Z0-9_]+$/.test(e.code||'');
  r=json({error:known?e.code:'test_unavailable'},known?e.status:503);
 }
 const headers=new Headers(r.headers);
 headers.set('Cache-Control','private, no-store');headers.set('X-Robots-Tag','noindex, nofollow');
 headers.set('Referrer-Policy','no-referrer');headers.set('X-Content-Type-Options','nosniff');
 const forms=responseRoute.test(new URL(req.url).pathname);
 if(forms)headers.set('Referrer-Policy','same-origin');
 headers.set('Content-Security-Policy',forms?"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'":"default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'");
 return new Response(r.body,{status:r.status,headers});
}
export default {fetch(req,env){return siteFetch(req,env,(url,opts)=>fetch(url,opts))}};

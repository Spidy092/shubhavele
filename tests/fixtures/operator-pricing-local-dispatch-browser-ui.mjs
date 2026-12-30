// Test-only UI composition over the already approved authenticated #754 HTTP
// rehearsal and #757 private detail/receipt. Never import into a product route.
import {renderLocalPrivateOfferReview} from './admin-saved-offer-review-join.mjs';
import {renderAdminPricingDispatchFeedbackView} from '../../workers/application/admin-pricing-dispatch-feedback-view.mjs';
const prefix='/__fixture/operator/pricing/';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const keys=['offerId','privateRevision','expectedPublicVersion','operationId'];
const same=(a,b)=>a&&b&&keys.every(k=>a[k]===b[k]);
const selected=(result,cmd)=>result?.ok===true&&result.state==='selection-recorded'&&same(result.receipt,cmd);
const fields=cmd=>['action',...keys].map(k=>'<input type="hidden" name="'+k+'" value="'+esc(cmd[k])+'">').join('');
function form(path,label,cmd){
 return '<form method="post" action="'+prefix+path+'">'+fields(cmd)+'<button type="submit">'+esc(label)+'</button></form>';
}
const paragraph=text=>'<p>'+esc(text)+'</p>';
function statusContent(last){
 if(!last)return paragraph('No local delivery action confirmed.');
 const {kind,status,result,command}=last;
 if(kind==='save'&&status===201&&result?.offer?.state==='private-draft'&&result.offer.publicDisplay===false&&result.offer.liveCheckout===false&&Number.isSafeInteger(result.offer.revision))
  return paragraph('Saved private draft revision '+result.offer.revision+'. Publication is separate.');
 if(kind==='select'&&status===200&&selected(result,command))
  return paragraph('Private review selection recorded. This does not confirm publication.');
 if(kind==='dispatch'){
  const state=command?.action==='publish'?'published':command?.action==='withdraw'?'withdrawn':null;
  const receipt=result?.receipt;
  if(status===200&&result?.ok===true&&receipt&&state&&receipt.state===state&&
   Number.isSafeInteger(receipt.version)&&receipt.version===command.expectedPublicVersion+1){
   if(result.state==='recorded-current')return paragraph('Local '+(state==='published'?'publication':'withdrawal')+' confirmed · version '+receipt.version+'. This is a rehearsal, not a hosted release.');
   if(result.state==='recorded-superseded')return renderAdminPricingDispatchFeedbackView('historical-record');
  }
  // These are already interpreted, non-authoritative local presentation
  // categories, not dispatcher commands or automatic action decisions.
  if(status===503)return renderAdminPricingDispatchFeedbackView('outcome-unconfirmed');
  if(status===403&&result?.error==='pricing_publish_scope_required')
   return renderAdminPricingDispatchFeedbackView('failed-recheck')+paragraph('Action not authorized.');
 }
 if([401,403].includes(status))return paragraph('Action not authorized. No new confirmation.');
 return paragraph('Action not confirmed. Refresh the private review before continuing.');
}
export async function renderLocalPricingInteraction({env,proof,offerId,viewRevision,command,selection,withdraw,previous,last}){
 const detail=await renderLocalPrivateOfferReview({env,proof,offerId,viewRevision,selection,command});
 if(detail.status!==200)return detail;
 let html=await detail.text();
 // Keep actual native private Save form fields and button. Only route its
 // local fixture submission to the already tested #754 test-only adapter.
 const old='action="/admin/pricing/revise"';
 if(html.split(old).length>2)return new Response('Fixture unavailable',{status:503});
 html=html.replace(old,'action="'+prefix+'save"');
 const commandReady=selected(selection,command)&&command?.privateRevision===viewRevision;
 const completed=last?.kind==='dispatch'&&same(last.command,command)&&last.status===200&&last.result?.state==='recorded-current';
 const uncertain=last?.kind==='dispatch'&&same(last.command,command)&&last.status===503;
 let controls='';
 if(command&&!commandReady)controls+=form('select','Record private review selection',command);
 if(commandReady&&!completed)controls+=form('dispatch',uncertain?'Check same local operation':'Publish selected local offer',command);
 if(withdraw)controls+=form('dispatch','Withdraw local offer',withdraw);
 if(previous)controls+=form('dispatch','Check earlier local operation',previous);
 const panel='<section class="panel" aria-label="Local delivery rehearsal"><h2>Local delivery rehearsal only</h2><div role="status" aria-label="Local delivery status">'+statusContent(last)+'</div><p>Private Save and local delivery are separate. No hosted release or customer offer is activated here.</p>'+controls+'</section>';
 if(html.split('</main>').length!==2)return new Response('Fixture unavailable',{status:503});
 return new Response(html.replace('</main>',panel+'</main>'),{status:detail.status,headers:detail.headers});
}

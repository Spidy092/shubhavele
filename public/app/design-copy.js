// Separate unpaid draft copy UI. Availability and mapping are server facts;
// this controller never chooses a compatible design from browser pins/content.
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const intentId=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ref=/^[0-9a-f]{64}$/;
const itemId=/^[A-Za-z0-9_-]{1,80}$/;
const target='classic-ivory';
const keys=(v,fields)=>Boolean(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===fields.slice().sort().join(','));
const version=v=>Number.isSafeInteger(v)&&v>0;
const validId=v=>typeof v==='string'&&uuid.test(v);
// Small synchronous marker shared by both local design workflows. Keep the
// heavy same-draft comparison/controller outside the default import graph.
export function normalizeCustomerTemplateSwitchMarker(v){
 if(v?.contract!=='local-template-draft-switch/v1'||!version(v.sourceVersion)||v.sourceVersion>=Number.MAX_SAFE_INTEGER)return null;
 const base=['contract','sourceVersion','sourceTemplateId','targetTemplateId'];
 if(keys(v,base)&&v.sourceTemplateId==='naadu'&&v.targetTemplateId===target)return Object.freeze({...v});
 if(keys(v,[...base,'switchIntentId'])&&v.sourceTemplateId===target&&v.targetTemplateId==='naadu'&&
   typeof v.switchIntentId==='string'&&intentId.exec(v.switchIntentId)?.[0]===v.switchIntentId)return Object.freeze({...v});
 return null;
}
const fieldNames={title:'Invitation title',description:'Invitation message',celebrants:'Celebrant names',eventDate:'Event date',eventTime:'Event time',venue:'Venue',address:'Address',mapUrl:'Map link',coverImageAssetId:'Cover image',coverImageAlt:'Cover image description'};
const copyFields=['title','description','celebrants','eventDate','eventTime','venue','address'];
const stayFields=['mapUrl','coverImageAssetId','coverImageAlt'];
const sectionNames={text:'Custom text',image:'Custom image','text-image':'Custom text and image',schedule:'Schedule',story:'Our story','dress-code':'Dress code',travel:'Travel and directions',gallery:'Photo gallery',note:'A note to guests'};
const copyTypes=['text','schedule','story','dress-code','travel','note'];
const fieldList=(v,allowed)=>Array.isArray(v)&&v.length<=allowed.length&&new Set(v).size===v.length&&v.every(f=>allowed.includes(f));
const sectionList=(v,allowed)=>Array.isArray(v)&&v.length<=32&&v.every(s=>keys(s,['id','type','enabled'])&&typeof s.id==='string'&&itemId.test(s.id)&&allowed.includes(s.type)&&typeof s.enabled==='boolean')&&new Set(v.map(s=>s.id)).size===v.length;
const ceremonyList=v=>Array.isArray(v)&&v.length<=32&&v.every(c=>keys(c,['id','enabled'])&&typeof c.id==='string'&&itemId.test(c.id)&&typeof c.enabled==='boolean')&&new Set(v.map(c=>c.id)).size===v.length;
const paidSource='paid-current-saved-draft';
const offerKind=v=>v?.targetTemplateId===target&&version(v.sourceVersion)?
 keys(v,['targetTemplateId','sourceVersion'])?'unpaid':keys(v,['targetTemplateId','sourceVersion','sourceKind'])&&v.sourceKind===paidSource?paidSource:null:null;
const knownOffer=v=>Boolean(offerKind(v));
const offerCurrent=c=>knownOffer(c?.offer)&&c.offer.sourceVersion===c.sourceVersion;
const sameOffer=(a,b)=>offerKind(a)===offerKind(b)&&a?.sourceVersion===b?.sourceVersion&&a?.targetTemplateId===b?.targetTemplateId;
const knownContext=c=>Boolean(c&&typeof c.ownerId==='string'&&c.ownerId&&validId(c.sourceId)&&version(c.sourceVersion));
const sameContext=(a,b)=>knownContext(a)&&knownContext(b)&&a.ownerId===b.ownerId&&a.sourceId===b.sourceId&&a.sourceVersion===b.sourceVersion&&a.inv===b.inv&&a.epoch===b.epoch&&a.selection===b.selection&&!b.blocked&&sameOffer(a.offer,b.offer);
function validPlan(v,c){
 const paid=offerKind(c.offer)===paidSource;
 if(!keys(v,['sourceId','sourceVersion','sourceTemplateId','targetTemplateId','targetPins','planRef','willCopy','staysInOriginal',...(paid?['sourceKind']:[])])||paid&&v.sourceKind!==paidSource||
    v.sourceId!==c.sourceId||v.sourceVersion!==c.sourceVersion||v.sourceTemplateId!=='naadu'||v.targetTemplateId!==target||
    !keys(v.targetPins,['schema','template','renderer'])||v.targetPins.schema!==1||v.targetPins.template!==1||v.targetPins.renderer!==1||
    typeof v.planRef!=='string'||!ref.test(v.planRef))return false;
 const w=v.willCopy,s=v.staysInOriginal;
 if(!(keys(w,['fields','sections'])&&keys(s,['fields','sections','ceremonies'])&&
    fieldList(w.fields,copyFields)&&fieldList(s.fields,stayFields)&&sectionList(w.sections,copyTypes)&&
    sectionList(s.sections,Object.keys(sectionNames))&&ceremonyList(s.ceremonies)&&
    w.sections.length+s.sections.length<=32&&!w.sections.some(item=>s.sections.some(other=>other.id===item.id))))return false;
 // The server supplies the exact IDs; current saved row order is used only
 // for recognizable display numbering, never to infer what can be copied.
 const draft=c.inv.draft,sections=draft.sections,ceremonies=draft.ceremonies;
 if(paid){
   if(!Array.isArray(sections)||!Array.isArray(ceremonies)||![...copyFields,...stayFields].every(f=>typeof draft[f]==='string')||sections.some(x=>!x||typeof x.imageAssetId!=='string'||typeof x.imageAlt!=='string'||!Array.isArray(x.images)))return false;
   const textOnly=x=>copyTypes.includes(x.type)&&!x.imageAssetId&&!x.imageAlt&&!x.images.length;
   const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
   const section=x=>({id:x.id,type:x.type,enabled:x.enabled}),ceremony=x=>({id:x.id,enabled:x.enabled});
   return eq(w.fields,copyFields.filter(f=>draft[f]!==''))&&eq(s.fields,stayFields.filter(f=>draft[f]!==''))&&
     eq(w.sections.map(section),sections.filter(textOnly).map(section))&&eq(s.sections.map(section),sections.filter(x=>!textOnly(x)).map(section))&&eq(s.ceremonies.map(ceremony),ceremonies.map(ceremony));
 }
 return Array.isArray(sections)&&Array.isArray(ceremonies)&&
    [...w.sections,...s.sections].every(item=>sections.some(row=>row.id===item.id))&&
    s.ceremonies.every(item=>ceremonies.some(row=>row.id===item.id));
}
const pendingKind=v=>Object.hasOwn(v??{},'sourceKind')?v.sourceKind===paidSource?paidSource:null:'unpaid';
const validPending=(v,c)=>Boolean(pendingKind(v))&&keys(v,['sourceId','sourceVersion','targetTemplateId','planRef','copyIntentId',...(pendingKind(v)===paidSource?['sourceKind']:[])])&&v.sourceId===c.sourceId&&version(v.sourceVersion)&&v.targetTemplateId===target&&typeof v.planRef==='string'&&ref.test(v.planRef)&&typeof v.copyIntentId==='string'&&intentId.test(v.copyIntentId);
const compatiblePending=(v,c)=>validPending(v,c)&&offerCurrent(c)&&pendingKind(v)===offerKind(c.offer)&&(pendingKind(v)!==paidSource||v.sourceVersion===c.sourceVersion);
const copyPath=(c,kind=offerKind(c.offer))=>'/api/invitations/'+encodeURIComponent(c.sourceId)+'/design-copy'+(kind===paidSource?'/paid-source':'');
const scopedHeaders=c=>({'x-invitation-context':encodeURIComponent(c.ownerId)});
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
const identical=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const validReceipt=(v,c)=>keys(v,['invitationId','version','replayed'])&&validId(v.invitationId)&&v.invitationId!==c.sourceId&&v.version===1&&typeof v.replayed==='boolean';

export function createDesignCopyController({doc=document,readContext,api,openInvitation,makeIntent=()=>crypto.randomUUID()}){
 const by=id=>doc.getElementById(id);
 const panel=by('design-copy-panel'),review=by('design-copy-review'),planPanel=by('design-copy-plan'),will=by('design-copy-will'),stays=by('design-copy-stays'),confirm=by('design-copy-confirm'),cancel=by('design-copy-cancel'),retry=by('design-copy-retry'),open=by('design-copy-open'),status=by('design-copy-status'),heading=by('design-copy-plan-heading');
 // A cached older app shell runs this static script but has no copy feature.
 if(![panel,review,planPanel,will,stays,confirm,cancel,retry,open,status,heading].every(Boolean))return Object.freeze({render(){}});
 const show=(node,yes)=>{node.hidden=!yes;};
 const text=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
 const storageKey=c=>'shv:design-copy-intent:v1:'+encodeURIComponent(c.ownerId)+':'+c.sourceId;
 const sourceKey=c=>storageKey(c);
 const receipts=new Map(),memory=new Map();
 let plan=null,planContext=null,checking=null,submitting=null,feedback=null;
 const message=(c,value)=>{feedback={key:sourceKey(c),value};};
 const readPending=c=>{
   const key=storageKey(c);
   if(memory.has(key))return {value:memory.get(key)};
   try {
     const raw=doc.defaultView.sessionStorage.getItem(key);
     if(raw===null)return {};
     const data=JSON.parse(raw);
     return validPending(data,c)?{value:data}:{invalid:true};
   } catch {return knownOffer(c.offer)?{invalid:true}:{};}
 };
 const persist=(c,value)=>{
   const key=storageKey(c);
   try{doc.defaultView.sessionStorage.setItem(key,JSON.stringify(value));}
   catch{return false;}
   memory.set(key,value);return true;
 };
 const clearPending=c=>{
   const key=storageKey(c);memory.delete(key);
   try{doc.defaultView.sessionStorage.removeItem(key);}catch{/* residual intent can only replay the same request */}
 };
 const current=c=>sameContext(c,readContext())&&offerCurrent(readContext());
 const matchingSource=c=>{const next=readContext();return knownContext(next)&&next.ownerId===c.ownerId&&next.sourceId===c.sourceId;};
 const abandonPlan=()=>{plan=null;planContext=null;will.replaceChildren();stays.replaceChildren();};
 const describe=(group,list,c)=>{
   const rows=[];
   for(const f of group.fields)rows.push(fieldNames[f]);
   group.sections.forEach(s=>rows.push('Section '+(c.inv.draft.sections.findIndex(row=>row.id===s.id)+1)+': '+sectionNames[s.type]+(s.enabled?'':' (hidden)')));
   (group.ceremonies||[]).forEach(item=>rows.push('Ceremony programme entry '+(c.inv.draft.ceremonies.findIndex(row=>row.id===item.id)+1)+(item.enabled?'':' (hidden)')));
   if(!rows.length)rows.push('None listed.');
   list.replaceChildren(...rows.map(label=>{const li=doc.createElement('li');li.textContent=label;return li;}));
 };
 const stayHere=(prior,dest)=>{
   if(doc.activeElement===prior||doc.activeElement===doc.body)dest.focus({preventScroll:true});
 };
 function render(){
   const c=readContext();
   if(!knownContext(c)){
     abandonPlan();show(panel,false);return;
   }
   if(plan&&(!sameContext(planContext,c)||!offerCurrent(c)))abandonPlan();
   const pending=readPending(c),receipt=receipts.get(sourceKey(c)),eligible=offerCurrent(c),paid=offerKind(c.offer)===paidSource;
   const retryCompatible=Boolean(pending.value&&compatiblePending(pending.value,c));
   const relevant=eligible||knownOffer(c.offer)||Boolean(pending.value||pending.invalid||receipt);
   if(!relevant){abandonPlan();show(panel,false);return;}
   show(panel,true);
   const checkingHere=checking&&sameContext(checking.context,c);
   const submittingHere=submitting&&sourceKey(submitting.context)===sourceKey(c);
   const busy=Boolean(checking||submitting);
   const showPlan=Boolean(plan&&!pending.value&&!pending.invalid&&!receipt&&!c.blocked&&eligible);
   show(planPanel,showPlan);
   show(review,eligible&&!pending.value&&!pending.invalid&&!receipt&&!showPlan&&!checkingHere);
   review.disabled=Boolean(c.blocked||busy);
   text(review,paid?'Review copying this paid invitation':'Review a new design copy');
   show(cancel,Boolean((showPlan||checkingHere)&&!submittingHere));cancel.disabled=false;
   confirm.disabled=Boolean(!showPlan||c.blocked||busy);
   show(retry,Boolean(retryCompatible&&!receipt&&!submittingHere));retry.disabled=Boolean(c.blocked||busy);
   show(open,Boolean(receipt));open.disabled=Boolean(c.blocked||busy);
   panel.setAttribute('aria-busy',String(Boolean(checkingHere||submittingHere)));
   let note=feedback?.key===sourceKey(c)?feedback.value:'';
   if(receipt)note='Your new unpaid draft was created. The original is unchanged. Nothing has been published or charged.';
   else if(pending.invalid)note='A previous copy reference is unavailable. Refresh My Invitations before trying again.';
   else if(submittingHere)note='Creating the separate unpaid draft. Keep this tab open.';
   else if(pending.value&&!retryCompatible)note='The original is unchanged. A previous copy may already be in My Invitations. Refresh the invitation list; a new attempt is unavailable.';
   else if(pending.value)note=note||'The previous copy request is unconfirmed. Check the same attempt before creating another draft.';
   else if(c.blocked)note='Finish saving or resolving changes before reviewing a new copy.';
   else if(!eligible)note='Use Reload selected draft to check a new copy of the current saved version.';
   else if(checkingHere)note='Checking what will carry over to the separate draft…';
   else if(showPlan)note=note||(paid?'Review the current private saved draft. The paid original and its published invitation, links and hosting remain unchanged; the new draft is unpaid.':'Review these details before creating a separate unpaid draft.');
   else if(!note)note=paid?'Copy the current private saved draft into a new unpaid draft. This does not change the paid original, links or hosting, or copy payment or approval.':'Keep this invitation and review what would carry over to Classic Ivory.';
   text(status,note);
 }
 async function verifyPaidSource(c){
   const session=await api('/api/auth/get-session?disableCookieCache=true');
   if(!current(c)||session?.user?.id!==c.ownerId||session.user.emailVerified!==true)return false;
   const detail=await api('/api/invitations/'+encodeURIComponent(c.sourceId),{headers:scopedHeaders(c)});
   return current(c)&&detail?.id===c.sourceId&&detail.version===c.sourceVersion&&sameOffer(detail.designCopy,c.offer)&&identical(detail.draft,c.inv.draft);
 }
 async function check(){
   const c=readContext();
   if(!knownContext(c)||!offerCurrent(c)||c.blocked||checking||submitting||readPending(c).value||readPending(c).invalid||receipts.has(sourceKey(c)))return;
   abandonPlan();feedback=null;const attempt={context:c};checking=attempt;render();
   try{
     if(offerKind(c.offer)===paidSource&&!await verifyPaidSource(c)){if(checking===attempt&&current(c))message(c,'The current saved paid source could not be confirmed. Reload the selected invitation.');return;}
     if(checking!==attempt||!current(c))return;
     const result=await api(copyPath(c)+'?draftVersion='+c.sourceVersion+'&targetTemplateId='+target,offerKind(c.offer)===paidSource?{headers:scopedHeaders(c)}:undefined);
     if(checking!==attempt||!current(c))return;
     if(!validPlan(result,c)){message(c,'The copy details could not be confirmed. Check again before creating a draft.');return;}
     plan=result;planContext=c;describe(result.willCopy,will,c);describe(result.staysInOriginal,stays,c);
   }catch{if(checking===attempt&&current(c))message(c,'A compatible copy is unavailable. Your original draft is unchanged. Reload the selected draft before checking again.');}
   finally{if(checking===attempt){checking=null;render();if(plan&&current(c))stayHere(review,heading);}}
 }
 function cancelReview(){
   const c=readContext();if(!knownContext(c)||submitting)return;
   if(checking&&sourceKey(checking.context)===sourceKey(c))checking=null;
   abandonPlan();message(c,'Review cancelled. Your original draft is unchanged.');render();stayHere(cancel,review);
 }
 async function send(c,pending,freshPaid=false){
   if(!knownContext(c)||!offerCurrent(c)||c.blocked||!compatiblePending(pending,c)||submitting||checking)return;
   const attempt={context:c,pending};submitting=attempt;feedback=null;abandonPlan();render();
   try{
     if(pendingKind(pending)===paidSource){
       if(!await verifyPaidSource(c)){if(current(c))message(c,freshPaid?'The current saved paid source could not be confirmed. Nothing was sent.':'The earlier copy remains unconfirmed. Reload the same paid source before checking again.');return;}
       if(submitting!==attempt||!current(c))return;
       if(freshPaid&&!persist(c,pending)){message(c,'Could not keep a safe retry reference in this tab. Nothing was sent.');return;}
     }
     const result=await api(copyPath(c,pendingKind(pending)),{method:'POST',...(pendingKind(pending)===paidSource?{headers:scopedHeaders(c)}:{}),json:{
       draftVersion:pending.sourceVersion,targetTemplateId:pending.targetTemplateId,planRef:pending.planRef,copyIntentId:pending.copyIntentId,
       expectedOwnerId:c.ownerId,reviewed:true}});
     if(submitting!==attempt||!current(c)||!matchingSource(c))return;
     if(!validReceipt(result,c)){message(c,'The copy could not be confirmed. Check this same attempt before creating another draft.');return;}
     receipts.set(sourceKey(c),result);clearPending(c);
   }catch{
     if(submitting===attempt&&matchingSource(c))message(c,'The copy could not be confirmed. The original is unchanged. Check this same attempt before trying another copy.');
   }finally{
     if(submitting===attempt){submitting=null;render();if(current(c))stayHere(confirm,receipts.has(sourceKey(c))?open:retry);}
   }
 }
 function approve(){
   const c=readContext();
   if(!plan||!sameContext(planContext,c)||!current(c)||submitting||checking||readPending(c).value||readPending(c).invalid)return;
   let id;try{id=makeIntent();}catch{}
   if(typeof id!=='string'||!intentId.test(id)){message(c,'Could not create a safe retry reference. Nothing was sent.');render();return;}
   const value={sourceId:c.sourceId,sourceVersion:c.sourceVersion,targetTemplateId:target,planRef:plan.planRef,copyIntentId:id,...(offerKind(c.offer)===paidSource?{sourceKind:paidSource}:{})};
   if(offerKind(c.offer)===paidSource){void send(c,value,true);return;}
   if(!persist(c,value)){message(c,'Could not keep a safe retry reference in this tab. Nothing was sent.');render();return;}
   void send(c,value);
 }
 function retryCopy(){
   const c=readContext();if(!knownContext(c)||!offerCurrent(c)||c.blocked)return;
   const pending=readPending(c).value;if(pending&&compatiblePending(pending,c))void send(c,pending);
 }
 review.addEventListener('click',()=>void check());
 cancel.addEventListener('click',cancelReview);
 confirm.addEventListener('click',approve);
 retry.addEventListener('click',retryCopy);
 open.addEventListener('click',()=>{
   const c=readContext();if(!knownContext(c)||c.blocked)return;
   const receipt=receipts.get(sourceKey(c));if(receipt&&validReceipt(receipt,c))void openInvitation(receipt.invitationId);
 });
 return Object.freeze({render});
}

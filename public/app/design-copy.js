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
const fieldNames={title:'Invitation title',description:'Invitation message',celebrants:'Celebrant names',eventDate:'Event date',eventTime:'Event time',venue:'Venue',address:'Address',mapUrl:'Map link',coverImageAssetId:'Cover image',coverImageAlt:'Cover image description'};
const copyFields=['title','description','celebrants','eventDate','eventTime','venue','address'];
const stayFields=['mapUrl','coverImageAssetId','coverImageAlt'];
const sectionNames={text:'Custom text',image:'Custom image','text-image':'Custom text and image',schedule:'Schedule',story:'Our story','dress-code':'Dress code',travel:'Travel and directions',gallery:'Photo gallery',note:'A note to guests'};
const copyTypes=['text','schedule','story','dress-code','travel','note'];
const fieldList=(v,allowed)=>Array.isArray(v)&&v.length<=allowed.length&&new Set(v).size===v.length&&v.every(f=>allowed.includes(f));
const sectionList=(v,allowed)=>Array.isArray(v)&&v.length<=32&&v.every(s=>keys(s,['id','type','enabled'])&&typeof s.id==='string'&&itemId.test(s.id)&&allowed.includes(s.type)&&typeof s.enabled==='boolean')&&new Set(v.map(s=>s.id)).size===v.length;
const ceremonyList=v=>Array.isArray(v)&&v.length<=32&&v.every(c=>keys(c,['id','enabled'])&&typeof c.id==='string'&&itemId.test(c.id)&&typeof c.enabled==='boolean')&&new Set(v.map(c=>c.id)).size===v.length;
const knownOffer=v=>keys(v,['targetTemplateId','sourceVersion'])&&v.targetTemplateId===target&&version(v.sourceVersion);
const offerCurrent=c=>knownOffer(c?.offer)&&c.offer.sourceVersion===c.sourceVersion;
const knownContext=c=>Boolean(c&&typeof c.ownerId==='string'&&c.ownerId&&validId(c.sourceId)&&version(c.sourceVersion));
const sameContext=(a,b)=>knownContext(a)&&knownContext(b)&&a.ownerId===b.ownerId&&a.sourceId===b.sourceId&&a.sourceVersion===b.sourceVersion&&a.inv===b.inv&&a.epoch===b.epoch&&a.selection===b.selection&&!b.blocked;
function validPlan(v,c){
 if(!keys(v,['sourceId','sourceVersion','sourceTemplateId','targetTemplateId','targetPins','planRef','willCopy','staysInOriginal'])||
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
 const sections=c.inv.draft.sections,ceremonies=c.inv.draft.ceremonies;
 return Array.isArray(sections)&&Array.isArray(ceremonies)&&
    [...w.sections,...s.sections].every(item=>sections.some(row=>row.id===item.id))&&
    s.ceremonies.every(item=>ceremonies.some(row=>row.id===item.id));
}
const validPending=(v,c)=>keys(v,['sourceId','sourceVersion','targetTemplateId','planRef','copyIntentId'])&&v.sourceId===c.sourceId&&version(v.sourceVersion)&&v.targetTemplateId===target&&typeof v.planRef==='string'&&ref.test(v.planRef)&&typeof v.copyIntentId==='string'&&intentId.test(v.copyIntentId);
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
   const pending=readPending(c),receipt=receipts.get(sourceKey(c)),eligible=offerCurrent(c);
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
   show(cancel,Boolean((showPlan||checkingHere)&&!submittingHere));cancel.disabled=false;
   confirm.disabled=Boolean(!showPlan||c.blocked||busy);
   show(retry,Boolean(pending.value&&!receipt&&eligible&&!submittingHere));retry.disabled=Boolean(c.blocked||busy);
   show(open,Boolean(receipt));open.disabled=Boolean(c.blocked||busy);
   panel.setAttribute('aria-busy',String(Boolean(checkingHere||submittingHere)));
   let note=feedback?.key===sourceKey(c)?feedback.value:'';
   if(receipt)note='Your new unpaid draft was created. The original is unchanged. Nothing has been published or charged.';
   else if(pending.invalid)note='A previous copy reference is unavailable. Refresh My Invitations before trying again.';
   else if(submittingHere)note='Creating the separate unpaid draft. Keep this tab open.';
   else if(pending.value&&!eligible)note='The original is unchanged. A previous copy may already be in My Invitations. Refresh the invitation list; a new attempt is unavailable.';
   else if(pending.value)note=note||'The previous copy request is unconfirmed. Check the same attempt before creating another draft.';
   else if(c.blocked)note='Finish saving or resolving changes before reviewing a new copy.';
   else if(!eligible)note='Use Reload selected draft to check a new copy of the current saved version.';
   else if(checkingHere)note='Checking what will carry over to the separate draft…';
   else if(showPlan)note=note||'Review these details before creating a separate unpaid draft.';
   else if(!note)note='Keep this invitation and review what would carry over to Classic Ivory.';
   text(status,note);
 }
 async function check(){
   const c=readContext();
   if(!knownContext(c)||!offerCurrent(c)||c.blocked||checking||submitting||readPending(c).value||readPending(c).invalid||receipts.has(sourceKey(c)))return;
   abandonPlan();feedback=null;const attempt={context:c};checking=attempt;render();
   try{
     const result=await api('/api/invitations/'+encodeURIComponent(c.sourceId)+'/design-copy?draftVersion='+c.sourceVersion+'&targetTemplateId='+target);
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
 async function send(c,pending){
   if(!knownContext(c)||!offerCurrent(c)||c.blocked||!validPending(pending,c)||submitting||checking)return;
   const attempt={context:c,pending};submitting=attempt;feedback=null;abandonPlan();render();
   try{
     const result=await api('/api/invitations/'+encodeURIComponent(c.sourceId)+'/design-copy',{method:'POST',json:{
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
   const value={sourceId:c.sourceId,sourceVersion:c.sourceVersion,targetTemplateId:target,planRef:plan.planRef,copyIntentId:id};
   if(!persist(c,value)){message(c,'Could not keep a safe retry reference in this tab. Nothing was sent.');render();return;}
   void send(c,value);
 }
 function retryCopy(){
   const c=readContext();if(!knownContext(c)||!offerCurrent(c)||c.blocked)return;
   const pending=readPending(c).value;if(pending)void send(c,pending);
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

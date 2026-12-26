// Private named organizer drafts only. No enabled registration, guest lists,
// ceremony association, seller approval, checkout or payment.
const byId=id=>document.getElementById(id);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const nn=n=>Number.isSafeInteger(n)&&n>=0;
const pos=n=>nn(n)&&n>0;
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x);
const ref=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const nameValid=(name,limit=Number.MAX_SAFE_INTEGER)=>typeof name==='string'&&name.trim()===name&&name.length>0&&name.length<=limit&&name.isWellFormed()&&!/[\u0000-\u001f\u007f]/.test(name);
const limitKeys=['currency','precision','minTicketMinor','maxTicketMinor','maxCapacity','quantityLimit','feeMinor','feePayer','feeBasis','reservationTtlMs','maxDeadlineHorizonMs','nameLimit','maxEvents','allowDuplicateNames'];
const moneyShape=x=>typeof x.currency==='string'&&/^[A-Z]{3}$/.test(x.currency)&&nn(x.precision)&&x.precision<=9&&nn(x.feeMinor)&&['attendee','organizer'].includes(x.feePayer)&&['per_ticket','per_registration'].includes(x.feeBasis);
const validLimits=x=>exact(x,limitKeys)&&moneyShape(x)&&pos(x.minTicketMinor)&&pos(x.maxTicketMinor)&&x.minTicketMinor<=x.maxTicketMinor&&pos(x.maxCapacity)&&pos(x.quantityLimit)&&x.quantityLimit<=x.maxCapacity&&pos(x.reservationTtlMs)&&pos(x.maxDeadlineHorizonMs)&&pos(x.nameLimit)&&pos(x.maxEvents)&&typeof x.allowDuplicateNames==='boolean';
const capKeys=['available','state','registrationEnabled','configRef','limits'];
const sameLimits=(a,b)=>Boolean(a&&b&&limitKeys.every(k=>a[k]===b[k]));
const matchesPolicy=(d,l)=>Boolean(d&&l&&['currency','precision','feeMinor','feePayer','feeBasis','quantityLimit','reservationTtlMs'].every(k=>d[k]===l[k])&&d.ticketMinor>=l.minTicketMinor&&d.ticketMinor<=l.maxTicketMinor&&d.capacity>=l.quantityLimit&&d.capacity<=l.maxCapacity);
const validCap=x=>exact(x,capKeys)&&x.available===true&&x.state==='draft-disabled'&&x.registrationEnabled===false&&ref(x.configRef)&&validLimits(x.limits);
const validDescriptor=x=>exact(x,['registrationId','name','nameVersion','draftVersion'])&&uuid(x.registrationId)&&nameValid(x.name)&&pos(x.nameVersion)&&nn(x.draftVersion);
function validList(x){
 if(!exact(x,[...capKeys,'registrations'])||!validCap(Object.fromEntries(capKeys.map(k=>[k,x[k]])))||!Array.isArray(x.registrations)||!x.registrations.every(validDescriptor))return false;
 return new Set(x.registrations.map(r=>r.registrationId)).size===x.registrations.length;
}
const epoch=x=>nn(x)&&x<=8640000000000000;
function validDraft(x){
 return exact(x,['version','state','configRef','currency','precision','ticketMinor','feeMinor','feePayer','feeBasis','capacity','quantityLimit','reservationTtlMs','registrationDeadlineMs','createdAt'])&&
  pos(x.version)&&x.state==='draft-disabled'&&ref(x.configRef)&&moneyShape(x)&&pos(x.ticketMinor)&&pos(x.capacity)&&pos(x.quantityLimit)&&x.quantityLimit<=x.capacity&&pos(x.reservationTtlMs)&&epoch(x.registrationDeadlineMs)&&epoch(x.createdAt);
}
function validDetail(x,id){
 return exact(x,[...capKeys,'eventKey','version','draft'])&&validCap(Object.fromEntries(capKeys.map(k=>[k,x[k]])))&&x.eventKey===id&&nn(x.version)&&
  (x.version===0?x.draft===null:validDraft(x.draft)&&x.draft.version===x.version&&(x.draft.configRef!==x.configRef||matchesPolicy(x.draft,x.limits)));
}
const receiptValid=x=>exact(x,['registrationId','nameVersion','draftVersion'])&&uuid(x.registrationId)&&x.nameVersion===1&&x.draftVersion===0;
const createdValid=(x,n)=>exact(x,['registrationId','name','nameVersion','draftVersion','replayed'])&&uuid(x.registrationId)&&x.name===n&&x.nameVersion===1&&x.draftVersion===0&&typeof x.replayed==='boolean';
const same=(a,b)=>Boolean(a&&b&&a.inv===b.inv&&a.ownerId===b.ownerId&&a.invitationId===b.invitationId&&a.selection===b.selection);
const ownerKey=c=>c?JSON.stringify([c.ownerId,c.invitationId]):null;
const storageKey=c=>'shubhavele-registration-create-v1:'+encodeURIComponent(c.ownerId)+':'+encodeURIComponent(c.invitationId);
const base=c=>'/api/invitations/'+encodeURIComponent(c.invitationId)+'/registration-drafts';
const detailPath=(c,id)=>'/api/invitations/'+encodeURIComponent(c.invitationId)+'/registration-draft/'+encodeURIComponent(id);
const fmt=(n,p)=>{const s=String(n).padStart(p+1,'0');return p?s.slice(0,-p)+'.'+s.slice(-p):s;};
const amount=(text,p)=>{
 if(typeof text!=='string'||text.length>32||!(p?new RegExp('^[0-9]+(?:\\.[0-9]{1,'+p+'})?$'):/^[0-9]+$/).test(text))return null;
 const [whole,fraction='']=text.split('.'),v=BigInt(whole)*10n**BigInt(p)+BigInt(fraction.padEnd(p,'0')||'0');
 return v<=BigInt(Number.MAX_SAFE_INTEGER)?Number(v):null;
};
const capacity=text=>typeof text==='string'&&/^[0-9]{1,16}$/.test(text)&&pos(Number(text))?Number(text):null;
function utcValue(text){
 if(typeof text!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?$/.test(text))return null;
 const ms=Date.parse(text+'Z');if(!epoch(ms))return null;
 // Date.parse may normalize impossible dates; reject any changed date/time.
 const parts=text.split('T'),iso=new Date(ms).toISOString();
 return iso.slice(0,16)===parts[0]+'T'+parts[1].slice(0,5)&&
  (parts[1].length<8||iso.slice(17,19)===parts[1].slice(6,8))?ms:null;
}
function utcText(ms){
 if(!epoch(ms))return '';
 const iso=new Date(ms).toISOString();return /^\d{4}-/.test(iso)?iso.slice(0,-1).replace(/:00\.000$/,'').replace(/\.000$/,''):'';
}
const fee=x=>x.currency+' '+fmt(x.feeMinor,x.precision)+' '+(x.feeBasis==='per_ticket'?'per ticket':'per registration')+' · paid by '+x.feePayer;
const blankTerms=()=>({ticket:'',capacity:'',deadline:''});
const inputsFrom=d=>d?{ticket:fmt(d.ticketMinor,d.precision),capacity:String(d.capacity),deadline:utcText(d.registrationDeadlineMs)}:blankTerms();
const matching=(a,b)=>a.ticket===b.ticket&&a.capacity===b.capacity&&a.deadline===b.deadline;
const matchesDraft=(a,d)=>d?amount(a.ticket,d.precision)===d.ticketMinor&&capacity(a.capacity)===d.capacity&&utcValue(a.deadline)===d.registrationDeadlineMs:matching(a,blankTerms());
function duration(ms){
 let n=BigInt(ms),labels=[];
 for(const [unit,size] of [['day',86400000n],['hour',3600000n],['minute',60000n],['second',1000n],['ms',1n]]){
  const q=n/size;n%=size;if(q)labels.push(q.toString()+' '+unit+(unit!=='ms'&&q!==1n?'s':''));
 }
 return labels.join(' ');
}
function node(tag,text='',cls=''){const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;}
const hide=(e,v=true)=>{e.hidden=v;};
const waitMs=10000;
const denied=e=>[401,403,404].includes(e?.status)||e?.data?.error==='registration_draft_account_changed';

export function createCustomerRegistrationDraftController({readContext,api,confirmLeave=message=>window.confirm(message)}){
 const panel=byId('customer-registration-panel'),open=byId('registration-drafts-open'),content=byId('registration-drafts-content'),status=byId('registration-drafts-status'),
  list=byId('registration-drafts-list'),createName=byId('registration-name-create'),create=byId('registration-create'),retryCreate=byId('registration-retry-create'),
  checkCreate=byId('registration-check-create'),openConfirmed=byId('registration-open-confirmed'),limitText=byId('registration-list-limits'),
  detail=byId('registration-detail'),heading=byId('registration-detail-heading'),nameEdit=byId('registration-name-edit'),rename=byId('registration-name-save'),
  price=byId('registration-price'),priceLabel=byId('registration-price-label'),capInput=byId('registration-capacity'),deadline=byId('registration-deadline'),
  save=byId('registration-terms-save'),fees=byId('registration-fees'),termsLimits=byId('registration-terms-limits'),savedTerms=byId('registration-saved-terms'),
  check=byId('registration-check'),discard=byId('registration-discard');
 if(![panel,open,content,status,list,createName,create,retryCreate,checkCreate,openConfirmed,limitText,detail,heading,nameEdit,rename,price,priceLabel,capInput,deadline,save,fees,termsLimits,savedTerms,check,discard].every(Boolean))return null;
 let ctx=null,shown=false,cap=null,rows=[],selected=null,record=null,newName='',editingName='',editingTerms=blankTerms(),pendingMemory=null,receiptId=null,
  loading=false,mutating=false,needsCheck=false,conflict=false,suppressed=false,scopeStale=false,message='',seq=0;
 // Only the opaque same-tab in-flight lease survives navigation, never values.
 const leases=new Map();
 const lease=()=>leases.has(ownerKey(ctx));
 function currentContext(){const c=readContext();return c&&validCap(c.marker)?c:null;}
 const fresh=()=>{const c=currentContext();return c&&c.ready&&same(c,ctx)&&c.epoch===ctx.epoch&&!suppressed?c:null;};
 const pendingId=c=>{try{const id=sessionStorage.getItem(storageKey(c));return uuid(id)?id:null;}catch{return null;}};
 function storeIntent(c,id){try{const key=storageKey(c);if(sessionStorage.getItem(key)!==null)return false;sessionStorage.setItem(key,id);return sessionStorage.getItem(key)===id;}catch{return false;}}
 function clearIntent(c,id){try{const key=storageKey(c);if(sessionStorage.getItem(key)!==id)return false;sessionStorage.removeItem(key);return sessionStorage.getItem(key)===null;}catch{return false;}}
 const nameDirty=()=>Boolean(selected&&editingName!==selected.name);
 const termsDirty=()=>Boolean(selected&&record&&!matchesDraft(editingTerms,record.draft));
 const unsaved=()=>nameDirty()||termsDirty()||Boolean(newName&&!pendingMemory);
 const pending=()=>unsaved()||mutating||lease()||Boolean(ctx&&pendingId(ctx));
 function clearDetail(){selected=null;record=null;editingName='';editingTerms=blankTerms();conflict=false;}
 function reset(){seq++;shown=false;cap=null;rows=[];clearDetail();newName='';pendingMemory=null;receiptId=null;loading=false;mutating=false;needsCheck=false;suppressed=false;scopeStale=false;message='';}
 function wipe(){list.replaceChildren();createName.value='';nameEdit.value='';price.value='';capInput.value='';deadline.value='';status.textContent='';heading.textContent='';fees.textContent='';termsLimits.textContent='';savedTerms.textContent='';limitText.textContent='';hide(content);hide(detail);hide(panel);}
 function reconcileContext(){
  const c=currentContext();
  if(!c){reset();ctx=null;wipe();return null;}
  if(!same(c,ctx)){reset();ctx=c;}
  else if(c.epoch!==ctx.epoch||c.marker.configRef!==ctx.marker.configRef||!c.ready){
   if(c.epoch!==ctx.epoch||c.marker.configRef!==ctx.marker.configRef||ctx.ready){seq++;loading=false;mutating=false;if(shown){scopeStale=true;needsCheck=true;message='Check current registration drafts again before editing. Any staged values are kept only in this tab.';}}
   ctx=c;
  }else ctx=c;
  if(!c.ready){wipe();return null;}
  return c;
 }
 const canWrite=()=>Boolean(fresh()&&shown&&cap&&!loading&&!mutating&&!lease()&&!needsCheck&&!conflict);
 const currentNameValid=n=>Boolean(cap&&nameValid(n,cap.limits.nameLimit));
 function duplicate(n,id=null){return Boolean(cap&&!cap.limits.allowDuplicateNames&&rows.some(r=>r.registrationId!==id&&r.name===n));}
 function termsPayload(){
  if(!record)return null;const l=record.limits,t=amount(editingTerms.ticket,l.precision),c=capacity(editingTerms.capacity),d=utcValue(editingTerms.deadline),now=Date.now();
  if(!pos(t)||t<l.minTicketMinor||t>l.maxTicketMinor||!pos(c)||c<l.quantityLimit||c>l.maxCapacity||!epoch(d)||d<=now||d-now>l.maxDeadlineHorizonMs)return null;
  return {ticketMinor:t,capacity:c,registrationDeadlineMs:d};
 }
 function updateControls(){
  const c=fresh(),p=c&&pendingId(c),can=canWrite(),l=cap?.limits;
  hide(open,suppressed);open.disabled=loading||mutating;open.textContent=shown?'Refresh registration drafts':'Show registration drafts';
  hide(content,!shown||suppressed||scopeStale);hide(detail,!selected||!shown||suppressed||scopeStale||!record);
  hide(checkCreate,!p||suppressed);checkCreate.disabled=loading||mutating;
  hide(retryCreate,!p||pendingMemory?.intent!==p||suppressed);retryCreate.disabled=loading||mutating||lease();
  hide(openConfirmed,!receiptId||suppressed);openConfirmed.disabled=loading||mutating;
  createName.disabled=!can||Boolean(p)||!l||rows.length>=l.maxEvents;
  create.disabled=createName.disabled||!currentNameValid(newName)||duplicate(newName);
  nameEdit.disabled=!can||!record;rename.disabled=!can||!record||!nameDirty()||!currentNameValid(editingName)||duplicate(editingName,selected?.registrationId);
  price.disabled=capInput.disabled=deadline.disabled=!can||!record;
  save.disabled=!can||!record||!termsDirty()||!termsPayload();
  check.disabled=loading||mutating;
  hide(discard,!conflict);discard.disabled=loading||mutating||lease();
  status.textContent=message;
 }
 function draw(){
  const c=reconcileContext();if(!c)return;
  hide(panel,false);list.replaceChildren();
  if(!suppressed&&!scopeStale&&shown&&cap){
   const l=cap.limits;limitText.textContent=rows.length+' saved draft'+(rows.length===1?'':'s')+' · up to '+l.maxEvents+' · names up to '+l.nameLimit+' characters. '+(l.allowDuplicateNames?'Duplicate names are allowed.':'Names must be distinct.');
   if(!rows.length)list.append(node('li','No registration drafts yet.','studio-small'));
   for(const [i,r] of rows.entries()){
    const li=node('li'),b=node('button',r.name,'studio-button');b.type='button';b.setAttribute('aria-label','Open '+r.name+' · draft '+(i+1));b.dataset.registrationDraft='true';
    b.setAttribute('aria-current',String(r.registrationId===selected?.registrationId));b.disabled=mutating||loading;
    b.addEventListener('click',()=>void openRow(r.registrationId));li.append(b,node('p','Draft '+(i+1)+' · '+(r.draftVersion?'Saved terms v'+r.draftVersion:'Terms not saved')+' · Registration disabled','studio-small'));list.append(li);
   }
  }else limitText.textContent='';
  createName.value=scopeStale?'':newName;
  if(cap?.limits.nameLimit<=2147483647)createName.maxLength=cap.limits.nameLimit;else createName.removeAttribute('maxlength');
  if(selected&&record&&!suppressed&&!scopeStale){
   heading.textContent=selected.name;nameEdit.value=editingName;if(record.limits.nameLimit<=2147483647)nameEdit.maxLength=record.limits.nameLimit;else nameEdit.removeAttribute('maxlength');
   price.value=editingTerms.ticket;capInput.value=editingTerms.capacity;deadline.value=editingTerms.deadline;
   const l=record.limits;priceLabel.textContent='Ticket price ('+l.currency+')';
   termsLimits.textContent='Ticket '+l.currency+' '+fmt(l.minTicketMinor,l.precision)+' to '+fmt(l.maxTicketMinor,l.precision)+'. Capacity '+l.quantityLimit+' to '+l.maxCapacity+'. Per-registration quantity limit '+l.quantityLimit+'. Deadline must be in the future within the configured '+duration(l.maxDeadlineHorizonMs)+' horizon (UTC).';
   fees.textContent='Configured platform fee: '+fee(l)+'. Registration disabled; no payment is taken.';
   savedTerms.textContent=record.draft?'Saved terms v'+record.version+': '+record.draft.currency+' '+fmt(record.draft.ticketMinor,record.draft.precision)+' · capacity '+record.draft.capacity+' · deadline '+new Date(record.draft.registrationDeadlineMs).toISOString()+' (UTC) · fee '+fee(record.draft)+(record.draft.configRef!==record.configRef?' · Current configuration has changed. Review before saving.':''):'No terms saved yet.';
   if(record.draft&&(record.draft.currency!==l.currency||record.draft.precision!==l.precision)) {needsCheck=true;message='The saved currency or precision changed. This draft cannot be edited until the configured policy is reconciled.';}
  }else{heading.textContent='';nameEdit.value='';price.value='';capInput.value='';deadline.value='';fees.textContent='';termsLimits.textContent='';savedTerms.textContent='';}
  updateControls();
 }
 const sameRequest=(c,token)=>Boolean(fresh()&&same(c,ctx)&&c.epoch===ctx.epoch&&seq===token);
 function deny(){reset();suppressed=true;message='Registration drafts are unavailable for this account. Reopen the invitation to check access.';draw();}
 function stopForLeave(){
  if(mutating){message='Wait for the registration draft request to finish.';updateControls();return false;}
  if(!pending())return true;
  return confirmLeave('Leave these private registration drafts? Unsaved names or terms will be discarded. An unconfirmed request may already be saved.');
 }
 function leaveSnapshot(){return [ctx?.ownerId,ctx?.invitationId,ctx?.selection,ctx?.epoch,seq,newName,editingName,JSON.stringify(editingTerms),ctx?pendingId(ctx):null,lease(),mutating];}
 const approvals=new WeakMap();
 function prepareLeave(){if(!stopForLeave())return false;const token={};approvals.set(token,leaveSnapshot());return token;}
 function guardNavigation(token){const previous=token&&approvals.get(token);if(token)approvals.delete(token);return previous&&JSON.stringify(previous)===JSON.stringify(leaveSnapshot())?true:stopForLeave();}
 function readTimed(path){
  let timer;return Promise.race([api(path),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Registration read wait elapsed')),waitMs);})]).finally(()=>clearTimeout(timer));
 }
 function refreshRequired(text){needsCheck=true;message=text;draw();}
 function capture(){return {selected,record,name:editingName,terms:{...editingTerms},dirtyName:nameDirty(),dirtyTerms:termsDirty(),cap};}
 // Fresh list + selected terms revalidation. Do not silently overwrite staged
 // edits with another version or reinterpret amounts under a changed policy.
 async function readList({target=null,reconcile=false}={}){
  const c=fresh();if(!c||loading||mutating)return;
  const before=capture(),id=target??(reconcile?selected?.registrationId:null),token=++seq;shown=true;loading=true;message='Checking registration drafts…';draw();
  try{
   const v=await readTimed(base(c));if(!sameRequest(c,token))return;if(!validList(v))throw Error('Invalid registration list');
   let row=id?v.registrations.find(r=>r.registrationId===id):null,result=null;
   if(id&&row){result=await readTimed(detailPath(c,id));if(!sameRequest(c,token))return;if(!validDetail(result,id)||result.version<row.draftVersion)throw Error('Invalid registration draft');}
   cap=Object.fromEntries(capKeys.map(k=>[k,v[k]]));rows=v.registrations;scopeStale=false;
   if(row&&result){
    selected={...row,draftVersion:result.version};rows=rows.map(r=>r.registrationId===id?selected:r);record=result;
    let nameConflict=false,termsConflict=false;
    if(reconcile&&before.selected?.registrationId===id&&before.dirtyName&&before.name!==selected.name){
     editingName=before.name;nameConflict=before.selected.nameVersion!==selected.nameVersion||before.cap?.configRef!==cap.configRef;
    }else editingName=selected.name;
    const currentTerms=inputsFrom(record.draft);
    if(reconcile&&before.selected?.registrationId===id&&before.dirtyTerms&&!matchesDraft(before.terms,record.draft)){
     editingTerms=before.terms;termsConflict=before.record?.version!==record.version||before.record?.configRef!==record.configRef;
    }else editingTerms=currentTerms;
    conflict=nameConflict||termsConflict;needsCheck=record.configRef!==cap.configRef||!sameLimits(record.limits,cap.limits);
    message=conflict?'Saved registration changed. Your staged edits remain here. Discard staged changes to use the current saved version.':needsCheck?'Registration configuration changed while checking. Check again before editing.':'Current disabled draft loaded.';
   }else{clearDetail();needsCheck=false;message=id?'That confirmed draft is not in the current list. Check again; no new draft was started.':'Current private registration drafts loaded.';}
   if(lease())message+=' An earlier request is still pending; no new change can be sent.';
  }catch(e){if(!sameRequest(c,token))return;if(denied(e)){deny();return;}needsCheck=true;message='Could not check registration drafts. Refresh or check again before editing.';}
  finally{if(sameRequest(c,token)){loading=false;draw();}}
 }
 async function openRow(id){
  if(!fresh()||loading||mutating||!rows.some(r=>r.registrationId===id))return;
  if(selected?.registrationId===id){if(needsCheck)await readList({reconcile:true});return;}
  if((nameDirty()||termsDirty())&&!confirmLeave('Open another named draft and discard unsaved changes?'))return;
  clearDetail();needsCheck=false;await readList({target:id});
 }
 // The UI wait is bounded, not the actual operation. Keep one opaque lease
 // for this owner's invitation until the original fetch settles.
 async function mutate(path,body,success,failure,onTimeout){
  const c=fresh();if(!c||mutating||loading||lease())return;
  const key=ownerKey(c),entry={},token=++seq;leases.set(key,entry);mutating=true;message='Saving disabled registration draft…';draw();
  const timer=setTimeout(()=>{onTimeout?.();if(sameRequest(c,token)){mutating=false;needsCheck=true;message='Could not confirm the change yet. Check the current result or leave. The earlier request is still pending.';draw();}},waitMs);
  try{const v=await api(path,{method:'POST',json:body});if(sameRequest(c,token))success(v,c);}
  catch(e){if(sameRequest(c,token)){if(denied(e))deny();else failure(e,c);}}
  finally{
   clearTimeout(timer);if(leases.get(key)===entry)leases.delete(key);
   if(sameRequest(c,token)){mutating=false;draw();}
   else{const now=currentContext();if(now&&ownerKey(now)===key&&!suppressed){seq++;loading=false;mutating=false;needsCheck=true;message='The earlier request settled. Explicitly check the current registration drafts or original create receipt.';draw();}}
  }
 }
 function acceptCreate(id,c,intent){
  if(!clearIntent(c,intent)){message='The original draft is confirmed, but its retry reference could not be cleared. Check the original receipt again before creating another.';receiptId=id;needsCheck=true;return;}
  pendingMemory=null;newName='';receiptId=id;needsCheck=true;message='A new disabled registration draft is confirmed. Open that draft or refresh the list.';
 }
 async function sendCreate(retry=false){
  const c=fresh(),stored=c&&pendingId(c);if(!c||loading||mutating||lease())return;
  if(!retry){
   if(!canWrite()||stored||!currentNameValid(newName)||duplicate(newName)||rows.length>=cap.limits.maxEvents)return;
   const id=crypto.randomUUID();if(!storeIntent(c,id)){message='Could not keep the opaque retry reference. No registration draft was started.';draw();return;}
   pendingMemory={intent:id,name:newName,configRef:cap.configRef,sent:false,ambiguous:false};
  }else if(!pendingMemory||pendingMemory.intent!==stored)return;
  const p=pendingMemory,first=!retry&&!p.sent;p.sent=true;
  await mutate(base(c),{name:p.name,configRef:p.configRef,createIntentId:p.intent,expectedOwnerId:c.ownerId},(v,now)=>{
   if(!createdValid(v,p.name)||pendingId(now)!==p.intent)throw Error('Unconfirmed registration create');
   acceptCreate(v.registrationId,now,p.intent);
  },(error,now)=>{
   const e=error?.data,known=exact(e,['error','noWrite','createIntentId'])&&e.noWrite===true&&e.createIntentId===p.intent&&
    (error.status===400&&e.error==='invalid_registration_name'||error.status===409&&['registration_draft_configuration_changed','registration_name_duplicate','registration_name_capacity_unavailable'].includes(e.error));
   if(first&&!p.ambiguous&&pendingMemory===p&&pendingId(now)===p.intent&&known&&clearIntent(now,p.intent)){
    pendingMemory=null;needsCheck=e.error!=='invalid_registration_name';
    message='This request did not create a draft. '+(e.error==='invalid_registration_name'?'Correct the name and try again.':'Refresh registration drafts and review the current limits before trying again.');
   }else{p.ambiguous=true;needsCheck=true;message='Could not confirm creation. Check the original receipt or explicitly retry the same name and reference.';}
  },()=>{p.ambiguous=true;});
 }
 async function readReceipt(){
  const c=fresh(),intent=c&&pendingId(c);if(!c||!intent||loading||mutating)return;
  const token=++seq;loading=true;message='Checking the original create receipt…';draw();
  try{const v=await readTimed(base(c)+'/receipt?createIntentId='+encodeURIComponent(intent));if(!sameRequest(c,token))return;
   if(!receiptValid(v)||pendingId(c)!==intent)throw Error('Invalid receipt');acceptCreate(v.registrationId,c,intent);
  }catch(e){
   if(!sameRequest(c,token))return;
   if([401,403].includes(e?.status)||e?.data?.error==='registration_draft_account_changed'){deny();return;}
   needsCheck=true;message='The original create receipt is not confirmed. This does not prove no draft was created. Check again'+(pendingMemory?' or retry the same original name and reference.':'; the original name is not saved in this tab.');
  }finally{if(sameRequest(c,token)){loading=false;draw();}}
 }
 async function renameCurrent(){
  const c=fresh(),r=selected;if(!c||!r||!canWrite()||!record||!nameDirty()||!currentNameValid(editingName)||duplicate(editingName,r.registrationId))return;
  const name=editingName,body={name,expectedNameVersion:r.nameVersion,configRef:cap.configRef,expectedOwnerId:c.ownerId};
  await mutate(base(c)+'/'+encodeURIComponent(r.registrationId)+'/name',body,v=>{
   if(!validDescriptor(v)||v.registrationId!==r.registrationId||v.name!==name||v.nameVersion!==r.nameVersion+1||v.draftVersion<record.version)throw Error('Unconfirmed rename');
   selected=v;rows=rows.map(x=>x.registrationId===v.registrationId?v:x);editingName=v.name;needsCheck=v.draftVersion!==record.version;message=needsCheck?'Name saved. Terms changed; check before editing.':'Name saved. Registration remains disabled.';
  },()=>{needsCheck=true;message='Could not confirm the name change. Check current saved data before retrying.';});
 }
 async function saveCurrent(){
  const c=fresh(),r=selected,d=record,terms=termsPayload();if(!c||!r||!d||!canWrite()||!termsDirty()||!terms)return;
  const body={...terms,expectedVersion:d.version,configRef:d.configRef,expectedOwnerId:c.ownerId};
  await mutate(detailPath(c,r.registrationId),body,v=>{
   if(!validDetail(v,r.registrationId)||v.version!==d.version+1||v.configRef!==body.configRef||!sameLimits(v.limits,d.limits)||v.draft.ticketMinor!==body.ticketMinor||v.draft.capacity!==body.capacity||v.draft.registrationDeadlineMs!==body.registrationDeadlineMs||v.draft.configRef!==body.configRef)throw Error('Unconfirmed draft save');
   record=v;selected={...r,draftVersion:v.version};rows=rows.map(x=>x.registrationId===r.registrationId?selected:x);editingTerms=inputsFrom(v.draft);message='Terms saved. Registration remains disabled.';
  },()=>{needsCheck=true;message='Could not confirm saved terms. Check current saved data before retrying.';});
 }
 open.addEventListener('click',()=>void readList({reconcile:Boolean(selected)}));
 createName.addEventListener('input',()=>{if(!canWrite())return;newName=createName.value;updateControls();});
 create.addEventListener('click',()=>void sendCreate());retryCreate.addEventListener('click',()=>void sendCreate(true));
 checkCreate.addEventListener('click',()=>void readReceipt());openConfirmed.addEventListener('click',()=>{if((nameDirty()||termsDirty())&&!confirmLeave('Open the confirmed draft and discard unsaved name or terms?'))return;const id=receiptId;clearDetail();void readList({target:id});});
 nameEdit.addEventListener('input',()=>{if(!canWrite())return;editingName=nameEdit.value;updateControls();});
 price.addEventListener('input',()=>{if(!canWrite())return;editingTerms.ticket=price.value;updateControls();});
 capInput.addEventListener('input',()=>{if(!canWrite())return;editingTerms.capacity=capInput.value;updateControls();});
 deadline.addEventListener('input',()=>{if(!canWrite())return;editingTerms.deadline=deadline.value;updateControls();});
 rename.addEventListener('click',()=>void renameCurrent());save.addEventListener('click',()=>void saveCurrent());
 check.addEventListener('click',()=>void readList({reconcile:true}));
 discard.addEventListener('click',()=>{if(!fresh()||!conflict||lease()||!confirmLeave('Discard staged name and terms and use the current saved versions?'))return;editingName=selected.name;editingTerms=inputsFrom(record.draft);conflict=false;message='Current saved registration draft loaded.';draw();});
 return {render:draw,prepareLeave,guardNavigation,hasPending:pending};
}

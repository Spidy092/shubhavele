// Ordinary support page, using existing same-origin session and receipt APIs.
// No account creation, new authority, local persistence or background write.
// Keep this entry's bindings module-scoped when the entire project is checked.
export {};

const get=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const form=get<HTMLFormElement>('support-submit'), lookup=get<HTMLFormElement>('support-lookup');
const category=get<HTMLSelectElement>('support-category'), subject=get<HTMLInputElement>('support-subject'), message=get<HTMLTextAreaElement>('support-message');
const code=get<HTMLInputElement>('support-code'), send=get<HTMLButtonElement>('support-send'), retry=get<HTMLButtonElement>('support-retry');
const find=get<HTMLButtonElement>('support-find'), refresh=get<HTMLButtonElement>('support-refresh');
const privatePage=get('support-private'), unavailable=get('support-unavailable'), receipt=get('support-receipt');
const copyNumber=document.createElement('button'),copyStatus=document.createElement('p');
copyNumber.type='button';copyNumber.id='support-copy-number';copyNumber.className='studio-button';
copyNumber.textContent='Copy case number';copyNumber.disabled=true;
copyStatus.id='support-copy-status';copyStatus.className='studio-small';copyStatus.setAttribute('role','status');
get('support-receipt-notice').before(copyNumber,copyStatus);
let copyGeneration=0,copying=false;
const root='/api/support/requests', number=/^SV-SUP-[A-F0-9]{8}$/;
const labels:Record<string,string>={self_service_help:'Self-service help',studio_assistance:'Studio assistance',platform_technical:'Platform technical support',custom_build_inquiry:'Custom build inquiry'};
const states:Record<string,string>={submitted:'Submitted',acknowledged:'Acknowledged',routed:'Routed',closed:'Closed'};
type Input={clientRequestId:string,category:string,subject:string,message:string};
type Receipt={acknowledgementCode:string,category:string,subject:string,state:string,createdAt:number,updatedAt:number,closedAt:number|null,resolutionNote:string|null,authorizesCharge:boolean,guaranteesDeadline:boolean,notice:string};
let owner:string|null=null, pending:{owner:string,input:Input}|null=null, displayed='',busy=false,epoch=0;
class ApiError extends Error {constructor(public status:number,public code:string){super(code)}}
async function api(path:string,body?:Input,requesterContext?:string){
  const options:RequestInit={method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json',...(body?{'Content-Type':'application/json','x-invitation-context':encodeURIComponent(requesterContext||'')}:{})}};
  if(body)options.body=JSON.stringify(body);
  // Read-only deadline includes response headers and JSON consumption. Never
  // time out or automatically retry the existing same-key support POST.
  const controller=body?null:new AbortController();
  let timedOut=false;
  const deadline=controller?setTimeout(()=>{timedOut=true;controller.abort()},10000):null;
  if(controller)options.signal=controller.signal;
  try{
    const response=await fetch(path,options);
    const data=(response.headers.get('content-type')||'').includes('application/json')?await response.json().catch(()=>null):null;
    if(timedOut)throw new ApiError(0,'read_timed_out');
    if(!response.ok)throw new ApiError(response.status,typeof data?.error==='string'?data.error:'request_failed');
    if(data===null&&path!=='/api/auth/get-session')throw new ApiError(502,'request_failed');
    return data;
  }catch(e){
    if(timedOut)throw new ApiError(0,'read_timed_out');
    throw e;
  }finally{if(deadline!==null)clearTimeout(deadline)}
}
async function sessionOwner(){
  const value=await api('/api/auth/get-session');
  return typeof value?.user?.id==='string'&&value.user.emailVerified===true?value.user.id:null;
}
const say=(text:string)=>{get('support-status').textContent=text};
const error=(text:string)=>{const el=get('support-error');el.textContent=text;el.hidden=!text};
let codeFormatMarker:{priorInvalid:string|null;addedDescription:boolean}|null=null;
function setCodeFormatGuidance(invalid:boolean){
  const note=document.getElementById('support-code-format-error');
  if(!note)return false; // A cached old shell keeps the original global guidance.
  const tokens=(code.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean);
  if(invalid){
    if(!codeFormatMarker)codeFormatMarker={priorInvalid:code.getAttribute('aria-invalid'),addedDescription:!tokens.includes(note.id)};
    note.textContent='Enter the complete case number shown on your support receipt.';note.hidden=false;
    if(!tokens.includes(note.id))code.setAttribute('aria-describedby',[...tokens,note.id].join(' '));
    code.setAttribute('aria-invalid','true');
  }else{
    if(codeFormatMarker){
      if(codeFormatMarker.addedDescription&&tokens.includes(note.id)){
        const remaining=tokens.filter(id=>id!==note.id);
        if(remaining.length)code.setAttribute('aria-describedby',remaining.join(' '));else code.removeAttribute('aria-describedby');
      }
      if(code.getAttribute('aria-invalid')==='true'){
        if(codeFormatMarker.priorInvalid===null)code.removeAttribute('aria-invalid');else code.setAttribute('aria-invalid',codeFormatMarker.priorInvalid);
      }
      codeFormatMarker=null;
    }
    note.textContent='';note.hidden=true;
  }
  return true;
}
function resetCopyState(){copyGeneration++;copying=false;copyStatus.textContent='';}
function clearReceipt(){receipt.hidden=true;displayed='';resetCopyState();copyNumber.disabled=true;for(const key of ['code','state','category','subject','created','updated','closed','note','notice'])get('support-receipt-'+key).textContent='';get('support-closed-row').hidden=true;get('support-note-row').hidden=true;clearHistory()}
function syncControls(){
  const locked=!!pending||busy;
  category.disabled=locked;subject.readOnly=locked;message.readOnly=locked;
  send.disabled=locked;retry.hidden=!pending;retry.disabled=busy;
  code.readOnly=busy;find.disabled=busy;refresh.disabled=busy;copyNumber.disabled=busy||!displayed;
}
function clearPrivate(){
  pending=null;form.reset();lookup.reset();clearReceipt();syncControls();
}
function hidePrivate(text:string,clear=true){privatePage.hidden=true;setCodeFormatGuidance(false);unavailable.hidden=false;if(clear){owner=null;clearPrivate();}say(text)}
async function check(){
  const token=++epoch;privatePage.hidden=true;setCodeFormatGuidance(false);unavailable.hidden=true;error('');say('Checking your account…');
  try{
    const current=await sessionOwner();if(token!==epoch)return false;
    if(!current){hidePrivate('Sign in with a verified account to use support.');return false;}
    if(owner!==current){clearPrivate();owner=current;}
    const metadata=await api(root);if(token!==epoch)return false;
    if(await sessionOwner()!==current){if(token===epoch)hidePrivate('Your account changed. Check again.');return false;}
    if(token!==epoch)return false;
    if(!Array.isArray(metadata?.categories))throw new ApiError(502,'request_failed');
    for(const option of category.options){
      if(!option.value)continue;
      const entry=metadata.categories.find((x:{category:string;available:boolean})=>x.category===option.value);
      option.disabled=entry?.available!==true;
    }
    unavailable.hidden=true;privatePage.hidden=false;say('Support is available for your verified account.');syncControls();return true;
  }catch(e){if(token===epoch)hidePrivate('Support is unavailable right now. Check again.',e instanceof ApiError&&[401,403].includes(e.status));return false}
}
async function sameOwner(expected:string,token:number){
  try{
    const current=await sessionOwner();
    if(token!==epoch)return false;
    if(current===expected&&owner===expected)return true;
    hidePrivate('Your account changed. Check again.');return false;
  }catch(e){if(token===epoch)hidePrivate('Could not verify your account. Check again.',e instanceof ApiError&&[401,403].includes(e.status));return false}
}
function time(value:number){return new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(new Date(value))}
const validTime=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&Number.isFinite(new Date(value).getTime());
function clearHistory(){
  get('support-history-list').replaceChildren();get('support-history-list').hidden=true;
  get('support-history-note').textContent='';
}
function renderHistory(history:unknown,value:Receipt){
  clearHistory();
  const note=get('support-history-note'),list=get('support-history-list');
  if(history===undefined){note.textContent='Check or refresh this case to see its recorded history.';return;}
  if(!Array.isArray(history)||history.length<1||history.length>4){note.textContent='Case history is unavailable. Check status again.';return;}
  const order=['submitted','acknowledged','routed','closed'];
  let priorRank=-1,priorAt=-1;
  const items:HTMLLIElement[]=[];
  for(const item of history){
    const rank=item&&typeof item.state==='string'?order.indexOf(item.state):-1;
    if(rank<=priorRank||!validTime(item?.recordedAt)||item.recordedAt<priorAt||
       (priorRank===-1&&(rank!==0||item.recordedAt!==value.createdAt))){
      note.textContent='Case history is unavailable. Check status again.';return;
    }
    const li=document.createElement('li');
    li.textContent=states[item.state]+' · '+time(item.recordedAt);
    items.push(li);priorRank=rank;priorAt=item.recordedAt;
  }
  if(order[priorRank]!==value.state||priorAt!==value.updatedAt){
    note.textContent='Case history is unavailable. Check status again.';return;
  }
  list.replaceChildren(...items);list.hidden=false;
  note.textContent='Recorded workflow statuses only. These do not establish a transfer or resolve the underlying problem.';
}
function renderCase(value:Receipt,history?:unknown,focusReceipt=true){
  if(!value||!number.test(value.acknowledgementCode)||!Object.hasOwn(labels,value.category)||!Object.hasOwn(states,value.state)||
    typeof value.subject!=='string'||!validTime(value.createdAt)||!validTime(value.updatedAt)||
    !(value.closedAt===null||validTime(value.closedAt))||!(value.resolutionNote===null||typeof value.resolutionNote==='string')||
    value.authorizesCharge!==false||value.guaranteesDeadline!==false||typeof value.notice!=='string')throw new ApiError(502,'request_failed');
  if(displayed!==value.acknowledgementCode)resetCopyState();
  const put=(key:string,text:string)=>{get('support-receipt-'+key).textContent=text};
  put('code',value.acknowledgementCode);put('state',states[value.state]);put('category',labels[value.category]);put('subject',value.subject);
  put('created',time(value.createdAt));put('updated',time(value.updatedAt));put('closed',value.closedAt===null?'':time(value.closedAt));
  get('support-closed-row').hidden=value.closedAt===null;put('note',value.resolutionNote||'');get('support-note-row').hidden=!value.resolutionNote;
  put('notice',value.notice);renderHistory(history,value);displayed=value.acknowledgementCode;code.value=displayed;receipt.hidden=false;if(focusReceipt)get('support-receipt-heading').focus();
}
function knownError(e:unknown){return e instanceof ApiError&&e.status>=400&&e.status<500;}
async function submit(){
  if(busy||!owner)return;
  const expected=owner,token=epoch,invoking=document.activeElement;
  let focusMoved=false,focusRetry=false;
  const watchFocus=(event:FocusEvent)=>{if(event.target!==invoking&&event.target!==document.body)focusMoved=true;};
  const watchPointer=()=>{focusMoved=true;};
  const watchKey=(event:KeyboardEvent)=>{if(['Tab','PageUp','PageDown','Home','End','ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(event.key))focusMoved=true;};
  document.addEventListener('focusin',watchFocus);document.addEventListener('pointerdown',watchPointer,true);
  document.addEventListener('wheel',watchPointer,true);document.addEventListener('keydown',watchKey,true);
  busy=true;syncControls();error('');
  try{
    if(!await sameOwner(expected,token))return;
    if(!pending)pending={owner:expected,input:{clientRequestId:crypto.randomUUID(),category:category.value,subject:subject.value,message:message.value}};
    if(pending.owner!==expected)return;
    say('Sending your request. Waiting for your case receipt…');
    const result=await api(root,pending.input,expected);
    if(!await sameOwner(expected,token))return;
    const focusReceipt=!focusMoved&&document.hasFocus()&&
      (document.activeElement===invoking||document.activeElement===document.body);
    renderCase(result.case,undefined,focusReceipt);pending=null;form.reset();say(result.replayed?'Existing case receipt recovered.':'Support request recorded. Keep your private case number.');
  }catch(e){
    if(token!==epoch)return;
    if(!await sameOwner(expected,token))return;
    say('');
    if(knownError(e)){
      if(e instanceof ApiError&&e.code==='support_account_changed'){hidePrivate('Your account context changed. Check again before sending another request.');return;}
      pending=null;
      error(e instanceof ApiError&&e.code==='studio_support_unavailable'?'Studio assistance requires a verified project association. Choose another applicable type of help.':'The request was not accepted. Check the fields and try again.');
    }else{
      error('Could not confirm the request. Retry the same request without changing its details.');
      focusRetry=true;
    }
  }finally{
    document.removeEventListener('focusin',watchFocus);document.removeEventListener('pointerdown',watchPointer,true);
    document.removeEventListener('wheel',watchPointer,true);document.removeEventListener('keydown',watchKey,true);
    busy=false;syncControls();
    if(focusRetry&&pending?.owner===expected&&token===epoch&&owner===expected&&!privatePage.hidden&&!focusMoved&&document.hasFocus()&&
      (document.activeElement===invoking||document.activeElement===document.body)&&!retry.hidden&&!retry.disabled)retry.focus();
  }
}
async function readCase(value:string){
  if(busy||!owner)return;
  if(!number.test(value)){
    error('Enter the complete case number.');
    if(!privatePage.hidden&&value===code.value.trim().toUpperCase()&&!code.disabled&&!code.readOnly&&setCodeFormatGuidance(true))code.focus();
    return;
  }
  const expected=owner,token=epoch,invoking=document.activeElement;
  const trackLookupFocus=invoking===find||invoking===refresh||invoking===code;
  let focusMoved=false,focusError=false;
  const watchFocus=(event:FocusEvent)=>{if(event.target!==invoking&&event.target!==document.body)focusMoved=true;};
  const watchPointer=()=>{focusMoved=true;};
  const watchKey=(event:KeyboardEvent)=>{if(['Tab','PageUp','PageDown','Home','End','ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(event.key))focusMoved=true;};
  if(trackLookupFocus){
    document.addEventListener('focusin',watchFocus);document.addEventListener('pointerdown',watchPointer,true);
    document.addEventListener('wheel',watchPointer,true);document.addEventListener('keydown',watchKey,true);
  }
  busy=true;syncControls();error('');clearReceipt();say('Checking case status…');
  // Preserve any unconfirmed POST intent; an uncertain GET identity should
  // clear only the lookup fields/receipt, with the private page concealed.
  async function verifiedForRead(){
    const verified=await sameOwner(expected!,token);
    if(!verified&&token===epoch){lookup.reset();clearReceipt();}
    return verified;
  }
  try{
    if(!await verifiedForRead())return;
    const result=await api(root+'/'+encodeURIComponent(value));
    if(!await verifiedForRead())return;
    if(code.value.trim().toUpperCase()!==value)return;
    if(result?.case?.acknowledgementCode!==value)throw new ApiError(502,'request_failed');
    const focusReceipt=!trackLookupFocus||(!focusMoved&&document.hasFocus()&&
      (document.activeElement===invoking||document.activeElement===document.body));
    renderCase(result.case,result.history,focusReceipt);say('Case status updated.');
  }catch(e){
    if(token!==epoch)return;
    if(!await verifiedForRead())return;
    clearReceipt();say('');
    error(e instanceof ApiError&&e.code==='read_timed_out'?'Case status check timed out. Check status again.':e instanceof ApiError&&e.status===404?'Case not found for this account.':'Could not check case status. Try again.');
    focusError=true;
  }finally{
    busy=false;syncControls();
    if(trackLookupFocus){
      document.removeEventListener('focusin',watchFocus);document.removeEventListener('pointerdown',watchPointer,true);
      document.removeEventListener('wheel',watchPointer,true);document.removeEventListener('keydown',watchKey,true);
      if(focusError&&!focusMoved&&token===epoch&&owner===expected&&!privatePage.hidden&&document.hasFocus()&&
        code.value.trim().toUpperCase()===value&&!code.disabled&&!code.readOnly&&
        (document.activeElement===invoking||document.activeElement===document.body))code.focus();
    }
  }
}
// Only an explicit user action on the displayed receipt may copy its opaque
// number. Do not read the clipboard or persist/certify any other record.
async function copyDisplayedNumber(){
  if(copying||busy||!owner||!number.test(displayed)||receipt.hidden||privatePage.hidden)return;
  const current=displayed,expected=owner,token=epoch,generation=++copyGeneration;
  const stillDisplayed=()=>generation===copyGeneration&&token===epoch&&owner===expected&&displayed===current&&!receipt.hidden&&!privatePage.hidden;
  copying=true;copyStatus.textContent='';
  try{
    if(typeof navigator.clipboard?.writeText!=='function')throw new Error('Clipboard unavailable');
    await navigator.clipboard.writeText(current);
    if(stillDisplayed())copyStatus.textContent='Case number copied.';
  }catch{
    if(stillDisplayed())copyStatus.textContent='Could not copy automatically. Select and copy the case number above.';
  }finally{
    if(generation===copyGeneration)copying=false;
  }
}
copyNumber.addEventListener('click',()=>void copyDisplayedNumber());
// Match the existing server's trimmed minimum lengths without changing the
// raw form fields or the same-key Retry action.
const clearSupportValidity=()=>{subject.setCustomValidity('');message.setCustomValidity('')};
subject.addEventListener('input',()=>subject.setCustomValidity(''));
message.addEventListener('input',()=>message.setCustomValidity(''));
form.addEventListener('reset',clearSupportValidity);
form.addEventListener('submit',e=>{
  e.preventDefault();
  subject.setCustomValidity(subject.value.trim().length<3?'Enter a subject with at least 3 characters, excluding surrounding spaces.':'');
  message.setCustomValidity(message.value.trim().length<10?'Enter a message with at least 10 characters, excluding surrounding spaces.':'');
  if(form.reportValidity())void submit();
});
retry.addEventListener('click',()=>void submit());
code.addEventListener('input',()=>{
  if(number.test(code.value.trim().toUpperCase()))setCodeFormatGuidance(false);
  if(displayed&&code.value.trim().toUpperCase()!==displayed){
    clearReceipt();say('Enter a case number to check status.');
  }
});
lookup.addEventListener('reset',()=>setCodeFormatGuidance(false));
lookup.addEventListener('submit',e=>{e.preventDefault();void readCase(code.value.trim().toUpperCase())});
refresh.addEventListener('click',()=>void readCase(displayed));
get('support-check-again').addEventListener('click',()=>void check());
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){privatePage.hidden=true;setCodeFormatGuidance(false);++epoch;}else void check()});
// Returning focus can change the native account without a visibility event.
// Start a fresh epoch even if another check is in progress.
window.addEventListener('focus',()=>{if(document.visibilityState==='visible')void check()});
window.addEventListener('pagehide',()=>{++epoch;owner=null;clearPrivate();privatePage.hidden=true});
window.addEventListener('pageshow',e=>{if(e.persisted)void check()});
void check();

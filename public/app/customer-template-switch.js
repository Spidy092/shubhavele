// Nonshipping local unpaid same-draft design switch. Existing copy stays
// separate. The native capability, saved owner/version and server CAS are
// authority; browser state is only a continuity fence, never eligibility.
const target='classic-ivory',source='naadu';
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const intent=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ref=/^[0-9a-f]{64}$/;
const itemId=/^[A-Za-z0-9_-]{1,80}$/;
const exact=(v,ks)=>Boolean(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===ks.slice().sort().join(','));
const version=v=>Number.isSafeInteger(v)&&v>0&&v<Number.MAX_SAFE_INTEGER;
const id=v=>typeof v==='string'&&uuid.exec(v)?.[0]===v;
const token=v=>typeof v==='string'&&intent.exec(v)?.[0]===v;
const hash=v=>typeof v==='string'&&ref.exec(v)?.[0]===v;
const sameMarker=(a,b)=>a&&b&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&a[k]===b[k]);
export function normalizeCustomerTemplateSwitchMarker(v){
 if(v?.contract!=='local-template-draft-switch/v1'||!version(v.sourceVersion))return null;
 const base=['contract','sourceVersion','sourceTemplateId','targetTemplateId'];
 if(exact(v,base)&&v.sourceTemplateId===source&&v.targetTemplateId===target)return Object.freeze({...v});
 if(exact(v,[...base,'switchIntentId'])&&v.sourceTemplateId===target&&v.targetTemplateId===source&&token(v.switchIntentId))return Object.freeze({...v});
 return null;
}
const fieldNames={title:'Invitation title',description:'Invitation message',celebrants:'Celebrant names',eventDate:'Event date',eventTime:'Event time',venue:'Venue',address:'Address',mapUrl:'Map link',coverImageAssetId:'Cover image',coverImageAlt:'Cover image description'};
const carried=['title','description','celebrants','eventDate','eventTime','venue','address'],retained=['mapUrl','coverImageAssetId','coverImageAlt'];
const sectionNames={text:'Custom text',image:'Custom image','text-image':'Custom text and image',schedule:'Schedule',story:'Our story','dress-code':'Dress code',travel:'Travel and directions',gallery:'Photo gallery',note:'A note to guests'};
const textTypes=['text','schedule','story','dress-code','travel','note'];
const listOf=(v,allowed)=>Array.isArray(v)&&v.length<=allowed.length&&new Set(v).size===v.length&&v.every(k=>allowed.includes(k));
const sectionsOf=(v,allowed)=>Array.isArray(v)&&v.length<=32&&v.every(x=>exact(x,['id','type','enabled'])&&typeof x.id==='string'&&itemId.exec(x.id)?.[0]===x.id&&allowed.includes(x.type)&&typeof x.enabled==='boolean')&&new Set(v.map(x=>x.id)).size===v.length;
const ceremoniesOf=v=>Array.isArray(v)&&v.length<=32&&v.every(x=>exact(x,['id','enabled'])&&typeof x.id==='string'&&itemId.exec(x.id)?.[0]===x.id&&typeof x.enabled==='boolean')&&new Set(v.map(x=>x.id)).size===v.length;
function contextMarker(c){
 const m=normalizeCustomerTemplateSwitchMarker(c?.marker);
 return m&&m.sourceVersion===c.sourceVersion&&m.sourceTemplateId===c.inv.draft.templateId?m:null;
}
const known=c=>Boolean(c&&typeof c.ownerId==='string'&&c.ownerId&&id(c.invitationId)&&version(c.sourceVersion)&&c.inv?.id===c.invitationId&&[source,target].includes(c.inv.draft?.templateId));
const ready=c=>known(c)&&c.ready===true&&c.blocked===false;
const same=(a,b)=>ready(a)&&ready(b)&&a.inv===b.inv&&a.invitationId===b.invitationId&&a.sourceVersion===b.sourceVersion&&a.ownerId===b.ownerId&&a.epoch===b.epoch&&a.selection===b.selection;
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
const identical=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
function validPlan(v,c,m,savedDraft){
 const common=['invitationId','sourceVersion','sourceTemplateId','targetTemplateId','planRef'];
 if(!v||v.invitationId!==c.invitationId||v.sourceVersion!==c.sourceVersion||v.sourceTemplateId!==m.sourceTemplateId||v.targetTemplateId!==m.targetTemplateId||!hash(v.planRef))return false;
 if(m.switchIntentId)return exact(v,[...common,'switchIntentId','restoresOriginal'])&&v.switchIntentId===m.switchIntentId&&v.restoresOriginal===true;
 if(!exact(v,[...common,'targetPins','willCarry','retainedInHistory'])||!exact(v.targetPins,['schema','template','renderer'])||v.targetPins.schema!==1||v.targetPins.template!==1||v.targetPins.renderer!==1)return false;
 const w=v.willCarry,s=v.retainedInHistory;
 if(!exact(w,['fields','sections'])||!exact(s,['fields','sections','ceremonies'])||
  !listOf(w.fields,carried)||!listOf(s.fields,retained)||!sectionsOf(w.sections,textTypes)||!sectionsOf(s.sections,Object.keys(sectionNames))||
  !ceremoniesOf(s.ceremonies)||w.sections.length+s.sections.length>32||w.sections.some(x=>s.sections.some(y=>y.id===x.id)))return false;
 // The native copy projection lists EVERY nonempty known field and
 // partitions EVERY source row, including hidden and image-metadata-only
 // rows. Reject an otherwise well-shaped but truncated review, rather than
 // let Apply hide a loss. Native saved detail must exactly equal this clean
 // mounted draft; the backend still owns the actual eligibility and CAS.
 if(!savedDraft||!identical(savedDraft,c.inv.draft)||![...carried,...retained].every(k=>typeof savedDraft[k]==='string'))return false;
 const current=savedDraft.sections,ceremonies=savedDraft.ceremonies;
 if(!Array.isArray(current)||!Array.isArray(ceremonies)||
   current.some(x=>!x||typeof x.imageAssetId!=='string'||typeof x.imageAlt!=='string'||!Array.isArray(x.images)))return false;
 const desc=x=>({id:x.id,type:x.type,enabled:x.enabled}),isText=x=>textTypes.includes(x.type)&&!x.imageAssetId&&!x.imageAlt&&!x.images.length;
 return identical(w.fields,carried.filter(k=>savedDraft[k]!==''))&&identical(s.fields,retained.filter(k=>savedDraft[k]!==''))&&
  identical(w.sections,current.filter(isText).map(desc))&&identical(s.sections,current.filter(x=>!isText(x)).map(desc))&&
  identical(s.ceremonies,ceremonies.map(x=>({id:x.id,enabled:x.enabled})));
}
function validPending(p,c){
 if(!p||p.invitationId!==c.invitationId||!version(p.sourceVersion)||!hash(p.planRef)||!token(p.intentId))return false;
 const common=['invitationId','sourceVersion','sourceTemplateId','targetTemplateId','planRef','intentId'];
 return exact(p,common)&&p.sourceTemplateId===source&&p.targetTemplateId===target||
  exact(p,[...common,'switchIntentId'])&&p.sourceTemplateId===target&&p.targetTemplateId===source&&token(p.switchIntentId);
}
const receiptValid=(r,p)=>exact(r,['invitationId','version','templateId','replayed'])&&r.invitationId===p.invitationId&&r.version===p.sourceVersion+1&&r.templateId===p.targetTemplateId&&typeof r.replayed==='boolean';
const cssOnlyCsp="default-src 'none'; script-src 'none'; img-src 'none'; media-src 'none'; font-src 'none'; connect-src 'none'; frame-src 'none'; object-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";
function safePreviewDocument(html,templateId){
 if(typeof html!=='string'||html.length>524288||!/^<!doctype html>\s*<html\b/i.test(html)||!html.includes('data-template="'+templateId+'"')||
  html.split('<head>').length!==2||/<(?:script|img|audio|video|source|iframe|object|embed|link|form|base)\b/i.test(html)||/<meta\b[^>]*http-equiv\s*=\s*["']?refresh/i.test(html))return null;
 const links=[...html.matchAll(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)];
 if(links.some(m=>!/^#[A-Za-z0-9_-]+$/.test(m[1]??m[2]??m[3])))return null;
 // Even if a renderer ever adds a resource URL, this extra sandbox-document
 // CSP forbids all external network/media/scripts. The actual native
 // response's own security headers are separately required by the read.
 return html.replace('<head>','<head><meta http-equiv="Content-Security-Policy" content="'+cssOnlyCsp+'">');
}
export function createCustomerTemplateSwitchController({doc=document,readContext,api,beginWrite,reloadConfirmed,makeIntent=()=>crypto.randomUUID(),sendFetch=(...a)=>fetch(...a)}){
 const get=id=>doc.getElementById(id);
 const panel=get('design-switch-panel'),review=get('design-switch-review'),status=get('design-switch-status'),planPanel=get('design-switch-plan'),heading=get('design-switch-plan-heading'),
  carry=get('design-switch-carry'),history=get('design-switch-history'),compare=get('design-switch-compare'),before=get('design-switch-before'),after=get('design-switch-after'),
  apply=get('design-switch-apply'),cancel=get('design-switch-cancel'),retry=get('design-switch-retry');
 const disabled=Object.freeze({render(){},guardNavigation(){return true;},dispose(){}});
 if(![panel,review,status,planPanel,heading,carry,history,compare,before,after,apply,cancel,retry].every(Boolean)||
  ![readContext,api,beginWrite,reloadConfirmed,sendFetch].every(x=>typeof x==='function'))return disabled;
 try{const u=new URL(panel.dataset.localOrigin);if(u.origin!==panel.dataset.localOrigin||u.origin!==doc.defaultView.location.origin||u.protocol!=='https:'||!['localhost','127.0.0.1'].includes(u.hostname))return disabled;}catch{return disabled;}
 let sequence=0,checking=null,writing=null,plan=null,planContext=null,planMarker=null,framesReady=false,feedback=null;
 const key=c=>'shv:design-switch-intent:v1:'+encodeURIComponent(c.ownerId)+':'+c.invitationId;
 const show=(e,on)=>{e.hidden=!on;};
 const note=(c,value)=>{feedback={key:key(c),version:c.sourceVersion,epoch:c.epoch,selection:c.selection,value};};
 const matching=(c)=>{const n=readContext();return known(n)&&n.ownerId===c.ownerId&&n.invitationId===c.invitationId;};
 const current=(c,m)=>same(c,readContext())&&sameMarker(m,contextMarker(readContext()));
 function pendingFor(c){try{const raw=doc.defaultView.sessionStorage.getItem(key(c));if(raw===null)return {};const p=JSON.parse(raw);return validPending(p,c)?{value:p}:{invalid:true};}catch{return contextMarker(c)?{invalid:true}:{};}}
 function persist(c,p){try{doc.defaultView.sessionStorage.setItem(key(c),JSON.stringify(p));return true;}catch{return false;}}
 function removePending(c){try{doc.defaultView.sessionStorage.removeItem(key(c));}catch{/* residual exact attempt can only replay */}}
 const planPath=c=>'/api/invitations/'+encodeURIComponent(c.invitationId)+'/design-switch';
 const hdr=c=>({'x-invitation-context':encodeURIComponent(c.ownerId)});
 const query=(path,values)=>path+'?'+new URLSearchParams(values).toString();
 function clearPlan(){plan=null;planContext=null;planMarker=null;framesReady=false;carry.replaceChildren();history.replaceChildren();before.replaceChildren();after.replaceChildren();show(compare,false);}
 function invalidateRead(){sequence++;checking=null;clearPlan();}
 function fill(group,list,c){
  const values=group.fields.map(k=>fieldNames[k]);
  group.sections.forEach(x=>values.push('Section '+(c.inv.draft.sections.findIndex(r=>r.id===x.id)+1)+': '+sectionNames[x.type]+(x.enabled?'':' (hidden)')));
  (group.ceremonies||[]).forEach(x=>values.push('Ceremony programme entry '+(c.inv.draft.ceremonies.findIndex(r=>r.id===x.id)+1)+(x.enabled?'':' (hidden)')));
  list.replaceChildren(...(values.length?values:['None listed.']).map(v=>{const li=doc.createElement('li');li.textContent=v;return li;}));
 }
 function canRetry(c,p,m){
  if(!ready(c)||!m||!validPending(p,c))return false;
  // Same reviewed source, or an exact one-version successful switch/restore
  // whose acknowledgement was lost. The server alone decides receipt replay.
  return c.sourceVersion===p.sourceVersion&&c.inv.draft.templateId===p.sourceTemplateId&&m.targetTemplateId===p.targetTemplateId&&(m.switchIntentId??null)===(p.switchIntentId??null)||
   c.sourceVersion===p.sourceVersion+1&&c.inv.draft.templateId===p.targetTemplateId;
 }
 function render(){
  const c=readContext();
  if(!known(c)||c.ready!==true){invalidateRead();show(panel,false);return;}
  const m=contextMarker(c),p=pendingFor(c);
  if(checking&&!current(checking.context,checking.marker))invalidateRead();
  if(plan&&!current(planContext,planMarker))clearPlan();
  if(!m&&!p.value&&!p.invalid){show(panel,false);return;}
  show(panel,true);
  const busy=Boolean(checking||writing),displayPlan=Boolean(plan&&!p.value&&!p.invalid&&current(planContext,planMarker));
  panel.setAttribute('aria-busy',String(busy));
  show(planPanel,displayPlan);show(review,Boolean(m&&!p.value&&!p.invalid&&!displayPlan&&!checking));review.disabled=!ready(c)||busy;
  review.textContent=m?.switchIntentId?'Review restoring the original design':'Review changing this unpaid draft to Classic Ivory';
  show(cancel,Boolean(checking||displayPlan)&&!writing);
  show(retry,Boolean(p.value)&&canRetry(c,p.value,m)&&!writing);retry.disabled=busy;
  apply.textContent=planMarker?.switchIntentId?'Restore original draft':'Apply design to this draft';
  apply.disabled=!displayPlan||busy||!ready(c)||(!planMarker?.switchIntentId&&!framesReady);
  let msg=feedback?.key===key(c)&&feedback.version===c.sourceVersion&&feedback.epoch===c.epoch&&feedback.selection===c.selection?feedback.value:'';
  if(writing&&matching(writing.context))msg='Checking the same saved draft. Wait for the result.';
  else if(p.invalid)msg='An earlier design-change reference is unavailable. Reload this invitation to check its saved state; another change is blocked.';
  else if(p.value&&!canRetry(c,p.value,m))msg='An earlier request is unconfirmed. Reload the saved invitation. A changed or paid draft cannot be overwritten.';
  else if(p.value)msg=msg||'The earlier design-change request is unconfirmed. Check the same attempt; do not start another.';
  else if(!ready(c))msg='Finish saving or resolving changes before reviewing a design.';
  else if(checking)msg='Checking the saved draft and private comparison…';
  else if(displayPlan)msg=msg||'Review the differences before applying. Nothing is charged or published.';
  else if(!msg)msg=m?.switchIntentId?'Restore is available only while the switched saved draft remains exactly unchanged.':'Change this unpaid saved draft only. Unsupported values remain in private switch history; actual media availability is not guaranteed.';
  status.textContent=msg;
 }
 async function verifyNative(c,m){
  const session=await api('/api/auth/get-session?disableCookieCache=true');
  if(!current(c,m)||session?.user?.id!==c.ownerId||session.user.emailVerified!==true)return false;
  const detail=await api('/api/invitations/'+encodeURIComponent(c.invitationId),{headers:hdr(c)});
  return current(c,m)&&detail?.id===c.invitationId&&detail.version===c.sourceVersion&&detail.draft?.templateId===m.sourceTemplateId&&
   identical(detail.draft,c.inv.draft)&&sameMarker(normalizeCustomerTemplateSwitchMarker(detail.designSwitch),m)?detail:null;
 }
 async function previewHtml(c,m,p,side){
  const path=query(planPath(c)+'/preview',{draftVersion:String(p.sourceVersion),targetTemplateId:p.targetTemplateId,planRef:p.planRef,side});
  const response=await sendFetch(path,{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'text/html'}});
  if(!response.ok||!/^text\/html\b/i.test(response.headers.get('content-type')||'')||
   !/private/i.test(response.headers.get('cache-control')||'')||!/no-store/i.test(response.headers.get('cache-control')||'')||
   !/noindex/i.test(response.headers.get('x-robots-tag')||'')||response.headers.get('referrer-policy')!=='no-referrer'||
   response.headers.get('x-content-type-options')!=='nosniff'||response.headers.get('content-security-policy')!=="default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'; sandbox")throw Error('preview unavailable');
  const html=safePreviewDocument(await response.text(),side==='before'?m.sourceTemplateId:m.targetTemplateId);
  if(!html)throw Error('preview unavailable');return html;
 }
 function mountFrame(node,html,title){
  const frame=doc.createElement('iframe');frame.title=title;frame.setAttribute('sandbox','');frame.referrerPolicy='no-referrer';frame.className='design-switch-comparison-frame';
  return new Promise((resolve,reject)=>{
   let done=false;
   const finish=(ok)=>{if(done)return;done=true;doc.defaultView.clearTimeout(timer);frame.removeEventListener('load',loaded);if(ok)resolve();else reject(Error('preview unavailable'));};
   const loaded=()=>finish(true),timer=doc.defaultView.setTimeout(()=>finish(false),10000);
   frame.addEventListener('load',loaded);frame.srcdoc=html;node.replaceChildren(frame);
  });
 }
 async function check(){
  const c=readContext(),m=known(c)?contextMarker(c):null;
  if(!ready(c)||!m||checking||writing||pendingFor(c).value||pendingFor(c).invalid)return;
  clearPlan();feedback=null;const attempt={seq:++sequence,context:c,marker:m};checking=attempt;render();
  const live=()=>checking===attempt&&attempt.seq===sequence&&current(c,m);
  try{
   const nativeDetail=await verifyNative(c,m);
   if(!nativeDetail||!live())throw Error('changed');
   const path=m.switchIntentId?query(planPath(c)+'/restore',{draftVersion:String(c.sourceVersion),switchIntentId:m.switchIntentId}):query(planPath(c),{draftVersion:String(c.sourceVersion),targetTemplateId:m.targetTemplateId});
   const p=await api(path,{headers:hdr(c)});
   if(!live()||!validPlan(p,c,m,nativeDetail.draft))throw Error('changed');
   if(!m.switchIntentId){
    const [oldHtml,newHtml]=await Promise.all([previewHtml(c,m,p,'before'),previewHtml(c,m,p,'after')]);
    if(!live())return;
    // Show only validated sandboxed documents, never direct innerHTML.
    // Their contents are private and are discarded on any scope change.
    show(planPanel,true);show(compare,true);
    await Promise.all([mountFrame(before,oldHtml,'Saved original design — private text-only'),mountFrame(after,newHtml,'Proposed design — private text-only')]);
    if(!live())return;framesReady=true;
    fill(p.willCarry,carry,c);fill(p.retainedInHistory,history,c);
   }else{
    carry.replaceChildren();history.replaceChildren();show(compare,false);
    const li=doc.createElement('li');li.textContent='Restore the exact original saved draft. No changed target content will be overwritten.';history.append(li);
   }
   if(!live())return;
   plan=p;planContext=c;planMarker=m;
  }catch{if(live()){clearPlan();note(c,'The saved draft or private comparison could not be confirmed. Reload this invitation and review again.');}}
  finally{if(checking===attempt){checking=null;render();if(plan&&current(c,m)&&(doc.activeElement===review||doc.activeElement===doc.body))heading.focus({preventScroll:true});}}
 }
 function cancelReview(){
  const c=readContext();if(!known(c)||writing)return;
  invalidateRead();note(c,'Review cancelled. Nothing was changed.');render();
  if(!review.hidden&&(doc.activeElement===cancel||doc.activeElement===doc.body))review.focus({preventScroll:true});
 }
 async function send(c,m,p,fresh){
  if(!ready(c)||!m||!canRetry(c,p,m)||checking||writing)return;
  // The host must pause competing draft writes and ordinary edit controls
  // before a native mutation. It must return an exact-token release.
  let unlock;try{unlock=beginWrite(c);}catch{}
  if(typeof unlock!=='function'){note(c,'Finish saving or resolving changes before applying.');render();return;}
  const attempt={context:c};writing=attempt;
  try{
   clearPlan();feedback=null;render();
   if(!await verifyNative(c,m)){note(c,fresh?'The saved invitation could not be confirmed. Nothing was sent. Reload and review again.':'The saved invitation could not be confirmed. Reload before checking this same attempt.');return;}
   // The fresh opaque intent is retained only after exact native verification,
   // immediately before the POST. An already-sent uncertain attempt remains.
   if(fresh&&!persist(c,p)){note(c,'Could not keep a safe retry reference in this tab. Nothing was sent.');return;}
   const body={draftVersion:p.sourceVersion,expectedOwnerId:c.ownerId,intentId:p.intentId,planRef:p.planRef,reviewed:true,
    ...(p.switchIntentId?{switchIntentId:p.switchIntentId}:{targetTemplateId:p.targetTemplateId})};
   const result=await api(planPath(c)+(p.switchIntentId?'/restore':''),{method:'POST',json:body,headers:hdr(c)});
   if(writing!==attempt||!current(c,m)||!receiptValid(result,p))return;
   // Never patch stale local fields/template. Only the host's exact native
   // reread may replace the same selected saved invitation after confirmation.
   if(await reloadConfirmed(c,result)===true){removePending(c);if(matching(c))note(readContext(),p.switchIntentId?'Original saved draft restored. Nothing was published or charged.':'Saved invitation now uses Classic Ivory. Original unsupported content is retained in private history. Nothing was published or charged.');}
   else if(matching(c))note(c,'The operation was recorded, but the current saved invitation could not be confirmed. Check the same attempt; reload before editing.');
  }catch{if(matching(c))note(c,'The design change could not be confirmed. Check the same attempt before creating another.');}
  finally{if(writing===attempt)writing=null;unlock();render();}
 }
 function approve(){
  const c=readContext(),m=known(c)?contextMarker(c):null;
  if(!plan||!m||!current(planContext,planMarker)||checking||writing||(!m.switchIntentId&&!framesReady)||pendingFor(c).value||pendingFor(c).invalid)return;
  let tid;try{tid=makeIntent();}catch{}
  if(!token(tid)){note(c,'Could not create a safe retry reference. Nothing was sent.');render();return;}
  const p={invitationId:c.invitationId,sourceVersion:plan.sourceVersion,sourceTemplateId:plan.sourceTemplateId,targetTemplateId:plan.targetTemplateId,planRef:plan.planRef,intentId:tid,...(plan.switchIntentId?{switchIntentId:plan.switchIntentId}:{})};
  void send(c,m,p,true);
 }
 function retryAttempt(){const c=readContext(),m=known(c)?contextMarker(c):null,p=known(c)?pendingFor(c).value:null;if(p&&canRetry(c,p,m))void send(c,m,p,false);}
 review.addEventListener('click',()=>void check());cancel.addEventListener('click',cancelReview);apply.addEventListener('click',approve);retry.addEventListener('click',retryAttempt);
 return Object.freeze({render,guardNavigation(){return !writing;},dispose(){invalidateRead();show(panel,false);}});
}

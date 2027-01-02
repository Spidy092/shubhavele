// Local-only Customer programme/calendar review. This module does not
// discover product eligibility, generate UTC/ICS, publish or notify anyone.
// Host must establish native owner/current saved frozen scope and supply
// explicit local fixture transport; absent capability stays hidden.
const contract='local-frozen-ceremony-calendar-review/v1';
export const statuses=Object.freeze(['scheduled','tba','postponed','canceled','completed']);
const exact=(v,keys)=>Boolean(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys.slice().sort().join(','));
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.exec(v)?.[0]===v;
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.exec(v)?.[0]===v;
const version=v=>Number.isSafeInteger(v)&&v>0;
const text=v=>typeof v==='string';
const localStart=(v)=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.000)?Z$/.exec(v)?.[0]===v&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().replace('.000Z','Z')===v.replace('.000Z','Z');
const ceremonyId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,80}$/.exec(v)?.[0]===v;
export function validCalendarPlan(p,invitationId,draftVersion){
 return exact(p,['contract','invitationId','revisionId','draftVersion','snapshotDigest','ceremonies'])&&p.contract===contract&&uuid(p.invitationId)&&p.invitationId===invitationId&&uuid(p.revisionId)&&
  version(p.draftVersion)&&p.draftVersion===draftVersion&&digest(p.snapshotDigest)&&Array.isArray(p.ceremonies)&&p.ceremonies.length<=32&&
  p.ceremonies.every(f=>exact(f,['id','enabled','title','date','time','timeZone','venue'])&&ceremonyId(f.id)&&typeof f.enabled==='boolean'&&['title','date','time','timeZone','venue'].every(k=>text(f[k])))&&new Set(p.ceremonies.map(f=>f.id)).size===p.ceremonies.length;
}
export function buildExplicitCalendarCommand(plan,eventState,selections){
 if(!validCalendarPlan(plan,plan?.invitationId,plan?.draftVersion)||!statuses.includes(eventState)||!Array.isArray(selections))return null;
 const visible=plan.ceremonies.filter(f=>f.enabled&&f.title);
 if(eventState!=='scheduled'&&selections.length!==0)return null;
 if(eventState==='scheduled'&&(selections.length!==visible.length||selections.some((s,i)=>{
  if(!s||s.id!==visible[i].id||!statuses.includes(s.status))return true;
  const timed=Boolean(visible[i].date&&visible[i].time&&visible[i].timeZone);
  return s.status==='scheduled'&&timed?(!exact(s,['id','status','startsAt'])||!localStart(s.startsAt)):!exact(s,['id','status']);
 })))return null;
 return {invitationId:plan.invitationId,revisionId:plan.revisionId,draftVersion:plan.draftVersion,eventState,functions:selections.map(s=>({id:s.id,status:s.status,...(Object.hasOwn(s,'startsAt')?{startsAt:s.startsAt}:{})}))};
}
export function validCalendarReview(r,p){
 if(!exact(r,['contract','invitationId','revisionId','draftVersion','snapshotDigest','reviewRef','asOf','summary'])||r.contract!==contract||
  r.invitationId!==p.invitationId||r.revisionId!==p.revisionId||r.draftVersion!==p.draftVersion||r.snapshotDigest!==p.snapshotDigest||
  !digest(r.reviewRef)||!localStart(r.asOf)||!exact(r.summary,['eventStatus','heading','functions'])||!statuses.includes(r.summary.eventStatus)||!text(r.summary.heading)||!Array.isArray(r.summary.functions))return false;
 const visible=p.ceremonies.filter(f=>f.enabled&&f.title);
 if(r.summary.eventStatus!=='scheduled')return r.summary.functions.length===0;
 return r.summary.functions.length===visible.length&&r.summary.functions.every((f,i)=>exact(f,['id','title','status','label','when','venue','calendarEntry'])&&f.id===visible[i].id&&f.title===visible[i].title&&statuses.includes(f.status)&&text(f.label)&&(f.when===null||text(f.when))&&(f.venue===null||text(f.venue))&&typeof f.calendarEntry==='boolean'&&(!f.calendarEntry||f.status==='scheduled'));
}
export function validCalendarContext(c){
 const m=c?.marker;
 return Boolean(c&&c.inv&&c.inv.id===c.invitationId&&typeof c.ownerId==='string'&&c.ownerId&&uuid(c.invitationId)&&version(c.draftVersion)&&
  c.ready===true&&c.localCalendarReview===true&&exact(m,['contract','invitationId','revisionId','draftVersion','snapshotDigest'])&&
  m.contract===contract&&m.invitationId===c.invitationId&&m.draftVersion===c.draftVersion&&uuid(m.revisionId)&&digest(m.snapshotDigest));
}
export const sameCalendarReviewContext=(a,b)=>validCalendarContext(a)&&validCalendarContext(b)&&a.inv===b.inv&&a.ownerId===b.ownerId&&
 a.invitationId===b.invitationId&&a.draftVersion===b.draftVersion&&a.epoch===b.epoch&&a.selection===b.selection&&
 a.marker.revisionId===b.marker.revisionId&&a.marker.snapshotDigest===b.marker.snapshotDigest;
export function createCustomerCeremonyCalendarController({panel,readContext,readPlan,preview,confirm}){
 // All network functions are explicitly supplied by the local native fixture
 // host. Neither module nor browser manufactures a route or eligibility.
 const disabled=Object.freeze({render(){},guardNavigation(){return true;},dispose(){}});
 try{
  const u=new URL(panel?.dataset?.localOrigin);
  if(u.origin!==panel.dataset.localOrigin||u.origin!==panel.ownerDocument.defaultView.location.origin||u.protocol!=='https:'||!['localhost','127.0.0.1'].includes(u.hostname)||![readContext,readPlan,preview,confirm].every(f=>typeof f==='function'))return disabled;
 }catch{return disabled;}
 const doc=panel.ownerDocument,el=(tag,text)=>{const node=doc.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
 const heading=el('h2','Review event programme and calendar'),intro=el('p','Confirm this exact saved revision only. No guest is notified or invitation published.'),status=el('p');
 status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const actions=el('div'),open=el('button','Review saved programme'),cancel=el('button','Cancel review'),check=el('button','Review calendar entries'),save=el('button','Confirm reviewed programme'),retry=el('button','Check same confirmation');
 actions.className='studio-actions';
 for(const b of [open,cancel,check,save,retry]){b.type='button';b.className='studio-button';}save.classList.add('studio-primary');
 actions.append(open,cancel,check,save,retry);
 const fields=el('div'),summary=el('div');fields.className='studio-form';panel.replaceChildren(heading,intro,status,fields,summary,actions);
 let bound=null,plan=null,review=null,command=null,pending=null,job=null,serial=0,controls=[],event=null,recorded=false;
 const have=c=>validCalendarContext(c);
 const same=sameCalendarReviewContext;
 const current=()=>bound&&same(bound,readContext());
 const set=(node,on)=>{node.hidden=!on;};
 function reset(){serial++;bound=null;plan=null;review=null;command=null;pending=null;job=null;controls=[];event=null;recorded=false;fields.replaceChildren();summary.replaceChildren();status.textContent='';}
 function render(){
  const c=readContext();if(!have(c)){reset();panel.hidden=true;return;}
  if(bound&&!same(bound,c))reset();
  panel.hidden=false;open.disabled=Boolean(job);set(open,!plan&&!job);set(cancel,Boolean(plan||job)&&!pending&&job!=='confirm');cancel.textContent=recorded?'Close review':'Cancel review';
  set(check,Boolean(plan&&event&&!review&&!pending));check.disabled=Boolean(job);set(save,Boolean(review&&command&&!pending));save.disabled=Boolean(job);
  set(retry,Boolean(pending));retry.disabled=Boolean(job);
  for(const control of controls){control.choice.disabled=Boolean(job||review||pending);control.utc.disabled=Boolean(job||review||pending);}
  if(event)event.disabled=Boolean(job||review||pending);
 }
 function drawSummary(r){
  const h=el('h3',r.summary.heading),at=el('p','Checked at '+r.asOf+'. Calendar entry availability is based on this review time, not live guest delivery.'),list=el('ul');
  for(const f of r.summary.functions){const item=el('li');item.append(el('strong',f.title),el('p',f.label),...(f.when?[el('p',f.when)]:[]),...(f.venue?[el('p',f.venue)]:[]),el('p',f.calendarEntry?'Calendar entry prepared for this revision':'No calendar entry prepared'));list.append(item);}
  summary.replaceChildren(h,at,list);
 }
 const options=select=>{const blank=el('option','Choose status');blank.value='';select.append(blank);for(const s of statuses){const o=el('option',({scheduled:'Scheduled',tba:'Date to be announced',postponed:'Postponed',canceled:'Canceled',completed:'Completed'})[s]);o.value=s;select.append(o);}};
 function drawForm(){
  const label=el('label','Event status ');event=el('select');options(event);label.append(event);fields.replaceChildren(label);controls=[];
  for(const f of plan.ceremonies){
   if(!f.enabled||!f.title)continue;
   const group=el('fieldset'),legend=el('legend',f.title),facts=el('p',[f.date,f.time,f.timeZone,f.venue].filter(Boolean).join(' · ')),slabel=el('label','Function status '),choice=el('select');options(choice);slabel.append(choice);
   const utcLabel=el('label','Confirmed UTC start (YYYY-MM-DDTHH:mm:ssZ) '),utc=el('input');utc.type='text';utc.autocomplete='off';utcLabel.append(utc);
   group.style.minInlineSize='0';group.style.maxInlineSize='100%';
   const timed=Boolean(f.date&&f.time&&f.timeZone);group.append(legend,facts,slabel,utcLabel);
   const update=()=>{group.hidden=event.value!=='scheduled';utcLabel.hidden=choice.value!=='scheduled'||!timed;};
   choice.addEventListener('change',update);event.addEventListener('change',update);update();controls.push({id:f.id,choice,utc,timed});fields.append(group);
  }
  if(plan.ceremonies.some(f=>!f.enabled||!f.title))fields.append(el('p','Hidden or unnamed entries will stay hidden and are not included in this review.'));
 }
 function start(){const c=readContext();if(!have(c)||job)return;return c;}
 async function openReview(){
  const c=start();if(!c)return;reset();bound=c;const ticket=++serial;job='read';status.textContent='Checking the exact saved revision…';render();
  try{const result=await readPlan(c);if(ticket!==serial||!current())return;
   if(!['reviewable','recorded'].includes(result?.state)||(!validCalendarPlan(result.plan,c.invitationId,c.draftVersion)||result.plan.revisionId!==c.marker.revisionId||result.plan.snapshotDigest!==c.marker.snapshotDigest)){status.textContent='No current frozen programme is available for review.';return;}
   plan=result.plan;
   if(result.state==='recorded'){
    if(!validCalendarReview(result.review,plan)){plan=null;status.textContent='The saved review could not be confirmed.';return;}
    recorded=true;drawSummary(result.review);status.textContent='A review was recorded for this exact saved revision. No guest delivery is confirmed.';
   }else{drawForm();status.textContent='Choose each status explicitly and provide the confirmed UTC start for every timed scheduled function.';}
  }catch{if(ticket===serial&&current())status.textContent='Could not check this saved revision. Try again.';}
  finally{if(ticket===serial){job=null;render();}}
 }
 async function reviewChoices(){
  if(!current()||!plan||!event||job||pending)return;
  const values=event.value==='scheduled'?controls.map(c=>({id:c.id,status:c.choice.value,...(c.choice.value==='scheduled'&&c.timed?{startsAt:c.utc.value.trim()}:{})})):[];
  const proposed=buildExplicitCalendarCommand(plan,event.value,values);
  if(!proposed){status.textContent='Choose all required statuses and enter each confirmed UTC start.';return;}
  const ticket=++serial;job='preview';status.textContent='Checking the saved local time and named time zone…';render();
  try{const result=await preview(bound,{expectedOwnerId:bound.ownerId,snapshotDigest:plan.snapshotDigest,command:proposed});if(ticket!==serial||!current())return;
   if(result?.state!=='review-ready'||!validCalendarReview(result.review,plan)||result.review.summary.eventStatus!==proposed.eventState||
     result.review.summary.functions.some((f,i)=>f.id!==proposed.functions[i]?.id||f.status!==proposed.functions[i]?.status)){status.textContent='Review unavailable. Check the saved local time, UTC instant and current revision.';return;}
   command=proposed;review=result.review;drawSummary(review);status.textContent='Review the displayed programme and calendar entries before confirming.';
  }catch{if(ticket===serial&&current())status.textContent='Review unavailable. Nothing was confirmed.';}
  finally{if(ticket===serial){job=null;render();}}
 }
 async function confirmReview(){
  if(!current()||job||!plan||(!pending&&(!command||!review)))return;
  if(!pending)pending={expectedOwnerId:bound.ownerId,snapshotDigest:plan.snapshotDigest,command,reviewRef:review.reviewRef,reviewed:true};
  const ticket=++serial;job='confirm';status.textContent='Checking the same confirmation…';render();
  try{const result=await confirm(bound,pending);if(ticket!==serial||!current())return;
   if(result?.state==='recorded'&&validCalendarReview(result.review,plan)&&result.review.reviewRef===pending.reviewRef){
    pending=null;command=null;review=null;controls=[];event=null;recorded=true;fields.replaceChildren();drawSummary(result.review);status.textContent='Programme review recorded for this saved revision. Nothing was published or sent.';
   }else status.textContent='The exact review was not confirmed. Check the same attempt or reload the saved revision before another review.';
  }catch{if(ticket===serial&&current())status.textContent='Confirmation unconfirmed. Check the same attempt; do not start a different one.';}
  finally{if(ticket===serial){job=null;render();}}
 }
 open.addEventListener('click',()=>void openReview());check.addEventListener('click',()=>void reviewChoices());save.addEventListener('click',()=>void confirmReview());retry.addEventListener('click',()=>void confirmReview());
 cancel.addEventListener('click',()=>{if(!pending&&job!=='confirm'){const wasRecorded=recorded;reset();status.textContent=wasRecorded?'Review closed. Recorded programme unchanged.':'Review cancelled. Nothing changed.';render();open.focus({preventScroll:true});}});
 return Object.freeze({render,guardNavigation(){return job!=='confirm';},dispose(){reset();panel.hidden=true;}});
}

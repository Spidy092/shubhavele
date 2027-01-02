// Private manual planning, available only from an exact owned-detail capability.
// No browser configuration, auto opt-in, payment, RSVP or guest-list import.
const modules=['tasks','seating','accommodation','budgets'];
const labels={tasks:'Tasks',seating:'Seating',accommodation:'Accommodation',budgets:'Budget'};
const itemLabels={tasks:'Task',seating:'Seat / table note',accommodation:'Accommodation note',budgets:'Budget item'};
const byId=id=>document.getElementById(id);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const nn=n=>Number.isSafeInteger(n)&&n>=0;
const pos=n=>nn(n)&&n>0;
const ref=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x);
const budget=m=>m==='budgets';
const limitsValid=(m,v)=>exact(v,budget(m)?['entryLimit','labelLimit','currency','minorUnitPrecision','amountLimitMinor']:['entryLimit','labelLimit'])
 && pos(v.entryLimit)&&pos(v.labelLimit)&&(!budget(m)||typeof v.currency==='string'&&/^[A-Z]{3}$/.test(v.currency)&&nn(v.minorUnitPrecision)&&v.minorUnitPrecision<=9&&pos(v.amountLimitMinor));
const descriptor=(m,v)=>exact(v,['available','state','configRef','limits'])&&v.available===true&&v.state==='configured'&&ref(v.configRef)&&limitsValid(m,v.limits);
const unavailable=v=>exact(v,['available','state'])&&v.available===false&&['disabled','incomplete','unavailable','configuration_changed'].includes(v.state);
const statusLabel={disabled:'Disabled',incomplete:'Configuration incomplete',unavailable:'Unavailable',configuration_changed:'Configuration changed'};
function sameOffer(m,a,b){
 if(descriptor(m,a)&&descriptor(m,b))return a.configRef===b.configRef&&Object.keys(a.limits).every(k=>a.limits[k]===b.limits[k]);
 return unavailable(a)&&unavailable(b)&&a.state===b.state;
}
function capability(v){
 if(!exact(v,['modules'])||!exact(v.modules,modules)||!modules.every(m=>descriptor(m,v.modules[m])||unavailable(v.modules[m])))return null;
 return v.modules;
}
// A trusted owned-detail adapter may copy only the existing validated marker.
export function normalizeCustomerPlanningMarker(value){
 const offered=capability(value);if(!offered)return null;
 return {modules:Object.fromEntries(modules.map(m=>[m,descriptor(m,offered[m])?
  {...offered[m],limits:{...offered[m].limits}}:{...offered[m]}]))};
}
function validItems(m,rows,limits=null){
 if(!Array.isArray(rows)||limits&&rows.length>limits.entryLimit)return false;
 const seen=new Set();let total=0n;
 for(const r of rows){
  if(!exact(r,m==='tasks'?['id','label','done']:budget(m)?['id','label','amountMinor']:['id','label'])||!uuid(r.id)||seen.has(r.id)||typeof r.label!=='string'||!r.label.trim()||/[\u0000-\u001f\u007f]/.test(r.label)||limits&&r.label.length>limits.labelLimit)return false;
  seen.add(r.id);
  if(m==='tasks'&&typeof r.done!=='boolean')return false;
  if(budget(m)){if(!nn(r.amountMinor))return false;total+=BigInt(r.amountMinor);}
 }
 return total<=BigInt(Number.MAX_SAFE_INTEGER)&&(!limits||!budget(m)||total<=BigInt(limits.amountLimitMinor));
}
function total(rows){return rows.reduce((n,r)=>n+BigInt(r.amountMinor),0n);}
function validRecord(m,v){
 const keys=['available','state','module','configRef','limits','version','selected','hasSavedItems','withinCurrentLimits','items'];
 if(budget(m)&&v?.selected===true)keys.push('totalAmountMinor');
 return exact(v,keys)&&v.available===true&&v.state==='configured'&&v.module===m&&ref(v.configRef)&&limitsValid(m,v.limits)&&nn(v.version)&&
  typeof v.selected==='boolean'&&typeof v.hasSavedItems==='boolean'&&typeof v.withinCurrentLimits==='boolean'&&validItems(m,v.items)&&
  (v.version!==0||!v.selected&&!v.hasSavedItems)&&(!v.selected?v.items.length===0:v.hasSavedItems===(v.items.length>0)&&v.withinCurrentLimits===validItems(m,v.items,v.limits))&&
  (!budget(m)||!v.selected||nn(v.totalAmountMinor)&&BigInt(v.totalAmountMinor)===total(v.items));
}
const clone=items=>items.map(x=>({...x}));
const sameItems=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function formatMinor(n,places){
 const s=String(n).padStart(places+1,'0');return places?s.slice(0,-places)+'.'+s.slice(-places):s;
}
function parseAmount(text,places){
 const pattern=places?new RegExp('^[0-9]+(?:\\.[0-9]{1,'+places+'})?$'):/^[0-9]+$/;
 if(typeof text!=='string'||text.length>32||!pattern.test(text))return null;
 const [whole,fraction='']=text.split('.');
 const n=BigInt(whole)*10n**BigInt(places)+BigInt((fraction.padEnd(places,'0')||'0'));
 return n<=BigInt(Number.MAX_SAFE_INTEGER)?Number(n):null;
}
function node(tag,text='',cls=''){const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;}
function button(label,handler){const b=node('button',label,'studio-button');b.type='button';b.addEventListener('click',handler);return b;}
const sameScope=(a,b)=>Boolean(a&&b&&a.inv===b.inv&&a.ownerId===b.ownerId&&a.invitationId===b.invitationId&&a.selection===b.selection);
const leaseKey=(c,m)=>c&&m?JSON.stringify([c.ownerId,c.invitationId,m]):null;
const planningWaitMs=10000;

export function createCustomerPlanningController({readContext,api,refreshMarker,confirmLeave=message=>window.confirm(message)}){
 const panel=byId('customer-planning-panel'),choices=byId('customer-planning-modules'),detail=byId('customer-planning-detail'),heading=byId('customer-planning-tool-heading'),
  note=byId('customer-planning-status'),limits=byId('customer-planning-limits'),items=byId('customer-planning-items'),summary=byId('customer-planning-total'),
  select=byId('customer-planning-select'),add=byId('customer-planning-add'),save=byId('customer-planning-save'),check=byId('customer-planning-check'),discard=byId('customer-planning-discard');
 if(![panel,choices,detail,heading,note,limits,items,summary,select,add,save,check,discard].every(Boolean))return null;
 let context=null,active=null,data=null,draft=[],amountText=new Map(),dirty=false,loading=false,mutating=false,needsCheck=false,conflict=false,sequence=0,
  suppressed=new Set(),scopeDenied=false,message='',attempt=null,refreshRequired=false;
 // A timed-out UI wait does not cancel the original POST. Keep its opaque
 // exact-scope lease until the actual original promise settles, even if the
 // customer leaves/reopens the invitation. It contains no planning values.
 const leases=new Map();
 const leaseFor=(c=context,m=active)=>leases.get(leaseKey(c,m));
 const hide=(e,v=true)=>{e.hidden=v;};
 const resetTool=()=>{sequence++;active=null;data=null;draft=[];amountText.clear();dirty=false;loading=false;mutating=false;needsCheck=false;conflict=false;attempt=null;refreshRequired=false;message='';};
 const clear=()=>{resetTool();context=null;suppressed.clear();scopeDenied=false;wipeDOM();hide(panel);};
 const wipeDOM=()=>{choices.replaceChildren();items.replaceChildren();heading.textContent='';note.textContent='';limits.textContent='';summary.textContent='';hide(detail);};
 const scopeNow=()=>{const c=readContext();return c&&capability(c.marker)?c:null;};
 const canShow=c=>Boolean(c?.ready&&sameScope(c,context)&&c.epoch===context.epoch);
 const fresh=()=>{
  const c=scopeNow();
  return canShow(c)&&(!active||sameOffer(active,capability(c.marker)[active],capability(context.marker)[active]))?c:null;
 };
 const validDraft=()=>Boolean(data&&validItems(active,draft,data.limits));
 const editable=()=>Boolean(fresh()&&data?.selected&&!loading&&!mutating&&!needsCheck&&!conflict&&!leaseFor());
 const pending=()=>dirty||mutating||Boolean(attempt)||Boolean(leaseFor());
 function reconcileContext(){
  const c=scopeNow();
  if(!c){clear();return null;}
  if(!sameScope(c,context)){
   resetTool();suppressed.clear();scopeDenied=false;context=c;
  }else{
   const before=capability(context.marker),after=capability(c.marker);
   const changed=modules.filter(m=>!sameOffer(m,before[m],after[m]));
   if(!scopeDenied)for(const m of changed)suppressed.delete(m);
   const activeChanged=active&&changed.includes(active);
   if(activeChanged)refreshRequired=false;
   if(c.epoch!==context.epoch||(!c.ready&&context.ready)||activeChanged){
    sequence++;loading=false;mutating=false;
    if(active){
     needsCheck=true;
     message=activeChanged?'Planning configuration changed. Check saved planning before editing.'+(dirty||attempt?' Your staged entries are kept in this tab.':''):
      dirty||attempt?'Account checked again. Your unsaved planning is kept in this tab; check saved planning before editing.':'Check saved planning again before editing.';
    }
   }
   context=c;
  }
  if(!c.ready){wipeDOM();hide(panel);return null;}
  const available=capability(c.marker);
  if(active&&!descriptor(active,available[active])){
   const m=active,state=available[m].state,uncertain=Boolean(leaseFor()||attempt);
   resetTool();
   message=labels[m]+' — '+statusLabel[state]+'. No new planning change will be sent.'+
    (uncertain?' An earlier request may have been saved; check when the tool is available.':'');
  }
  return available;
 }
 function paintControls(){
  const live=editable(),hasData=Boolean(data&&!needsCheck),selected=hasData&&data.selected;
  heading.textContent=active?labels[active]:'';
  note.textContent=message;
  hide(detail,!active);
  hide(select,!hasData||conflict);select.disabled=loading||mutating||Boolean(leaseFor());select.textContent=data?.selected?'Hide this tool':'Choose this tool';
  hide(add,!selected||conflict);add.disabled=!live||draft.length>=data?.limits.entryLimit;
  hide(save,!selected||conflict);save.disabled=!live||!dirty||!validDraft();
  hide(check,!active);check.disabled=loading||mutating;check.textContent=refreshRequired&&typeof refreshMarker==='function'?'Refresh planning availability':'Check saved planning';
  hide(discard,!conflict);discard.disabled=loading||mutating||Boolean(leaseFor());
  hide(items,!selected);items.inert=!live;
  if(!hasData){limits.textContent='';summary.textContent='';return;}
  const l=data.limits;
  limits.textContent='Up to '+l.entryLimit+' entries, '+l.labelLimit+' characters per label.'+
   (budget(active)?' Total limit '+l.currency+' '+formatMinor(l.amountLimitMinor,l.minorUnitPrecision)+'.':'')+
   (!data.withinCurrentLimits?' Saved entries exceed the current limits. Adjust them before saving.':'')+
   (!data.selected&&data.hasSavedItems?' Saved entries are retained while the tool is hidden.':'');
  const draftTotal=selected&&budget(active)&&draft.every(x=>nn(x.amountMinor))?total(draft):null;
  summary.textContent=selected&&budget(active)?(draftTotal!==null?
    'Total: '+l.currency+' '+formatMinor(draftTotal.toString(),l.minorUnitPrecision)+
    (live&&draftTotal>BigInt(l.amountLimitMinor)?'. Reduce the total to '+l.currency+' '+formatMinor(l.amountLimitMinor,l.minorUnitPrecision)+' or less to save.':''):
    'Enter valid amounts to calculate the total.'):'';
 }
 function updateInput(){dirty=!sameItems(draft,data.items);message=dirty?'Unsaved planning changes.':'Saved planning is current.';paintControls();}
 function drawRows(){
  items.replaceChildren();
  if(!data?.selected||needsCheck)return;
  const l=data.limits;
  for(const [index,row] of draft.entries()){
   const card=node('li','','studio-form');card.dataset.planningItem=row.id;
   const label=node('label',itemLabels[active]+' '+(index+1));
   const field=node('input');field.type='text';field.value=row.label;if(l.labelLimit<=2147483647)field.maxLength=l.labelLimit;
   label.append(field);card.append(label);
   let labelGuidance=()=>{};
   {
    // All planning modules share the existing nonblank-label validation.
    const guidanceKind=active==='tasks'?'task':active==='budgets'?'budget':active;
    const guidance=node('p','','studio-small studio-error');guidance.id='customer-planning-'+guidanceKind+'-label-error-'+(index+1);guidance.hidden=true;guidance.setAttribute('role','status');
    card.append(guidance);
    let marked=false;
    labelGuidance=()=>{
     const invalid=row.label.length>0&&!row.label.trim();
     const refs=new Set((field.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean));
     if(invalid){
      const message=active==='tasks'?'Enter a task label that is not blank.':
       'Enter a nonblank label for this '+itemLabels[active].toLowerCase()+'.';
      if(guidance.textContent!==message)guidance.textContent=message;
      guidance.hidden=false;field.setAttribute('aria-invalid','true');refs.add(guidance.id);marked=true;
     }else{
      guidance.hidden=true;guidance.textContent='';if(marked)field.removeAttribute('aria-invalid');refs.delete(guidance.id);marked=false;
     }
     if(refs.size)field.setAttribute('aria-describedby',[...refs].join(' '));else field.removeAttribute('aria-describedby');
    };
    labelGuidance();
   }
   field.addEventListener('input',()=>{if(!editable())return;row.label=field.value;labelGuidance();updateInput();});
   if(active==='tasks'){
    const label=node('label','Done','studio-check');const field=node('input');field.type='checkbox';field.checked=row.done;
    if(draft.length>1)field.setAttribute('aria-label','Done — Task '+(index+1));
    field.addEventListener('change',()=>{if(!editable())return;row.done=field.checked;updateInput();});label.prepend(field);card.append(label);
   }
   if(budget(active)){
    const label=node('label','Amount ('+l.currency+')');const field=node('input');field.type='text';field.inputMode=l.minorUnitPrecision?'decimal':'numeric';
    if(draft.length>1)field.setAttribute('aria-label','Amount ('+l.currency+') — Budget item '+(index+1));
    field.value=amountText.get(row.id)??formatMinor(row.amountMinor??0,l.minorUnitPrecision);
    const guidance=node('p','','studio-small studio-error');guidance.id='customer-planning-budget-amount-error-'+(index+1);guidance.hidden=true;guidance.setAttribute('role','status');
    let marked=false;
    const amountGuidance=()=>{
     const invalid=row.amountMinor===null;
     const refs=new Set((field.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean));
     if(invalid){
      const message=l.minorUnitPrecision===0?'Enter a valid non-negative amount using whole numbers.':'Enter a valid non-negative amount with up to '+l.minorUnitPrecision+' decimal '+(l.minorUnitPrecision===1?'place.':'places.');
      if(guidance.textContent!==message)guidance.textContent=message;
      guidance.hidden=false;field.setAttribute('aria-invalid','true');refs.add(guidance.id);marked=true;
     }else{
      guidance.hidden=true;guidance.textContent='';if(marked)field.removeAttribute('aria-invalid');refs.delete(guidance.id);marked=false;
     }
     if(refs.size)field.setAttribute('aria-describedby',[...refs].join(' '));else field.removeAttribute('aria-describedby');
    };
    field.addEventListener('input',()=>{if(!editable())return;amountText.set(row.id,field.value);row.amountMinor=parseAmount(field.value,l.minorUnitPrecision);amountGuidance();updateInput();});label.append(field);card.append(label,guidance);amountGuidance();
   }
   const remove=button('Remove '+itemLabels[active].toLowerCase()+' '+(index+1),()=>{
    if(!editable())return;draft=draft.filter(x=>x!==row);amountText.delete(row.id);drawRows();updateInput();add.focus();
   });card.append(remove);items.append(card);
  }
  if(!draft.length)items.append(node('li','No entries yet.','studio-small'));
 }
 function render(){
  const offered=reconcileContext();if(!offered)return;
  hide(panel,false);choices.replaceChildren();
  for(const m of scopeDenied?[]:modules){
   if(descriptor(m,offered[m])&&!suppressed.has(m)){
    const b=button(labels[m],()=>void open(m));b.dataset.planningModule=m;b.setAttribute('aria-pressed',String(m===active));b.disabled=mutating;choices.append(b);
   }else{
    // A present, validated owner-detail marker may describe unavailable
    // modules. No marker means no panel, and no unavailable item is actionable.
    const suffix=unavailable(offered[m])?statusLabel[offered[m].state]:'Unavailable — reopen invitation to check';
    choices.append(node('span',labels[m]+' — '+suffix,'studio-small'));
   }
  }
  drawRows();paintControls();
 }
 const path=(c,m)=>'/api/invitations/'+encodeURIComponent(c.invitationId)+'/planning/'+m;
 const current=(c,m,seq)=>Boolean(fresh()&&sameScope(c,context)&&c.epoch===context.epoch&&active===m&&sequence===seq);
 function denied(error){return [401,403,404].includes(error?.status)||error?.data?.error==='planning_account_changed';}
 function denyCurrent(){resetTool();scopeDenied=true;for(const m of modules)suppressed.add(m);message='Planning is unavailable for this account. Reopen the invitation to check availability.';render();}
 function accept(v,{read=false}={}){
  if(unavailable(v)){
   const m=active,uncertain=Boolean(leaseFor()||attempt);resetTool();suppressed.add(m);
   message=labels[m]+' — '+statusLabel[v.state]+'. Reopen the invitation to check availability.'+
    (uncertain?' An earlier request may have been saved.':'');return;
  }
  if(!validRecord(active,v))throw Error('Invalid planning response');
  const c=fresh(),offered=c&&capability(c.marker)[active];
  const replyOffer={available:v.available,state:v.state,configRef:v.configRef,limits:v.limits};
  // A well-shaped response is not a fresh owner-detail capability. Do not
  // replace the current descriptor or clear staged values when they differ.
  if(!offered||!sameOffer(active,offered,replyOffer))throw Object.assign(Error('Planning configuration differs from current invitation'),{code:'planning_marker_changed'});
  const old=data,retained=dirty,oldDraft=draft;
  const keep=read&&retained&&v.selected&&old?.version===v.version&&old.configRef===v.configRef;
  const matched=read&&retained&&v.selected&&sameItems(oldDraft,v.items);
  const collided=read&&retained&&!keep&&!matched;
  data=v;attempt=null;needsCheck=false;refreshRequired=false;conflict=collided;
  if(keep||collided){draft=oldDraft;dirty=true;}
  else{draft=clone(v.items);amountText.clear();dirty=false;}
  message=collided?'Saved planning changed. Your staged entries are kept locally. Discard them to load the current saved version.':
   keep?'Saved version checked. Your unsaved entries are still here.':v.selected?'Saved planning is current.':'This tool is hidden. Choose it to use its retained entries.';
  if(read&&leaseFor())message+=' An earlier planning request is still pending. No new change can be sent until it settles.';
 }
 async function fetchCurrent(){
  const c=fresh(),m=active;if(!c||!m||loading||mutating)return;
  const seq=++sequence;loading=true;message='Checking saved planning…';render();
  let timer;
  try{
   const v=await Promise.race([api(path(c,m)),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Planning read wait elapsed')),planningWaitMs);})]);
   if(!current(c,m,seq))return;accept(v,{read:true});if(!active)render();
  }
  catch(error){
   if(!current(c,m,seq))return;
   if(denied(error)){denyCurrent();}
   else{
    needsCheck=true;
    if(error?.code==='planning_marker_changed')refreshRequired=true;
    message=error?.code==='planning_marker_changed'?'Planning configuration differs from this invitation. '+(typeof refreshMarker==='function'?'Refresh planning availability before editing.':'Reopen the invitation to check current availability.'):
     'Could not check saved planning. Try Check saved planning again.';
    if(dirty&&error?.code==='planning_marker_changed')message+=' Your staged entries are kept in this tab.';
   }
  }
  finally{clearTimeout(timer);if(current(c,m,seq)||context===c&&sequence===seq){loading=false;render();}}
 }
 // Only an explicit recheck after a mismatch uses the trusted owned-detail
 // reader. It must not write the draft, replace the invitation, or infer a
 // marker from planning DTOs. The optional callback fences its own GET and
 // calls stillCurrent immediately before applying only the normalized marker.
 async function recheck(){
  if(!refreshRequired||typeof refreshMarker!=='function')return fetchCurrent();
  const c=fresh(),m=active;if(!c||!m||loading||mutating)return;
  const seq=++sequence;loading=true;message='Checking current planning availability…';render();
  const sameRefresh=()=>{const now=readContext();return Boolean(now?.ready&&sameScope(c,now)&&now.epoch===c.epoch&&active===m&&sequence===seq);};
  const stillCurrent=()=>Boolean(sameRefresh()&&fresh());
  let applied,timer;
  try{
   applied=await Promise.race([refreshMarker(c,stillCurrent),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Planning availability wait elapsed')),planningWaitMs);})]);
  }catch(error){
   if(!sameRefresh())return;
   sequence++;loading=false;needsCheck=true;
   if(denied(error)){denyCurrent();return;}
   message='Could not refresh planning availability. Try again.'+(dirty||attempt?' Your staged entries are kept in this tab.':'');render();return;
  }finally{clearTimeout(timer);}
  if(!sameRefresh())return;
  loading=false;
  if(applied!==true){needsCheck=true;message='Could not confirm current planning availability. Try again.'+(dirty||attempt?' Your staged entries are kept in this tab.':'');render();return;}
  refreshRequired=false;render();
  // An absent, disabled or invalid marker clears the affected UI. A new
  // configured marker still requires a matching explicit planning read.
  if(active===m&&fresh())await fetchCurrent();
 }
 function allowLeave(){
  if(mutating){message='Wait for the planning request to finish.';paintControls();return false;}
  if(!pending())return true;
  if(!confirmLeave('Leave this planning tool? Unsaved entries will be discarded. An unconfirmed request may already be saved.'))return false;
  resetTool();render();return true;
 }
 async function open(m){
  const c=fresh();if(!c||!descriptor(m,capability(c.marker)?.[m])||suppressed.has(m))return;
  if(m===active){if(needsCheck)await recheck();return;}
  if(!allowLeave())return;resetTool();active=m;render();heading.focus();await fetchCurrent();
 }
 async function write(action){
  const c=fresh(),m=active;if(!c||!m||!data||loading||mutating||needsCheck||conflict||leaseFor(c,m))return;
  if(action==='save'&&(!editable()||!dirty||!validDraft()))return;
  if(action==='select'&&dirty&&!confirmLeave('Hide this planning tool and discard unsaved entries? Saved entries will be retained.'))return;
  const body={action,version:data.version,configRef:data.configRef,expectedOwnerId:c.ownerId,...(action==='select'?{selected:!data.selected}:{items:clone(draft)})};
  const seq=++sequence,key=leaseKey(c,m),lease={};
  leases.set(key,lease);mutating=true;attempt=body;message=action==='save'?'Saving planning…':'Updating tool…';render();
  const wait=setTimeout(()=>{
   if(!current(c,m,seq))return;
   mutating=false;needsCheck=true;
   message='Could not confirm the planning change yet. Check saved planning, or leave this tool. The earlier request is still pending; no new change can be sent.';
   render();
  },planningWaitMs);
  try{
   const v=await api(path(c,m),{method:'POST',json:body});if(!current(c,m,seq))return;
   if(!validRecord(m,v)||v.configRef!==body.configRef||v.version!==body.version+1||
     (action==='select'?v.selected!==body.selected:!v.selected||!sameItems(v.items,body.items)))throw Error('Unconfirmed planning write');
   accept(v);
   message=action==='save'?'Planning saved.':v.selected?'Tool chosen.':'Tool hidden. Saved entries retained.';
  }catch(error){
   if(!current(c,m,seq))return;
   if(denied(error)){denyCurrent();}
   else{
    needsCheck=true;
    if(error?.code==='planning_marker_changed')refreshRequired=true;
    message=error?.code==='planning_marker_changed'?'Could not confirm the planning change: configuration differs from this invitation. '+(typeof refreshMarker==='function'?'Refresh planning availability before editing.':'Reopen the invitation to check current availability.')+' Your staged entries are kept in this tab.':
     'Could not confirm the planning change. Check saved planning before trying again. Your unsaved entries are kept in this tab.';
   }
  }finally{
   clearTimeout(wait);
   if(leases.get(key)===lease)leases.delete(key);
   if(current(c,m,seq)){mutating=false;render();}
   else{
    // A check or selection after the deadline invalidates the old receipt.
    // If this exact scope is open again, a new explicit GET is required; a
    // GET begun before settlement may not confirm the post-settlement state.
    const now=scopeNow();
    if(now&&leaseKey(now,active)===key){
     sequence++;loading=false;mutating=false;needsCheck=true;
     message='The earlier planning request has settled. Check saved planning again to confirm the current result.';
     render();
    }
   }
  }
 }
 select.addEventListener('click',async()=>{
  // The existing write temporarily disables this exact focused selector.
  // Restore it only after a confirmed same-scope Choose/Hide; no navigation
  // or focus change while the actual request waits may be overridden.
  const c=fresh(),m=active,before=data;
  if(!c||!m||!before||document.hidden||document.activeElement!==select){await write('select');return;}
  let moved=false;
  const watchFocus=e=>{if(e.target!==select&&e.target!==document.body)moved=true;};
  const watchPointer=()=>{moved=true;};
  const watchKey=e=>{if(['Tab','PageUp','PageDown','Home','End','ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key))moved=true;};
  document.addEventListener('focusin',watchFocus);
  document.addEventListener('pointerdown',watchPointer,true);
  document.addEventListener('wheel',watchPointer,true);
  document.addEventListener('keydown',watchKey,true);
  document.addEventListener('visibilitychange',watchPointer);
  window.addEventListener('blur',watchPointer);
  const seq=sequence+1;
  try{
   await write('select');
   if(!moved&&!document.hidden&&current(c,m,seq)&&data&&data.version===before.version+1&&
      data.configRef===before.configRef&&data.selected===!before.selected&&
      !loading&&!mutating&&!needsCheck&&!conflict&&!leaseFor()&&!panel.hidden&&!detail.hidden&&!select.hidden&&!select.disabled&&
      (document.activeElement===select||document.activeElement===document.body))select.focus({preventScroll:true});
  }finally{
   document.removeEventListener('focusin',watchFocus);
   document.removeEventListener('pointerdown',watchPointer,true);
   document.removeEventListener('wheel',watchPointer,true);
   document.removeEventListener('keydown',watchKey,true);
   document.removeEventListener('visibilitychange',watchPointer);
   window.removeEventListener('blur',watchPointer);
  }
 });
 save.addEventListener('click',()=>void write('save'));
 check.addEventListener('click',async()=>{
  // A normal explicit check disables the focused button while its GET is
  // pending. Restore that exact keyboard position only for this request.
  // Availability refresh has its separate owner-detail/marker lifecycle.
  const c=fresh(),m=active;
  if(!c||!m||loading||mutating||document.activeElement!==check||
     (refreshRequired&&typeof refreshMarker==='function')){await recheck();return;}
  let moved=false;
  const watchFocus=e=>{if(e.target!==check&&e.target!==document.body)moved=true;};
  const watchPointer=()=>{moved=true;};
  const watchKey=e=>{if(['Tab','PageUp','PageDown','Home','End','ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key))moved=true;};
  document.addEventListener('focusin',watchFocus);
  document.addEventListener('pointerdown',watchPointer,true);
  document.addEventListener('wheel',watchPointer,true);
  document.addEventListener('keydown',watchKey,true);
  const seq=sequence+1;
  try{
   await recheck();
   if(!moved&&current(c,m,seq)&&!panel.hidden&&!detail.hidden&&!check.hidden&&!check.disabled&&
      (document.activeElement===check||document.activeElement===document.body))check.focus();
  }finally{
   document.removeEventListener('focusin',watchFocus);
   document.removeEventListener('pointerdown',watchPointer,true);
   document.removeEventListener('wheel',watchPointer,true);
   document.removeEventListener('keydown',watchKey,true);
  }
 });
 discard.addEventListener('click',()=>{if(!fresh()||!conflict||leaseFor()||!confirmLeave('Discard your staged planning entries and load the current saved version?'))return;draft=clone(data.items);amountText.clear();dirty=false;conflict=false;message='Current saved planning loaded.';render();});
 add.addEventListener('click',()=>{
  if(!editable()||draft.length>=data.limits.entryLimit)return;
  const id=crypto.randomUUID();draft.push({id,label:'',...(active==='tasks'?{done:false}:budget(active)?{amountMinor:0}:{})});
  drawRows();updateInput();items.querySelector('[data-planning-item="'+id+'"] input')?.focus();
 });
 return {render,guardNavigation:allowLeave,hasPending:pending,clear};
}

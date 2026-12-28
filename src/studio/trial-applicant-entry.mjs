// Local explicit own-receipt read only. No request discovery, application, policy or authority.
const root=document.getElementById('trial-receipt-lookup'), panel=document.getElementById('guest-workspace');
if(root&&panel&&location.origin===root.dataset.localOrigin&&/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(location.origin)&&location.pathname==='/app/'&&!location.search&&!location.hash){
 const get=id=>document.getElementById(id);
 const form=get('trial-lookup-form'),input=get('trial-lookup-id'),button=get('trial-lookup-submit'),receipt=get('trial-lookup-receipt'),heading=get('trial-receipt-heading'),status=get('trial-lookup-status'),error=get('trial-lookup-error');
 const idPattern=/^[A-Za-z0-9_-]{1,128}$/;
 const owner=()=>panel.dataset.sessionState==='verified'&&panel.dataset.accountId?panel.dataset.accountId:null;
 let epoch=0,abort=null;
 const put=(key,value)=>root.querySelector('[data-trial-field="'+key+'"]').textContent=value;
 const clear=()=>{receipt.hidden=true;for(const el of root.querySelectorAll('[data-trial-field]'))el.textContent='';get('trial-policy-terms').hidden=true;get('trial-policy-unavailable').hidden=true};
 const sayError=value=>{error.textContent=value;error.hidden=!value;};
 const reset=()=>{epoch++;abort?.abort();abort=null;clear();sayError('');status.textContent='';button.disabled=false;input.readOnly=false};
 const conceal=()=>{reset();form.reset();root.hidden=true};
 async function getJSON(path,signal){
  // Bound each ordinary read, including JSON body consumption. The parent
  // controller still cancels immediately when the verified context changes.
  const controller=new AbortController(),cancel=()=>controller.abort();
  if(signal.aborted)cancel();else signal.addEventListener('abort',cancel,{once:true});
  let timedOut=false;
  const deadline=setTimeout(()=>{timedOut=true;cancel()},10000);
  try{
   const r=await fetch(path,{credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json'},signal:controller.signal});
   if(!r.ok||!(r.headers.get('content-type')||'').includes('application/json'))throw Object.assign(Error('unavailable'),{status:r.status});
   return await r.json();
  }catch(e){
   if(timedOut&&!signal.aborted)throw Object.assign(Error('read timed out'),{readTimedOut:true});
   throw e;
  }finally{clearTimeout(deadline);signal.removeEventListener('abort',cancel)}
 }
 const sessionOwner=async signal=>{
  try{const data=await getJSON('/api/auth/get-session',signal);return typeof data?.user?.id==='string'&&data.user.emailVerified===true?data.user.id:null}
  catch(e){if(e?.readTimedOut)e.sessionReadTimedOut=true;throw e}
 };
 async function refresh(){
  conceal();const expected=owner(),token=epoch;if(!expected||document.hidden)return;
  const controller=new AbortController();abort=controller;
  try{if(await sessionOwner(controller.signal)===expected&&token===epoch&&owner()===expected&&!document.hidden){root.hidden=false;status.textContent='Enter your known request ID.';}}
  catch{}finally{if(token===epoch)abort=null}
 }
 const time=n=>Number.isSafeInteger(n)&&n>=0&&n<=8640000000000000;
 const count=n=>Number.isSafeInteger(n)&&n>0;
 const stamp=n=>new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(n);
 const number=n=>new Intl.NumberFormat(undefined,{maximumFractionDigits:0}).format(n);
 function render(r,id){
  if(!r||r.id!==id||typeof r.studioName!=='string'||!r.studioName.trim()||!['pending_review','rejected'].includes(r.state)||!time(r.createdAt)||r.trialStartedAt!==null||r.trialExpiresAt!==null||r.productionAccessGranted!==false||r.autoPromoted!==false)throw Error('unavailable');
  const p=r.proposedPolicy;
  if(r.policyReceiptState==='recorded_proposed'){
   if(!p||!time(p.observedAt)||p.observedAt<r.createdAt||!count(p.durationDays)||p.durationDays>90||!count(p.storageBytes)||p.storageBytes>107374182400||![p.photoLimit,p.seatLimit,p.projectLimit].every(count))throw Error('unavailable');
   put('observedAt',stamp(p.observedAt));put('durationDays',number(p.durationDays)+' days');for(const k of ['storageBytes','photoLimit','seatLimit','projectLimit'])put(k,number(p[k]));
   get('trial-policy-terms').hidden=false;
  }else if(r.policyReceiptState==='unavailable'&&p===null)get('trial-policy-unavailable').hidden=false;
  else throw Error('unavailable');
  put('id',r.id);put('studioName',r.studioName);put('state',r.state==='pending_review'?'Pending review':'Rejected');put('createdAt',stamp(r.createdAt));
  receipt.hidden=false;
 }
 form.addEventListener('submit',async e=>{
  e.preventDefault();const expected=owner(),id=input.value.trim();reset();
  if(root.hidden||!expected||!idPattern.test(id)){sayError('Enter the complete request ID.');return}
  const token=epoch,controller=new AbortController();abort=controller;button.disabled=true;input.readOnly=true;status.textContent='Checking request status…';
  const still=()=>token===epoch&&owner()===expected&&!document.hidden&&input.value.trim()===id;
  try{
   if(await sessionOwner(controller.signal)!==expected){if(token===epoch)conceal();return}
   if(!still())return;
   const result=await getJSON('/api/studio-trial/requests/'+encodeURIComponent(id),controller.signal);
   if(await sessionOwner(controller.signal)!==expected){if(token===epoch)conceal();return}
   if(!still())return;
   render(result.request,id);status.textContent='Recorded request status updated.';
   if(document.activeElement===button||document.activeElement===input||document.activeElement===document.body)heading.focus();
  }catch(e){if(still()){
   if([401,403].includes(e?.status)||e?.sessionReadTimedOut){conceal();return;}
   try{if(await sessionOwner(controller.signal)!==expected){if(token===epoch)conceal();return}}
   catch{if(token===epoch)conceal();return}
   if(still()){clear();status.textContent='';sayError(e?.readTimedOut?'Request check timed out. Check request status again.':'Could not check this request. Check the ID and try again.');}
  }}
  finally{if(token===epoch){abort=null;button.disabled=false;input.readOnly=false}}
 });
 input.addEventListener('input',reset);
 panel.addEventListener('guest-session',refresh);
 window.addEventListener('pagehide',conceal);
 window.addEventListener('pageshow',e=>{if(e.persisted)void refresh()});
 window.addEventListener('focus',()=>void refresh());
 document.addEventListener('visibilitychange',()=>document.hidden?conceal():void refresh());
 void refresh();
}

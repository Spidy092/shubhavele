// Intentionally contains no private design registry, artwork, fonts or price.
// This module only makes the existing protected normal-app route discoverable
// after the current verified customer identity and exact private capability.
const ORIGIN='https://shubhavele.life',ENTRY='/api/printable/editor/',CAP='/api/printable/capabilities';
export function currentPrintableOwnerEntry(value,owner,now=Date.now()){
 if(!owner||value?.ownerId!==owner||value.evaluation!=='private-owner'||value.delivery!=='private-worker-v1'||value.accountPath!==ENTRY||value.privateDrafts!==true||value.exportAvailable!==false||!Number.isSafeInteger(value.evaluationExpiresMs)||value.evaluationExpiresMs<=now)return null;
 const match=/^.{1,128}:([0-9]{13}):([0-9]{13})(?::[a-f0-9]{64}){5}$/.exec(value.releaseFingerprint||'');
 if(!match||Number(match[2])!==value.evaluationExpiresMs||Number(match[1])>now||Number(match[2])-Number(match[1])>7*86400000)return null;
 return {owner,expires:value.evaluationExpiresMs,fingerprint:value.releaseFingerprint};
}
export function installPrintableOwnerAccountEntry({win=window,doc=document,fetcher=fetch,navigate=path=>location.assign(path)}={}){
 const currentPath=()=>win.location.origin===ORIGIN&&win.location.pathname==='/app/'&&!win.location.search&&!win.location.hash;
 const session=doc.getElementById('guest-workspace'),after=doc.getElementById('studio-status');
 if(!currentPath()||!session||!after||doc.getElementById('printable-owner-account-entry'))return null;
 const root=doc.createElement('section');root.id='printable-owner-account-entry';root.className='studio-card';root.hidden=true;root.inert=true;root.setAttribute('aria-labelledby','printable-owner-title');
 const eyebrow=doc.createElement('p');eyebrow.className='eyebrow';eyebrow.textContent='Paper collection · private evaluation';
 const title=doc.createElement('h2');title.id='printable-owner-title';title.textContent='Printable invitations';
 const note=doc.createElement('p');note.textContent='Personalise an illustrated card and save a private draft in this account. No print order, payment or download is available.';
 const link=doc.createElement('a');link.className='studio-button studio-primary';link.textContent='Open printable cards';
 root.append(eyebrow,title,note,link);after.after(root);
 let epoch=0,abort=null,timer=0,active=null,closed=false;
 const owner=()=>session.dataset.sessionState==='verified'&&session.dataset.accountId?session.dataset.accountId:null;
 function conceal(){epoch++;abort?.abort();abort=null;clearTimeout(timer);active=null;root.hidden=true;root.inert=true;link.removeAttribute('href');}
 async function get(current,signal){
  const response=await fetcher(CAP,{credentials:'same-origin',redirect:'error',cache:'no-store',signal,headers:{Accept:'application/json'}});
  if(!response.ok)return null;return currentPrintableOwnerEntry(await response.json(),current);
 }
 async function refresh(){
  conceal();const current=owner();if(closed||!current||doc.hidden||!currentPath())return;
  const id=epoch,controller=new AbortController();abort=controller;
  const proof=await get(current,controller.signal).catch(()=>null);
  if(closed||id!==epoch||doc.hidden||!currentPath()||owner()!==current||!proof||proof.expires<=Date.now())return;
  active=proof;link.href=ENTRY;root.inert=false;root.hidden=false;timer=setTimeout(conceal,Math.min(proof.expires-Date.now(),2147483647));
 }
 link.addEventListener('click',async e=>{
  e.preventDefault();const previous=active,current=owner();conceal();
  if(closed||!previous||previous.owner!==current||doc.hidden||!currentPath())return;
  const id=epoch,controller=new AbortController();abort=controller;const proof=await get(current,controller.signal).catch(()=>null);
  if(closed||id!==epoch||owner()!==current||!currentPath()||doc.hidden||!proof||proof.expires!==previous.expires||proof.fingerprint!==previous.fingerprint||proof.expires<=Date.now())return;
  navigate(ENTRY);
 });
 const visibility=()=>doc.hidden?conceal():void refresh();
 const listeners=[[session,'guest-session',refresh],[win,'focus',refresh],[win,'pagehide',conceal],[win,'pageshow',refresh],[win,'popstate',refresh],[win,'hashchange',refresh],[doc,'visibilitychange',visibility]];
 for(const [target,event,fn]of listeners)target.addEventListener(event,fn);void refresh();
 return ()=>{closed=true;conceal();for(const [target,event,fn]of listeners)target.removeEventListener(event,fn);root.remove();};
}
if(typeof document!=='undefined')installPrintableOwnerAccountEntry();

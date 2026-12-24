import {mountPrintableAtelier} from './atelier.mjs';
import {printablePrivateClient} from './private-client.mjs';
import {checkedPrintableCapability,localPrintableOrigin,PRINTABLE_ACCOUNT_PATH,PRINTABLE_OWNER_EDITOR_PATH,PRINTABLE_OWNER_ORIGIN} from './normal-entry-contract.mjs';
export async function mountPrintableAccountEntry({root,notice,fontUrls,brandUrl,client=printablePrivateClient(),origin=location.origin,pathname=location.pathname}){
 let dispose=null,closed=false,deadline=null,lastOwner=undefined,releaseFingerprint=undefined,timer=0,periodic=0,generation=0,pending=null,verified=-1;
 const retry=document.createElement('button');retry.type='button';retry.textContent='Recheck printable access';retry.className='studio-button';retry.hidden=true;notice.after(retry);
 const readyText='Private printable preview: no paid quote, payment, print order or public download.';
 const unavailableError=()=>Object.assign(Error('printable_evaluation_expired'),{status:403});
 const staleError=()=>Object.assign(Error('printable_evaluation_recheck_pending'),{status:409});
 function mask(){root.hidden=true;root.inert=true;if(root.contains(document.activeElement))document.activeElement.blur();}
 function show(){
  if(closed||!dispose||document.hidden||verified!==generation||deadline<=Date.now())return;
  notice.textContent=readyText;retry.hidden=true;root.inert=false;root.hidden=false;
 }
 function invalidate(){generation++;verified=-1;pending=null;mask();retry.hidden=true;notice.textContent='Rechecking your printable account access…';}
 function uncertain(){mask();notice.textContent='Printable access could not be verified. Your private card remains hidden until your account is rechecked.';retry.hidden=false;}
 const unavailable=()=>{
  if(closed)return null;closed=true;generation++;pending=null;clearTimeout(timer);clearInterval(periodic);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('guest-session',refresh);window.removeEventListener('pagehide',invalidate);window.removeEventListener('pageshow',pageShow);retry.removeEventListener('click',refresh);retry.hidden=true;
  mask();if(dispose){dispose();dispose=null;root.replaceChildren();}
  notice.textContent='Printable account preview is unavailable here. Return to your Shubhavele account.';return null;
 };
 function capabilities(){
  if(closed)return Promise.reject(unavailableError());
  if(pending)return pending.promise;
  invalidate();const current=generation;
  const task={generation:current,promise:null};pending=task;
  task.promise=(async()=>{
   let value;
   try{value=await client.capabilities();}
   catch(e){
    if(closed||current!==generation)throw staleError();
    if([401,403,404].includes(e?.status)){unavailable();throw e;}
    uncertain();throw e;
   }
   if(closed||current!==generation)throw staleError();
   const checked=checkedPrintableCapability(value);
   // A changed owner, exact design pin or lease never silently transfers the
   // existing account card. Truly anonymous local preview may become the
   // verified named owner after sign-in.
   if(!checked||checked.accountPath!==pathname||(releaseFingerprint!==undefined&&releaseFingerprint!==checked.releaseFingerprint)||(deadline!==null&&deadline!==checked.evaluationExpiresMs)||(lastOwner!==undefined&&lastOwner!==null&&lastOwner!==checked.ownerId)){unavailable();throw unavailableError();}
   deadline=checked.evaluationExpiresMs;lastOwner=checked.ownerId;releaseFingerprint=checked.releaseFingerprint;clearTimeout(timer);
   timer=setTimeout(unavailable,Math.max(0,Math.min(deadline-Date.now(),2147483647)));
   verified=current;show();return value;
  })().finally(()=>{if(pending===task)pending=null;});
  return task.promise;
 }
 const guarded={...client,capabilities};
 async function refresh(){if(closed)return;invalidate();if(document.hidden)return;try{await capabilities();}catch{/* The latest capability alone decides whether to reveal. */}}
 function visibility(){if(document.hidden)invalidate();else void refresh();}
 function pageShow(event){if(event.persisted)void refresh();}
 // Listen before the child atelier registers its focus refresh, so an existing
 // in-flight capability can never validate a new account/navigation epoch.
 window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',visibility);window.addEventListener('guest-session',refresh);window.addEventListener('pagehide',invalidate);window.addEventListener('pageshow',pageShow);retry.addEventListener('click',refresh);
 if(!((pathname===PRINTABLE_ACCOUNT_PATH&&localPrintableOrigin(origin))||(pathname===PRINTABLE_OWNER_EDITOR_PATH&&origin===PRINTABLE_OWNER_ORIGIN)))return unavailable();
 try{
  await capabilities();
  dispose=await mountPrintableAtelier(root,{fontUrls,brandUrl,privateClient:guarded});
  if(closed||deadline<=Date.now()){dispose?.();dispose=null;root.replaceChildren();unavailable();return null;}
  const quote=root.querySelector('#pa-download-state');if(quote)quote.textContent='Pricing and checkout are not released. Preview is free; no downloadable product or print order is available.';
  show();periodic=setInterval(refresh,30000);return unavailable;
 }catch(e){
  // Initial mount has no account content to preserve. In-flight refresh of a
  // mounted editor is handled above and remains masked until current proof.
  unavailable();root.replaceChildren();return null;
 }
}

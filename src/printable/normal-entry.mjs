import {mountPrintableAtelier} from './atelier.mjs';
import {printablePrivateClient} from './private-client.mjs';
import {checkedPrintableCapability,localPrintableOrigin,PRINTABLE_ACCOUNT_PATH} from './normal-entry-contract.mjs';
export async function mountPrintableAccountEntry({root,notice,fontUrls,brandUrl,client=printablePrivateClient(),origin=location.origin,pathname=location.pathname}){
 let dispose=null,closed=false,deadline=null,lastOwner=undefined,timer=0,periodic=0;
 const unavailable=()=>{
  if(closed)return null;closed=true;clearTimeout(timer);clearInterval(periodic);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);
  root.hidden=true;if(dispose){dispose();dispose=null;root.replaceChildren();}
  notice.textContent='Printable account preview is unavailable here. Return to your Shubhavele account.';return null;
 };
 const capabilityChanged=()=>Object.assign(Error('printable_evaluation_expired'),{status:403});
 const guarded={...client,async capabilities(){
  if(closed)throw capabilityChanged();
  let value;
  try{value=await client.capabilities();}
  catch(e){if(e?.message!=='printable_evaluation_not_granted')unavailable();throw e;}
  const checked=checkedPrintableCapability(value);
  // A same-owner lease or pin change requires a new explicit entry, never
  // silently extending a stale mounted private account or rendering it.
  if(!checked||(deadline!==null&&deadline!==checked.evaluationExpiresMs)||(lastOwner!==undefined&&lastOwner!==null&&lastOwner!==checked.ownerId)){unavailable();throw capabilityChanged();}
  deadline=checked.evaluationExpiresMs;lastOwner=checked.ownerId;clearTimeout(timer);
  timer=setTimeout(unavailable,Math.max(0,Math.min(deadline-Date.now(),2147483647)));
  return value;
 }};
 async function refresh(){if(closed)return;try{await guarded.capabilities();}catch{unavailable();}}
 // No editor, candidate photos, prices or private data displayed at wrong host/path.
 if(pathname!==PRINTABLE_ACCOUNT_PATH||!localPrintableOrigin(origin))return unavailable();
 try{
  await guarded.capabilities();
  // Mount while hidden; if authority expired while fonts or identity were
  // loading, discard the entire component rather than briefly exposing it.
  dispose=await mountPrintableAtelier(root,{fontUrls,brandUrl,privateClient:guarded});
  if(closed||deadline<=Date.now()){dispose?.();dispose=null;root.replaceChildren();unavailable();return null;}
  notice.textContent='Private printable preview: no paid quote, payment, print order or public download.';
  root.hidden=false;
  const quote=root.querySelector('#pa-download-state');if(quote)quote.textContent='Pricing and checkout are not released. Preview is free; no downloadable product or print order is available.';
  // Local owner evaluation authority is rechecked periodically and when
  // returning focus; server still fences every data operation independently.
  periodic=setInterval(refresh,30000);window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
  return unavailable;
 }catch{unavailable();root.replaceChildren();return null;}
}

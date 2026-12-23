import {mountGuestDiscoveryStatus} from './discovery-status.mjs';
// onRead/onRequest are scoped by the host. No URL, browser storage, camera, remote code or photo data is used.
export function mountManualDiscovery(container,{onRead,onRequest,onCheckAgain}={}){
  if(!container?.ownerDocument||typeof onRead!=='function'||typeof onRequest!=='function')throw TypeError('Scoped request and status callbacks required');
  const doc=container.ownerDocument,el=tag=>doc.createElement(tag),discovery=el('section'),panel=el('section'),title=el('h3'),detail=el('p'),action=el('button'),back=el('button');
  panel.hidden=true;title.tabIndex=-1;detail.setAttribute('role','status');detail.setAttribute('aria-live','polite');action.type=back.type='button';back.textContent='Back to photo search';
  panel.append(title,detail,action,back);container.replaceChildren(discovery,panel);
  let generation=0,disposed=false,open=false,busy=false,mode='read';
  const view=(state)=>{
    title.textContent='Private photo request';action.hidden=false;action.disabled=false;
    if(state==='not_requested'){detail.textContent='You can ask the studio to help find your photos without using a camera or sending a selfie.';action.textContent='Send my request';mode='request'}
    else if(state==='queued'){detail.textContent='Request received. The studio has not reviewed it yet. No photos have been shared.';action.textContent='Check request status';mode='read'}
    else if(state==='acknowledged'){detail.textContent='The studio has seen your request. This does not mean a photo was found or shared.';action.textContent='Check request status';mode='read'}
    else if(state==='denied'){detail.textContent='This private request is not available with your current event access. Use the event entry supplied by the studio.';action.hidden=true;back.focus();mode='read'}
    else{detail.textContent='We could not confirm the request status. Check its status before trying to send again.';action.textContent='Check request status';mode='read'}
  };
  const run=async kind=>{
    if(disposed||busy||!open)return;
    const stamp=++generation;busy=true;action.disabled=true;action.textContent=kind==='request'?'Sending…':'Checking…';detail.textContent=kind==='request'?'Sending your private request.':'Checking your private request.';
    try{
      const reply=await(kind==='request'?onRequest():onRead());if(stamp!==generation)return;
      // Denials and unrecognized responses never leak exception text or produce a success state.
      const allowed=kind==='request'?['queued','acknowledged']:['not_requested','queued','acknowledged'];view(allowed.includes(reply?.state)?reply.state:'unknown');
    }catch(e){if(stamp===generation)view(e?.code==='not_available'?'denied':'unknown')}
    finally{if(stamp===generation)busy=false}
  };
  const update=mountGuestDiscoveryStatus(discovery,{onCheckAgain,onManual:()=>{
    if(disposed)return;open=true;panel.hidden=false;discovery.hidden=true;title.textContent='Private photo request';title.focus();action.hidden=false;run('read');
  }});
  action.onclick=()=>run(mode);
  back.onclick=()=>{generation++;busy=false;open=false;panel.hidden=true;discovery.hidden=false;detail.textContent='';discovery.querySelector('button')?.focus()};
  return {update,dispose(){disposed=true;generation++;open=false;container.replaceChildren()}};
}

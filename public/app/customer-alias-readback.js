// Explicit local Customer reservation readback only. The opaque published
// invitation link/QR remains its own independent authority; this module never
// supplies a URL, binding, availability, claim, rename, DNS or guest action.
const label=v=>typeof v==='string'&&/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.exec(v)?.[0]===v&&!v.startsWith('xn--');
const exact=(v,keys)=>Boolean(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys.slice().sort().join(','));
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.exec(v)?.[0]===v;
export function localAliasOrigin(v){
 try{const u=new URL(v);return u.origin===v&&u.protocol==='https:'&&['localhost','127.0.0.1'].includes(u.hostname);}catch{return false;}
}
export function customerAliasReadbackPresentation(dto,{local=false,origin='',current=false}={}){
 if(local!==true||current!==true||!localAliasOrigin(origin))return null;
 if(!exact(dto,['contract','state','hostname','mappingVersion'])||dto.contract!=='local-customer-alias-readback/v1'||
    !['reserved','retired'].includes(dto.state)||dto.mappingVersion!==(dto.state==='reserved'?1:2)||typeof dto.hostname!=='string')return null;
 const parts=dto.hostname.split('.');
 // The native rehearsal namespace is one lowercase label plus .test. The
 // projected hostname is exactly one additional label. No real domain,
 // Unicode/punycode, scheme, path, query, trailing dot or port is accepted.
 if(parts.length!==3||parts[2]!=='test'||!label(parts[0])||!label(parts[1]))return null;
 return Object.freeze({state:dto.state,hostname:dto.hostname,mappingVersion:dto.mappingVersion,
  notice:dto.state==='reserved'?'Reserved test name; it is not a guest link.':'Retired test name; it cannot be reused in this fixture.'});
}
const scope=c=>Boolean(c&&c.ready===true&&c.localAliasReadback===true&&c.inv&&c.inv.id===c.invitationId&&uuid(c.invitationId)&&
 typeof c.ownerId==='string'&&c.ownerId&&Number.isSafeInteger(c.epoch)&&Number.isSafeInteger(c.selection)&&Number.isSafeInteger(c.publicationRevision));
const same=(a,b)=>scope(a)&&scope(b)&&a.inv===b.inv&&a.invitationId===b.invitationId&&a.ownerId===b.ownerId&&a.epoch===b.epoch&&a.selection===b.selection&&a.publicationRevision===b.publicationRevision;
export function createCustomerAliasReadbackController({panel,readContext,readAlias}){
 const disabled=Object.freeze({render(){},dispose(){}});
 const doc=panel?.ownerDocument,origin=panel?.dataset?.localOrigin;
 if(!panel||!doc||!localAliasOrigin(origin)||origin!==doc.defaultView.location.origin||typeof readContext!=='function'||typeof readAlias!=='function'){
   if(panel){panel.hidden=true;panel.replaceChildren();}
   return disabled;
 }
 const node=(name,text='',className='')=>{const el=doc.createElement(name);el.textContent=text;if(className)el.className=className;return el;};
 const heading=node('h3','Test reservation status');heading.id='customer-alias-readback-title';
 const intro=node('p','The permanent invitation link is separate. Checking this test reservation does not claim, rename, publish or change it.','studio-small');
 const open=node('button','Check test reservation','studio-button');open.type='button';open.id='customer-alias-readback-check';
 const status=node('p','','studio-small');status.id='customer-alias-readback-status';status.setAttribute('role','status');open.setAttribute('aria-describedby',status.id);
 const result=node('dl','','studio-fields');result.id='customer-alias-readback-result';result.hidden=true;
 const row=(title,id)=>{const group=node('div'),dt=node('dt',title),dd=node('dd');dd.id=id;group.append(dt,dd);result.append(group);return dd;};
 const name=row('Test hostname','customer-alias-readback-hostname'),version=row('Recorded mapping version','customer-alias-readback-version');
 const notice=node('p','','studio-small');notice.id='customer-alias-readback-notice';notice.hidden=true;
 panel.setAttribute('aria-labelledby',heading.id);panel.replaceChildren(heading,intro,open,status,result,notice);
 let serial=0,bound=null,pending=false;
 function clear(){name.textContent='';version.textContent='';notice.textContent='';result.hidden=true;notice.hidden=true;status.textContent='';}
 function reset(){serial++;bound=null;pending=false;clear();}
 function render(){
  const c=readContext();
  if(!scope(c)){reset();panel.hidden=true;open.disabled=true;panel.removeAttribute('aria-busy');return;}
  if(bound&&!same(bound,c))reset();
  panel.hidden=false;open.disabled=pending;panel.setAttribute('aria-busy',String(pending));
 }
 async function check(){
  const c=readContext();if(!scope(c)||pending)return;
  reset();bound=c;const ticket=++serial;pending=true;status.textContent='Checking the current test reservation…';render();
  const current=()=>ticket===serial&&same(c,readContext());
  try{
   const dto=await readAlias(c);
   if(!current())return;
   const projection=customerAliasReadbackPresentation(dto,{local:true,origin,current:true});
   if(!projection){status.textContent='No current test reservation could be confirmed.';return;}
   // textContent only, never href/innerHTML, never QR/copy/share controls.
   name.textContent=projection.hostname;version.textContent=String(projection.mappingVersion);notice.textContent=projection.notice;
   result.hidden=false;notice.hidden=false;status.textContent='Current test reservation checked.';
  }catch{if(current())status.textContent='No current test reservation could be confirmed.';}
  finally{if(ticket===serial){pending=false;render();}}
 }
 open.addEventListener('click',()=>void check());
 return Object.freeze({render,dispose(){reset();panel.hidden=true;open.disabled=true;panel.removeAttribute('aria-busy');}});
}

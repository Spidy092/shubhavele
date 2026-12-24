import {DESIGNS,designById} from './catalog.mjs';
import {SAMPLE,renderCard,esc,loadCardFonts,makeMeasure,preparePortrait,cleanDraft,printGeometry} from './renderer.mjs';
import {canonicalPrintable,validatePrintable} from './private-contract.mjs';
import {exportCard} from './exports.mjs';
const labels=[['title','Event title','text',72],['one','First name','text',64],['two','Second name (optional)','text',64],['date','Date','date',10],['time','Time (optional)','time',5],['venue','Venue (optional)','text',116],['note','Invitation note (optional)','text',100]];
const storage='shv-printable-draft-v1';
const fileName=(d,id,type)=>'shubhavele-'+id+'-'+(type==='pdf'?'draft-proof':'sharing')+'.'+type;
const sample=()=>structuredClone(SAMPLE);
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
function loadDraft(){
 try{const raw=localStorage.getItem(storage);if(!raw)return null;const d=JSON.parse(raw);if(d.version!==1||!designById(d.designId))return null;return {designId:d.designId,draft:cleanDraft(d.draft),bleed:printGeometry(d.bleed).bleed,safeMm:typeof d.safeMm==='number'&&d.safeMm>=0&&d.safeMm<=15?d.safeMm:5};}catch{return null;}
}
export async function mountPrintableAtelier(root,{fontUrls,brandUrl,privateClient=null}){
 const cached=privateClient?null:loadDraft(),state={designId:cached?.designId||DESIGNS[0].id,draft:cached?.draft||sample(),bleed:cached?.bleed??0,safeMm:cached?.safeMm??5};
 let ownerId=null,activeId=null,accountVersion=0,localDraftId=crypto.randomUUID(),accountBusy=false;
 let alive=true,intent=0,renderVersion=0,busy=false,valid=false,fonts='',measure,lastSvg='',hasLocal=Boolean(cached),photoDirty=false;
 root.innerHTML=`<main class="pa-app"><header class="pa-header"><div><span class="pa-kicker">SHUBHAVELE / PAPER COLLECTION</span><h1>Invitations, made for paper.</h1><p>Choose an illustrated card, make it yours, then prepare a print proof.</p></div><span class="pa-badge">Design preview · checkout disabled</span></header>
 <div class="pa-work"><section class="pa-stage" aria-labelledby="pa-preview-title"><div class="pa-stage-head"><div><span class="pa-kicker">CARD FRONT · 5 × 7 IN</span><h2 id="pa-preview-title"></h2><p id="pa-story"></p></div><label class="pa-guide"><input type="checkbox" id="pa-guides"> Margin guide</label></div><div class="pa-board"><div class="pa-paper"><div class="pa-art" aria-label="Invitation artwork"></div><div class="pa-safe" hidden aria-hidden="true"></div></div></div><p class="pa-preview-note" role="status">Loading locally approved artwork fonts…</p><details class="pa-legend"><summary>Read invitation details</summary><p id="pa-readable"></p></details></section>
 <section class="pa-editor" aria-labelledby="pa-editor-title"><span class="pa-kicker">PERSONALISE YOUR CARD</span><h2 id="pa-editor-title">The details are yours.</h2><form class="pa-fields" aria-label="Invitation details">${labels.map(([k,n,type,max])=>`<label ${k==='venue'||k==='note'||k==='title'?'class="pa-wide"':''}><span>${n}</span><input name="${k}" type="${type}" maxlength="${max}" value="${esc(state.draft[k])}" ${['title','one','date'].includes(k)?'required':''} autocomplete="off"></label>`).join('')}</form>
 <details class="pa-photo"><summary>Portrait &amp; crop</summary><p>The artwork works without a photo. Files are resized on this device, never uploaded.</p><label class="pa-file"><span>Add or replace portrait</span><input type="file" accept="image/jpeg,image/png,image/webp" id="pa-photo"></label><div class="pa-crop" hidden><label>Horizontal focus <input type="range" min="0" max="100" step="5" data-crop="focusX" value="${state.draft.focusX}"></label><label>Vertical focus <input type="range" min="0" max="100" step="5" data-crop="focusY" value="${state.draft.focusY}"></label><label>Zoom <input type="range" min="100" max="200" step="5" data-crop="zoom" value="${state.draft.zoom}"></label><button type="button" data-act="remove-photo">Remove portrait</button></div><p id="pa-photo-status" role="status"></p></details>
 <section class="pa-print"><span class="pa-kicker">EXPORT &amp; PRINT CHECK</span><h3>Paper proof, not an order.</h3><label for="pa-bleed">Outer bleed (mm; confirm with your printer)</label><input id="pa-bleed" type="number" min="0" max="5" step=".5" value="${state.bleed}"><p id="pa-dims"></p><label for="pa-safe-mm">Working margin guide (mm)</label><input id="pa-safe-mm" type="number" min="0" max="15" step=".5" value="${state.safeMm}"><p>Guide is a visual aid, not a certified printer margin.</p><p>PDF: 300 PPI raster RGB, trim and bleed boxes. No lab ICC/PDF/X or physical print approval. PNG/JPG: trim-only sharing copies.</p><div class="pa-check-row"><label><input type="checkbox" id="pa-proof-confirm"> I understand this is an RGB draft proof; check lab specifications and rights before printing.</label></div><div class="pa-actions"><button type="button" class="pa-main" data-export="pdf" disabled>Download PDF proof</button><button type="button" data-export="png" disabled>PNG</button><button type="button" data-export="jpg" disabled>JPG</button></div><p id="pa-download-state" role="status"></p></section>
 <section class="pa-draft"><h3>Keep your working copy.</h3><p>Only save on a trusted device. Saving here includes the chosen portrait; no account or server save yet.</p><div class="pa-actions"><button type="button" data-act="save">Save on this device</button><button type="button" data-act="reset">Clear local draft</button></div><p id="pa-save-state" role="status">${hasLocal?'Device draft restored.':'Fictional sample · not saved.'}</p></section></section></div>
 <section class="pa-collection" aria-labelledby="pa-collection-title"><header><span class="pa-kicker">TEN DISTINCT CARD STORIES</span><h2 id="pa-collection-title">Find your paper.</h2><p>Your names and details follow you when changing the artwork.</p></header><div class="pa-swatches" role="group" aria-label="Choose invitation design">${DESIGNS.map((d,i)=>`<button type="button" class="pa-swatch" data-design="${d.id}" aria-pressed="${state.designId===d.id}"><div class="pa-mini" data-mini="${d.id}" aria-hidden="true"></div><div><small aria-hidden="true">${String(i+1).padStart(2,'0')}</small><strong>${esc(d.name)}</strong></div></button>`).join('')}</div></section><footer>Shubhavele · Original vector concepts · local draft proofs only. Final art, language, print rights and commercial release require review.</footer></main>`;
 const $=s=>root.querySelector(s),all=s=>[...root.querySelectorAll(s)];
 // Sequence is catalogue → live design → details & output on all viewports.
 $('.pa-work').before($('.pa-collection'));
 if(brandUrl){const url=new URL(brandUrl,location.href);if(url.origin===location.origin){const brand=document.createElement('img');brand.src=url.href;brand.alt='Shubhavele';brand.className='pa-brand';$('.pa-header>div').prepend(brand);}}
 const setStatus=(s,t)=>{if(alive){const element=$(s);if(element)element.textContent=t;}};
 if(privateClient){
  $('.pa-app').classList.add('pa-private');$('.pa-header p').textContent='Choose an illustrated card, make it yours, and save a private preview.';
  $('.pa-badge').textContent='Private preview · checkout unavailable';
  $('.pa-print').querySelector('h3').textContent='Preview is free. Export is not released.';
  $('.pa-print').querySelector('.pa-check-row').hidden=true;$('.pa-print .pa-actions').hidden=true;
  // Retain controls in DOM for the existing editor helpers but never dispatch an export.
  setStatus('#pa-download-state','Proposed printable price ₹199. Checkout and print/download entitlement are not enabled.');
  $('.pa-draft').innerHTML='<h3>Your private account draft</h3><p>Preview before signing in. Sign in through your existing Shubhavele account in a new tab, then return to this card. Account save includes card text and paper settings; portraits stay on this device and cannot be recovered from the account.</p><div class="pa-actions"><a href="/app/" target="_blank" rel="noopener noreferrer">Open account sign-in</a><button type="button" data-account="check">Check account</button><button type="button" data-account="save" disabled>Save to account</button></div><label for="pa-account-list">Saved cards</label><select id="pa-account-list"><option value="">Choose a saved card</option></select><button type="button" data-account="restore" disabled>Restore selected card</button><p role="status" id="pa-save-state">Checking private draft access…</p>';
  $('.pa-print').before($('.pa-draft'));
  root.querySelector('footer').textContent='Shubhavele · Private printable candidate · no checkout, downloadable product, or public guest link. Original artwork approval pending.';
 }
 function resetAccountDraft(){renderVersion++;intent++;photoDirty=false;state.draft=sample();state.designId=DESIGNS[0].id;state.bleed=0;state.safeMm=5;activeId=null;accountVersion=0;localDraftId=crypto.randomUUID();lastSvg='';fill();redraw();}
 function syncAccount(){if(!privateClient)return;for(const b of all('[data-account]'))b.disabled=accountBusy||(b.dataset.account!=='check'&&!ownerId);}
 function clearAccountList(){const select=$('#pa-account-list');select.replaceChildren(new Option('Choose a saved card',''));return select;}
 async function checkAccount({list=true}={}){
  const cap=await privateClient.capabilities();if(!alive)return false;
  if(cap.privateDrafts!==true||cap.exportAvailable!==false)throw Error('Private printable capability unavailable.');
  if(ownerId!==null&&ownerId!==cap.ownerId){resetAccountDraft();clearAccountList();}
  ownerId=cap.ownerId;
  if(list)await refreshAccountList();
  syncAccount();return Boolean(ownerId);
 }
 async function refreshAccountList(){
  const select=clearAccountList();
  if(ownerId){const expected=ownerId,result=await privateClient.list();if(!alive)return false;if(result.ownerId!==expected||ownerId!==expected)throw Error('account_changed');for(const row of result.drafts){validatePrintable({pins:row.pins,content:row.content});select.add(new Option((row.content.draft.one||'Card')+' · '+designById(row.content.designId).name+' · v'+row.version,row.id));}if(activeId)select.value=activeId;}
  return true;
 }
 async function accountAction(kind){
  if(accountBusy)return;accountBusy=true;syncAccount();
  try{
   if(kind==='check'){const ok=await checkAccount();setStatus('#pa-save-state',ok?'Account ready. Save the current card or restore a saved card.':'Sign in first. Your current preview remains in this tab.');return;}
   const originalOwner=ownerId,beforeVersion=renderVersion,restoreId=$('#pa-account-list').value;
   if(!await checkAccount()||ownerId!==originalOwner){setStatus('#pa-save-state','Account changed. Recheck your signed-in account before continuing.');return;}
   if(kind==='save'){
    if(!valid||photoDirty||!Number.isFinite(state.safeMm)||state.safeMm<0||state.safeMm>15||beforeVersion!==renderVersion){setStatus('#pa-save-state','Finish the current valid card before saving.');return;}
    if(state.draft.photo){setStatus('#pa-save-state','Account portrait storage is not available. Remove the portrait before saving to the account.');return;}
    const content=canonicalPrintable(structuredClone(state)),payload={expectedOwnerId:ownerId,content};
    const row=activeId?await privateClient.update(activeId,{...payload,version:accountVersion}):await privateClient.claim({...payload,localDraftId});
    if(!alive)return;if(row.ownerId!==originalOwner)throw Error("account_changed");validatePrintable({pins:row.pins,content:row.content});
    // The write response is authoritative. A failed secondary read cannot turn
    // a confirmed save into a failed write or lead to a duplicate claim.
    try{
     if(!await checkAccount({list:false})||ownerId!==originalOwner){setStatus('#pa-save-state','Save confirmed for the previous account. Recheck the current account before continuing.');return;}
    }catch{if(!alive)return;resetAccountDraft();clearAccountList();ownerId=null;setStatus('#pa-save-state','Save confirmed. Current account could not be verified; sign in again to recover it.');return;}
    activeId=row.id;accountVersion=row.version;
    try{await refreshAccountList();if(!alive)return;}
    catch(e){
     if(!alive)return;
     if(e.status===401||e.message==='account_changed'||(e.message==='printable_evaluation_not_granted'||e.message==='printable_evaluation_expired')){resetAccountDraft();clearAccountList();ownerId=null;setStatus('#pa-save-state','Save confirmed. Account session changed; sign in again to recover the saved card.');return;}
     setStatus('#pa-save-state','Account draft saved · version '+row.version+'. Saved card list unavailable; use Check account to refresh.'+(beforeVersion===renderVersion?'':' Current edits are not saved.'));return;
    }
    setStatus('#pa-save-state',beforeVersion===renderVersion?'Account draft saved · version '+row.version+'.':'Saved earlier version '+row.version+'; current edits are not saved.');
   }else if(kind==='restore'){
    const id=restoreId;if(!id)return;
    if(!confirm('Replace this tab’s working card with the selected saved account draft?'))return;
    const row=await privateClient.get(id);if(!alive)return;if(row.ownerId!==originalOwner)throw Error("account_changed");const saved=validatePrintable({pins:row.pins,content:row.content});
    if(!await checkAccount({list:false})||ownerId!==originalOwner){setStatus('#pa-save-state','Account changed during recovery. No previous account card was opened.');return;}
    if(beforeVersion!==renderVersion){setStatus('#pa-save-state','Current card changed during recovery. Try restoring again.');return;}
    renderVersion++;intent++;photoDirty=false;state.designId=saved.content.designId;state.draft=saved.content.draft;state.bleed=saved.content.bleed;state.safeMm=saved.content.safeMm;activeId=row.id;accountVersion=row.version;lastSvg='';fill();redraw();setStatus('#pa-save-state','Recovered account version '+row.version+'.');
   }
  }catch(e){
   if(!alive)return;
   if(e.message==='printable_evaluation_not_granted'&&ownerId===null&&activeId===null){setStatus('#pa-save-state','This account does not have printable evaluation access. Your unsaved preview remains in this tab.');}
   else if(e.status===401||e.message==='account_changed'||(e.message==='printable_evaluation_not_granted'||e.message==='printable_evaluation_expired')){resetAccountDraft();ownerId=null;$('#pa-account-list').replaceChildren(new Option('Choose a saved card',''));setStatus('#pa-save-state',e.message==='printable_evaluation_not_granted'?'This account does not have printable evaluation access. The previous account card is closed.':'Account session changed. Sign in again to recover saved cards.');}
   else setStatus('#pa-save-state',e.status===409?'A different version was saved. Recover the latest explicit version; your current tab has not been overwritten.':'Account draft unavailable. Your unsaved preview remains in this tab.');
  }finally{accountBusy=false;if(alive)syncAccount();}
 }
 
 function refreshControls(){
  const consent=$('#pa-proof-confirm').checked;
  for(const b of all('[data-export]'))b.disabled=Boolean(privateClient)||busy||photoDirty||!valid||(b.dataset.export==='pdf'&&!consent);
 }
 function changed(){renderVersion++;$('#pa-proof-confirm').checked=false;if(!privateClient)setStatus('#pa-download-state','');setStatus('#pa-save-state',privateClient?'Unsaved account changes.':hasLocal?'Changes not saved on this device.':'Not saved on this device.');}
 function guides(){const pad=state.safeMm,guide=$('.pa-safe');guide.hidden=!$('#pa-guides').checked||!Number.isFinite(pad)||pad<0||pad>15;if(!guide.hidden){guide.style.inset=(100*pad/177.8)+'% '+(100*pad/127)+'%';}}
 function dim(){
  try{const g=printGeometry(state.bleed);setStatus('#pa-dims',`5 × 7 in trim · ${g.mmWidth.toFixed(1)} × ${g.mmHeight.toFixed(1)} mm PDF page · ${g.pixelWidth} × ${g.pixelHeight} output pixels.`);}
  catch(e){setStatus('#pa-dims',e.message);}
 }
 function redraw(){
  if(!alive||!fonts)return;
  const design=designById(state.designId);$('#pa-preview-title').textContent=design.name;$('#pa-story').textContent=design.story;
  for(const b of all('[data-design]'))b.setAttribute('aria-pressed',String(b.dataset.design===state.designId));
  $('.pa-crop').hidden=!state.draft.photo;dim();
  const readable=[state.draft.title,state.draft.one,state.draft.two,state.draft.date,state.draft.time,state.draft.venue,state.draft.note].filter(Boolean).join(' · ');
  $('#pa-readable').textContent=readable;valid=false;
  try{
   const card=renderCard({designId:state.designId,draft:state.draft,measure});
   printGeometry(state.bleed);
   if(card.errors.length)throw Error(card.errors.join(' '));
   lastSvg=card.svg;$('.pa-art').innerHTML=lastSvg;valid=true;
   setStatus('.pa-preview-note',card.warnings.join(' ')||'Preview uses the 5 × 7 in trimmed card. Safe guides are not exported.');
  }catch(e){
   $('.pa-art').innerHTML=lastSvg||'<p>Enter the required invitation details to preview.</p>';
   setStatus('.pa-preview-note','Fix details before export. '+e.message+(lastSvg?' Showing the last valid artwork.':''));
  }
  guides();refreshControls();
 }
 function fill(){
  for(const [k] of labels)$('[name="'+k+'"]').value=state.draft[k];
  for(const i of all('[data-crop]'))i.value=state.draft[i.dataset.crop];
  $('#pa-bleed').value=state.bleed;$('#pa-safe-mm').value=state.safeMm;
 }
 function onInput(e){
  const t=e.target;
  if(t.closest('.pa-fields')&&t.name){state.draft[t.name]=t.value;changed();redraw();}
  else if(t.matches('[data-crop]')){state.draft[t.dataset.crop]=Number(t.value);changed();redraw();}
  else if(t.id==='pa-bleed'){state.bleed=t.value===''?NaN:Number(t.value);changed();redraw();}
  else if(t.id==='pa-safe-mm'){renderVersion++;state.safeMm=t.value===''?NaN:Number(t.value);guides();setStatus('#pa-save-state',privateClient?'Unsaved account margin change.':'Margin guide changed; save the device draft if needed.');}
  else if(t.id==='pa-guides')guides();
  else if(t.id==='pa-proof-confirm')refreshControls();
 }
 async function onChange(e){
  if(e.target.id!=='pa-photo'||!e.target.files?.length)return;
  const file=e.target.files[0],mine=++intent;e.target.value='';photoDirty=true;valid=false;changed();refreshControls();setStatus('#pa-photo-status','Preparing portrait on this device…');
  try{
   const portrait=await preparePortrait(file);if(!alive||mine!==intent)return;
   state.draft.photo=portrait;state.draft.focusX=50;state.draft.focusY=50;state.draft.zoom=100;fill();changed();setStatus('#pa-photo-status','Portrait added. Adjust focus or zoom if necessary.');
  }catch(e){if(alive&&mine===intent)setStatus('#pa-photo-status',e.message+' Previous artwork unchanged'+(state.draft.photo?'; the prior portrait is still selected.':'; no portrait was added.'));}
  finally{if(alive&&mine===intent){photoDirty=false;redraw();}}
 }
 async function action(e){
  const b=e.target.closest('button');if(!b||!root.contains(b))return;
  if(b.dataset.account&&privateClient){await accountAction(b.dataset.account);return;}
  if(privateClient&&(b.dataset.export||b.dataset.act==='save'||b.dataset.act==='reset'))return;
  if(b.dataset.design){state.designId=b.dataset.design;changed();redraw();return;}
  if(b.dataset.act==='remove-photo'){
   intent++;photoDirty=false;state.draft.photo=null;changed();setStatus('#pa-photo-status','Portrait removed.');redraw();return;}
  if(b.dataset.act==='save'){
   if(photoDirty||!valid||!Number.isFinite(state.safeMm)||state.safeMm<0||state.safeMm>15){setStatus('#pa-save-state','Fix the draft/margin guide and finish preparing the portrait first.');return;}
   try{localStorage.setItem(storage,JSON.stringify({version:1,designId:state.designId,draft:cleanDraft(state.draft),bleed:state.bleed,safeMm:Number.isFinite(state.safeMm)?state.safeMm:5}));hasLocal=true;setStatus('#pa-save-state','Saved on this device only.');}catch{setStatus('#pa-save-state','Device storage could not save the draft. Keep this tab open.');}
   return;
  }
  if(b.dataset.act==='reset'){
   if(!confirm('Clear the device copy and return to fictional sample details?'))return;
   try{localStorage.removeItem(storage);}catch{setStatus('#pa-save-state','Could not clear device storage.');return;}
   intent++;photoDirty=false;hasLocal=false;state.draft=sample();state.designId=DESIGNS[0].id;state.bleed=0;state.safeMm=5;lastSvg='';fill();changed();setStatus('#pa-save-state','Device draft removed. Fictional sample restored.');setStatus('#pa-photo-status','');redraw();return;
  }
  if(b.dataset.export&&!busy&&valid&&!photoDirty){
   const type=b.dataset.export;
   if(type==='pdf'&&!$('#pa-proof-confirm').checked)return;
   const snapshot=structuredClone(state),version=renderVersion,photoIntent=intent;
   busy=true;refreshControls();setStatus('#pa-download-state','Preparing exact '+type.toUpperCase()+' from current card…');
   try{
    const out=await exportCard({...snapshot,type,fontCss:fonts,measure});
    if(!alive)return;
    if(version!==renderVersion||photoIntent!==intent||photoDirty||type==='pdf'&&!$('#pa-proof-confirm').checked){setStatus('#pa-download-state','The card changed during export. Review the current design and try again.');return;}
    download(out.blob,fileName(snapshot.draft,snapshot.designId,type));
    setStatus('#pa-download-state',type==='pdf'?'RGB draft proof prepared. Confirm physical dimensions, bleed and rights with your printer.':type.toUpperCase()+' sharing copy prepared.');
   }catch(e){if(alive)setStatus('#pa-download-state',e.message);}
   finally{busy=false;if(alive)refreshControls();}
  }
 }
 const onFocus=()=>{if(privateClient&&ownerId&&!accountBusy)void accountAction('check');};window.addEventListener('focus',onFocus);
 const noSubmit=e=>e.preventDefault();root.addEventListener('submit',noSubmit);root.addEventListener('input',onInput);root.addEventListener('change',onChange);root.addEventListener('click',action);
 try{
  fonts=await loadCardFonts(fontUrls);measure=makeMeasure();
  if(alive){
   if(state.draft.photo)try{const img=new Image();img.src=state.draft.photo.url;await img.decode();if(img.naturalWidth!==state.draft.photo.width||img.naturalHeight!==state.draft.photo.height)throw Error('Photo mismatch');}catch{state.draft.photo=null;hasLocal=true;setStatus('#pa-photo-status','Saved portrait no longer decodes; choose it again.');setStatus('#pa-save-state','Saved portrait unavailable. Re-select it, then save the corrected draft.');}
   for(const d of DESIGNS){const card=renderCard({designId:d.id,draft:SAMPLE,measure});$('[data-mini="'+d.id+'"]').innerHTML=card.svg;}
   redraw();if(privateClient)await accountAction('check');
  }
 }catch(e){setStatus('.pa-preview-note','Cannot load approved local fonts. '+e.message);valid=false;refreshControls();}
 return ()=>{alive=false;intent++;window.removeEventListener('focus',onFocus);root.removeEventListener('submit',noSubmit);root.removeEventListener('input',onInput);root.removeEventListener('change',onChange);root.removeEventListener('click',action);root.replaceChildren();};
}

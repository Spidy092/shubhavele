import {encodeLayoutCard,newSpreadFromLayout,LAYOUT_CARD_MAX_BYTES} from './model.mjs';
import {portableHTML} from './portable.mjs';
import {applyOfflineReview,MAX_OFFLINE_RESPONSE_BYTES} from './model.mjs';
import {renderPages} from "./pdf.mjs";
import {restoreLayout,frameAdjustment,adjustFrame,album,spread,clone,LAYOUTS,FORMATS,activePages,activeBoxes,setLayout,setFrame,freezeProof,review,status,summary,move} from './model.mjs';
import {guardArchive,saveProofPixels,loadProofPixels,discardProofPixels} from './media.mjs';
const style=new URL('./style.css',import.meta.url).href;
const E=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const nice=(s,i)=>s.title||'Spread '+String(i+1).padStart(2,'0');
const pick=(p)=>p?{id:String(p.id),name:String(p.name||p.filename||p.id),src:String(p.src||''),ceremony:p.ceremony||''}:null;
function imgsrc(s){if(!s)return '';try{const u=new URL(s,document.baseURI);return u.origin===location.origin||u.protocol==='blob:'||/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);/i.test(s)?u.href:'';}catch{return '';}}
const select=(id,title,values,chosen)=>'<label class="al-ctrl"><span>'+E(title)+'</span><select data-input="'+id+'">'+values.map(([k,v])=>'<option value="'+E(k)+'"'+(k===chosen?' selected':'')+'>'+E(v)+'</option>').join('')+'</select></label>';
const field=(id,title,value,extra='')=>'<label class="al-ctrl"><span>'+E(title)+'</span><input data-input="'+id+'" value="'+E(value)+'" '+extra+'></label>';
const btn=(act,label,opt='')=>'<button type="button" data-act="'+act+'" '+opt+'>'+label+'</button>';
const labels=Object.entries(LAYOUTS).map(([id,a])=>[id,a.label]);
const formatLabels=Object.entries(FORMATS).map(([id,a])=>[id,a.label]);
const reviewLabels={approved:'Approved locally',changes:'Changes requested',pending:'Not reviewed'};
export const renderAlbumBook=(s,photos,{editing=false,sel=[],ratio=2,mark=true,photoAlt}={})=>{
 const tag=editing?'button':'div', pages=activePages(s).map(side=>'<div class="al-page al-'+E(s[side].layout)+'">'+activeBoxes(s[side]).map((b,i)=>{
  const {zoom,rotation}=frameAdjustment(b);
  const adjustment=zoom===100&&!rotation?'':' data-turn="'+rotation+'" data-scale="'+zoom+'"';
  const p=photos.get(b.id),url=imgsrc(p?.src);return '<'+tag+' class="al-frame" '+(editing?'type="button" data-act="frame" data-side="'+side+'" data-i="'+i+'" aria-label="'+E(side+' frame '+(i+1)+': '+(p?.name||'empty'))+'" data-selected="'+(sel[0]===side&&sel[1]===i?'yes':'no')+'"':'')+'>'+(url?'<img'+adjustment+' draggable="false" alt="'+E(photoAlt?photoAlt(side,i):(p?.name||''))+'" style="--al-turn:'+rotation+'deg;--al-scale:'+(zoom/100)+';object-position:'+Number(b.x)+'% '+Number(b.y)+'%" src="'+E(url)+'">':'<span>'+(mark?(b.id?'Unavailable':'Empty'):'')+'</span>')+(editing&&sel[0]===side&&sel[1]===i?'<small>Edit frame</small>':'')+'</'+tag+'>';}).join('')+'</div>').join('');
 return '<div class="al-book" style="--al-ratio:'+Number(ratio)+'">'+pages+'</div>';
};
const thumb=renderAlbumBook;
function fixtures(){return [['Jasmine','Morning','#bb9677','#5d796c'],['Courtyard','Ceremony','#a76649','#9faaa1'],['Silk','Portraits','#b98586','#7d5b7b'],['Dusk','Reception','#a38248','#586a73']].map(([name,ceremony,a,b],i)=>({id:'sample-'+i,name,ceremony,src:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 560"><rect width="800" height="560" fill="'+a+'"/><circle cx="570" cy="150" r="95" fill="#ffdea4"/><path d="M0 460 Q280 95 500 380 T800 160 V560H0Z" fill="'+b+'"/></svg>')}));}
async function fileText(blob){return new Promise((y,n)=>{let r=new FileReader();r.onload=()=>y(r.result);r.onerror=()=>n(r.error);r.readAsDataURL(blob);});}
export function mountAlbum(root,ctx={}) {
 const project=ctx.project||{id:'sample-album',title:'Sample wedding'},pid=String(project.id||'sample-album'),storage='album.v1';
 const load=()=>ctx.load?ctx.load(storage,null):JSON.parse(localStorage.getItem('shubhavele.album.'+pid)||'null');
 const save=(next)=>ctx.save?ctx.save(storage,next):localStorage.setItem('shubhavele.album.'+pid,JSON.stringify(next));
 const validAlbum=a=>a&&a.version===1&&Array.isArray(a.spreads)&&a.spreads.length&&Array.isArray(a.proofs);
 const identity=a=>JSON.stringify(a??null), lockKey='shubhavele-album-v1:'+pid;
 const initial=load();
 let state=validAlbum(initial)?initial:album(project.title||'Wedding album'),expected=identity(initial),conflicted=false;
 let renderedReview=null,trayOpen=false,dragEpoch=0,dragged=null,inspection=null;
 let sourceReady=false,sourceState='loading',sourceRetryFocus=false;
 let cur=0,side='left',which=0,tab='edit',rev='',ri=0,photos=new Map(),proofPhotos=new Map(),proofBlobs=new Map(),missingRevision='',srcMode='gallery',photoSelection=null,msg='',busy=false,reviewPending=false,gone=false,gen=0,fetchN=0,urls=[];
 const host=document.createElement('section');host.className='al-host';root.replaceChildren(host);if(!document.querySelector('link[data-al-style]')){const l=document.createElement('link');l.rel='stylesheet';l.href=style;l.dataset.alStyle='';document.head.append(l);}
 function note(s){msg=s;ctx.announce?.(s);const n=host.querySelector('.al-status');if(n)n.textContent=s;}
 const conflictCode='ALBUM_LOCAL_SAVE_CONFLICT';
 function changedInAnotherTab(){
  conflicted=true;
  const banner=host.querySelector('[data-album-conflict]');
  if(banner)banner.hidden=false;
  return Object.assign(Error('This album changed in another tab. Your changes here were not saved.'),{code:conflictCode});
 }
 let pendingSave=Promise.resolve(),draftWritesPending=0,draftWriteVersion=0,draftFailureNotice=null;
 async function saveCurrent(next){
  const commit=async()=>{
   if(conflicted||identity(load())!==expected)throw changedInAnotherTab();
   if(ctx.localAlbumMirror){
    if(ctx.beforeAlbumSave)await ctx.beforeAlbumSave();
    await guardArchive(lockKey,expected,identity(next),()=>save(next),()=>identity(load()),changedInAnotherTab,()=>save(JSON.parse(expected)));
   }else {try{await save(next)}catch(error){if(error?.code===conflictCode)throw changedInAnotherTab();throw error;}}
   expected=identity(next);
  };
  if(navigator.locks?.request)return navigator.locks.request(lockKey,commit);
  const request=pendingSave.then(commit);
  pendingSave=request.catch(()=>{});
  return request;
 }
 // Working layouts only. Never roll back frozen media, proof IDs or reviews.
 const working=()=>JSON.stringify({title:state.title,format:state.format,spreads:state.spreads});
 const past=[],future=[];
 let latestDraft=working();
 function remember(){
  const now=working();
  if(now===latestDraft)return;
  past.push(latestDraft);if(past.length>30)past.shift();future.length=0;
  latestDraft=now;
  for(const action of ['undo','redo']){
   const button=host.querySelector('[data-act="'+action+'"]');
   if(button)button.disabled=action==='redo';
  }
 }
 function step(undo){
  const [from,to]=undo?[past,future]:[future,past];
  if(!from.length||busy||conflicted||tab!=='edit')return;
  to.push(latestDraft);latestDraft=from.pop();
  Object.assign(state,JSON.parse(latestDraft));
  cur=Math.min(cur,state.spreads.length-1);
  persist();draw();
  const next=host.querySelector('[data-act="'+(undo?'undo':'redo')+'"]');
  if(!next.disabled)next.focus({preventScroll:true});
 }
 function persist(){
  remember();
  const snapshot=clone(state),version=++draftWriteVersion;draftWritesPending++;
  const result=saveCurrent(snapshot);
  result.then(()=>{
   draftWritesPending--;
   if(gone||version!==draftWriteVersion)return;
   const prior=draftFailureNotice;draftFailureNotice=null;
   if(prior!==null&&msg===prior)note('Album draft saved.');
  },err=>{
   draftWritesPending--;
   if(gone||version!==draftWriteVersion)return;
   draftFailureNotice=err.code===conflictCode?err.message:'Could not save this album. Keep this tab open and retry.';
   note(draftFailureNotice);
  });
  return result;
 }
 async function reopenSavedAlbum(){
  if(busy||reviewPending||draftWritesPending)throw Error('Wait for this album action to finish before reopening.');
  if(!window.confirm('Reopen the saved album? Unsaved changes in this tab will be discarded. Copy anything you want to keep before continuing.'))return;
  const latest=ctx.reload?await ctx.reload():load();
  if(!validAlbum(latest))throw Error('The saved album is no longer available. Return to Projects and reopen it there.');
  state=latest;latestDraft=working();past.length=future.length=0;expected=identity(latest);conflicted=false;renderedReview=null;draftFailureNotice=null;
  cur=Math.min(cur,state.spreads.length-1);note('Reopened the latest saved album.');
  if(tab==='proofs'&&state.proofs.length)await getRevision(shown()?.id||state.proofs.at(-1).id);
  else{if(!shown())rev='';draw();}
 }
 async function discardUnrecordedProof(proof){
  try{
   // A storage error can arrive after the record was written. Never discard
   // pixels if reading back the archive finds the revision or is inconclusive.
   const stored=load();
   if(stored!=null&&(!Array.isArray(stored.proofs)||stored.proofs.some(p=>p.id===proof.id)))return false;
   await discardProofPixels(pid,proof);return true;
  }catch{return false;}
 }
 async function saveProofReview(proof,update){
  // Do not accept decisions into the open proof (or consume a response ID)
  // until the exact updated version has actually been saved.
  if(busy||reviewPending)throw Error('Another album action is still in progress. Try again in a moment.');
  reviewPending=true;
  try{
   const next=clone(proof);await update(next);if(gone)return false;
   const i=state.proofs.findIndex(p=>p.id===proof.id),candidate=clone(state);
   candidate.proofs[i]=next;
   try{await saveCurrent(candidate);}catch(err){
    if(err.code===conflictCode)throw err;
    throw Error('Could not save this review. No decisions were applied. Try again.');
   }
   state.proofs[i]=next;return !gone;
  }finally{reviewPending=false;}
 }
 async function currentSource(){
  const data=ctx.getAlbumSource?await ctx.getAlbumSource():{approved:await ctx.getApprovedPhotos?.(),photos:await ctx.listPhotos?.()};
  const have=Array.isArray(data.approved)&&data.approved.length>0;
  const raw=have?data.approved:Array.isArray(data.photos)?data.photos:fixtures();
  return {mode:have?'approved':ctx.listPhotos?'gallery':'sample',selection:have?data.selection??null:null,
   photos:new Map(raw.map(pick).filter(p=>p&&p.id).map(p=>[p.id,p]))};
 }
 function useSource(next){srcMode=next.mode;photoSelection=next.selection;photos=next.photos;}
 async function sync(){const own=++fetchN;
  if(!sourceReady){sourceState='loading';draw();}
  try{
   const next=await currentSource();
   if(!gone&&own===fetchN){
    useSource(next);const first=!sourceReady;sourceReady=true;sourceState='ready';
    if(first&&sourceRetryFocus)msg='Project photos verified. Continue with your saved layout.';
    draw();
    if(sourceRetryFocus){sourceRetryFocus=false;const heading=host.querySelector('.al-head h2');if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}}
   }
  }catch{
   if(own===fetchN&&!gone){
    if(sourceReady)note('Could not read project photos. Reopen the gallery and retry.');
    else {
     sourceState='error';draw();
     if(sourceRetryFocus)host.querySelector('[data-act="retry-source"]')?.focus({preventScroll:true});
    }
   }
  }
 }
 let layoutReading=false;
 async function addLayoutFile(f){
  if(!f||gone)return;
  if(layoutReading||busy||reviewPending||conflicted)throw Error('Finish or reopen the current album action before adding a layout.');
  if(f.size>LAYOUT_CARD_MAX_BYTES)throw Error('Layout files must be 1 KiB or smaller. No spread was added.');
  const anchor=state.spreads[cur].id,before=identity(state);
  layoutReading=true;let locked=false;
  try{
   const newSpread=newSpreadFromLayout(await f.text());
   if(gone)return;
   if(tab!=='edit'||state.spreads[cur]?.id!==anchor||identity(state)!==before||busy||reviewPending||conflicted)
    throw Error('The working copy changed. Reopen the intended spread and choose the layout file again.');
   const candidate=clone(state),i=cur+1;candidate.spreads.splice(i,0,newSpread);
   host.inert=true;locked=true;
   await saveCurrent(candidate);
   if(gone)return;
   state=candidate;remember();browse(i);
   note('Added an empty spread. Choose this project’s photos for its frames.');
   host.inert=false;host.querySelector('[data-input="layout"]')?.focus({preventScroll:true});
  }catch(err){
   if(err.code===conflictCode||/layout-only|working copy changed/.test(err.message))throw err;
   throw Error('Could not add this layout. The open spread was not replaced. Reopen the saved album before retrying.');
  }finally{if(locked)host.inert=false;layoutReading=false;}
 }
 const galleryVersion=selection=>Number.isSafeInteger(selection?.revision)&&selection.revision>0?' · Gallery v'+selection.revision:'';
 const selectionKey=s=>JSON.stringify([s?.revision,s?.approvedAt]);
 function download(blob,name){const a=document.createElement('a'),u=URL.createObjectURL(blob);a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);}
 function release(){for(const url of urls)URL.revokeObjectURL(url);urls=[];proofPhotos.clear();proofBlobs.clear();}
 const validBlob=b=>b instanceof Blob&&b.size>0;
 async function getRevision(id){
  const sequence=++gen;release();rev=id;missingRevision='';const proof=state.proofs.find(v=>v.id===id);draw();
  if(!proof)return;
  try{
   const blobs=await loadProofPixels(pid,proof);if(gone||gen!==sequence)return;proofBlobs=blobs;
   for(const [id,b] of blobs){if(!validBlob(b))continue;const src=URL.createObjectURL(b);urls.push(src);proofPhotos.set(id,{...proof.assets[id],src});}
   if(Object.keys(proof.assets).length!==proofPhotos.size){
    missingRevision=id;note('Review and export are disabled for this revision.');
   }
  }catch{if(gone||gen!==sequence)return;note('Proof images could not be loaded on this device. Try reopening this revision.');}
  if(!gone)draw();
 }
 const sourceText=()=>srcMode==='approved'?'Couple-approved selection'+galleryVersion(photoSelection):srcMode==='sample'?'Illustrative sample photos':'Gallery photos · not an approved selection';
 const photoLabel=p=>(p.ceremony?p.ceremony+' · ':'')+p.name;
 const dragList=()=>Array.from(photos.values(),p=>'<li draggable="true" data-al-drag-photo="'+E(p.id)+'" style="cursor:grab;overflow-wrap:anywhere">'+E(photoLabel(p))+'</li>').join('');
 const photoTray=()=>ctx.getAlbumSource&&photos.size?
  '<details class="al-wide" data-al-photo-tray '+(trayOpen?'open':'')+'><summary style="cursor:pointer;min-height:44px;padding:.55rem 0">Drag a photo to a frame</summary><p class="al-sub">Using touch or keyboard? Choose Photo for frame above.</p><ul class="al-feed" aria-label="Project photos for dragging">'+(trayOpen?dragList():'')+'</ul></details>':'';
 function trayToggled(e){
  if(!e.target.matches('[data-al-photo-tray]')||!host.contains(e.target))return;
  trayOpen=e.target.open;
  const list=e.target.querySelector('ul');
  if(trayOpen&&!list.children.length)list.innerHTML=dragList();
 }
 function clearDrag(){dragged=null;}
 function dragStart(e){
  const entry=e.target.closest('[data-al-drag-photo]'),id=entry?.dataset.alDragPhoto;
  if(tab!=='edit'||busy||reviewPending||conflicted||!entry||!host.contains(entry)||!photos.has(id)||!e.dataTransfer)return;
  dragged={id,epoch:++dragEpoch};
  e.dataTransfer.effectAllowed='copy';
  // A drag export carries neither the file nor its name, URL, or project ID.
  e.dataTransfer.clearData();e.dataTransfer.setData('text/plain','Album photo');
 }
 function dropFrame(e){
  if(!dragged||dragged.epoch!==dragEpoch||busy||reviewPending||conflicted||!photos.has(dragged.id))return null;
  const hit=e.target.closest('.al-stage [data-act="frame"]'),leaf=hit?.dataset.side,i=Number(hit?.dataset.i),s=state.spreads[cur];
  return hit&&activePages(s).includes(leaf)&&Number.isInteger(i)&&i>=0&&i<activeBoxes(s[leaf]).length?{s,leaf,i}:null;
 }
 function dragOver(e){
  if(tab!=='edit'||!e.target.closest('.al-stage'))return;
  e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect=dropFrame(e)?'copy':'none';
 }
 function sameSourceForPhoto(latest,id){
  return latest.mode===srcMode&&selectionKey(latest.selection)===selectionKey(photoSelection)&&
   latest.photos.size===photos.size&&[...photos.keys()].every(k=>latest.photos.has(k))&&
   latest.photos.get(id)?.src===photos.get(id)?.src;
 }
 async function placeFromPicker(el,id,s,leaf,i){
  // The dropdown is a view of an earlier read. Validate nonempty placements
  // against the same project source as a drag, preserving the frame on failure.
  const job=++dragEpoch,box=s[leaf].boxes[i],before=JSON.stringify(box);
  clearDrag();el.value=box.id||'';
  const current=()=>!gone&&job===dragEpoch&&!busy&&!reviewPending&&!conflicted&&
   tab==='edit'&&s===state.spreads[cur]&&side===leaf&&which===i&&JSON.stringify(s[leaf].boxes[i])===before;
  if(!current()||!photos.has(id))return;
  try{
   const latest=await currentSource();if(!current())return;
   const refocus=el===document.activeElement;
   if(!sameSourceForPhoto(latest,id)){
    ++fetchN;useSource(latest);note('The gallery selection changed. Choose a current photo before placing it.');draw();
   }else{setFrame(s[leaf],i,id);changed();}
   if(refocus)host.querySelector('[data-input="photo"]')?.focus({preventScroll:true});
  }catch{if(current())note('Could not check the project photos. Open the gallery and try again.');}
 }
 async function dropPhoto(e){
  if(tab!=='edit'||!e.target.closest('.al-stage'))return;
  e.preventDefault();
  // Do not interpret external drag data as a project photo.
  const target=dropFrame(e),job=dragged;clearDrag();if(!target||!job)return;
  const {s,leaf,i}=target,snapshot=JSON.stringify(s[leaf].boxes[i]);
  const current=()=>!gone&&job.epoch===dragEpoch&&!busy&&!reviewPending&&!conflicted&&JSON.stringify(s[leaf].boxes[i])===snapshot;
  try{
   const latest=await currentSource();if(!current())return;
   if(!sameSourceForPhoto(latest,job.id)){++fetchN;useSource(latest);note('The gallery selection changed. Choose a current photo before placing it.');draw();return;}
   side=leaf;which=i;setFrame(s[side],which,job.id);
   note('Photo placed in the working copy.');changed();
  }catch{if(current())note('Could not check the project photos. Open the gallery and try again.');}
 }
 const shown=()=>state.proofs.find(p=>p.id===rev);
 const reviewInput=key=>host.querySelector('[data-input="'+key+'"]');
 const reviewText=()=>({reviewer:reviewInput('reviewer')?.value||'',comment:reviewInput('comment')?.value||''});
 function setReviewText(text){for(const key of ['reviewer','comment']){const input=reviewInput(key);if(input)input.value=text[key]||'';}}
 function hasPendingReview(){const {reviewer,comment}=reviewText();return !!(reviewer.trim()||comment.trim());}
 function mayLeaveReview(destination){return !hasPendingReview()||window.confirm('Open '+destination+' without saving this review text?');}
 function mayLeaveWorktable(destination){
  if(busy||reviewPending||layoutReading||draftWritesPending){note('Wait for the current album action to finish before leaving the album.');return false;}
  if(draftFailureNotice!==null&&(conflicted||identity(state)!==expected)&&!window.confirm('Open '+destination+' without saving these album draft changes? Your latest save failed.'))return false;
  if(mayLeaveReview(destination))return true;
  (reviewInput('comment')?.value.trim()?reviewInput('comment'):reviewInput('reviewer'))?.focus({preventScroll:true});
  return false;
 }
 function closeInspection(restore=true){
  if(!inspection)return;
  const {dialog,opener}=inspection;inspection=null;
  if(dialog.open)dialog.close();
  dialog.remove();
  if(restore&&opener.isConnected&&!gone)opener.focus({preventScroll:true});
 }
 function inspectSpread(opener){
  if(inspection||gone)return;
  if(typeof HTMLDialogElement==='undefined'||!HTMLDialogElement.prototype.showModal){note('A larger inspection view is unavailable in this browser. Use browser zoom to inspect the spread.');return;}
  const frozen=tab==='proofs',proof=frozen?shown():null,spread=frozen?proof?.snapshot.spreads[ri]:state.spreads[cur],pool=frozen?proofPhotos:photos;
  if(!spread||(frozen&&pool.size!==Object.keys(proof.assets).length)){note('Restore the frozen images before inspecting this proof.');return;}
  const label=(frozen?'Proof '+proof.number:'Working copy')+' · '+nice(spread,frozen?ri:cur);
  const dialog=document.createElement('dialog');dialog.className='al-inspection';dialog.setAttribute('aria-label','Inspect spread');
  dialog.innerHTML='<div class="al-inspection-head"><div><div class="al-k">View-only inspection</div><h3>'+E(label)+'</h3><p class="al-sub">Inspect framing without changing your album. This is a preview, not a print-quality check.</p></div><button type="button" class="al-close-inspection" autofocus>Close</button></div>'+
   '<div class="al-inspection-toolbar" aria-label="Spread magnification" role="group"><button type="button" data-magnification="100" aria-pressed="true">Fit width</button><button type="button" data-magnification="150" aria-pressed="false">150%</button><button type="button" data-magnification="200" aria-pressed="false">200%</button><p class="al-sub" role="status">Fit width · enlarge to inspect details.</p></div>'+
   '<div class="al-inspection-scroll" tabindex="0" role="region" aria-label="Spread canvas; use arrow keys or swipe to pan"><div class="al-inspection-art">'+thumb(spread,pool,{ratio:FORMATS[frozen?proof.snapshot.format:state.format].ratio})+'</div></div>';
  host.append(dialog);inspection={dialog,opener};
  dialog.querySelector('.al-close-inspection').addEventListener('click',()=>closeInspection());
  dialog.addEventListener('cancel',event=>{event.preventDefault();closeInspection();});
  dialog.addEventListener('keydown',event=>{
   if(event.key!=='Tab')return;
   const first=dialog.querySelector('.al-close-inspection'),last=dialog.querySelector('.al-inspection-scroll');
   if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
   else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
  });
  const scroll=dialog.querySelector('.al-inspection-scroll'),art=dialog.querySelector('.al-inspection-art');
  dialog.querySelectorAll('[data-magnification]').forEach(button=>button.addEventListener('click',()=>{
   const centerX=(scroll.scrollLeft+scroll.clientWidth/2)/Math.max(1,scroll.scrollWidth);
   const centerY=(scroll.scrollTop+scroll.clientHeight/2)/Math.max(1,scroll.scrollHeight);
   const ratio=Number(button.dataset.magnification);art.style.width=ratio+'%';
   for(const other of dialog.querySelectorAll('[data-magnification]'))other.setAttribute('aria-pressed',String(other===button));
   scroll.scrollLeft=Math.max(0,centerX*scroll.scrollWidth-scroll.clientWidth/2);scroll.scrollTop=Math.max(0,centerY*scroll.scrollHeight-scroll.clientHeight/2);
   dialog.querySelector('[role="status"]').textContent=(ratio===100?'Fit width':ratio+'%')+' · swipe, scroll or use arrow keys to pan.';
  }));
  try{dialog.showModal();dialog.querySelector('.al-close-inspection').focus();}catch{closeInspection();note('Could not open the inspection view.');}
 }
 function draw(){if(gone)return;
  // Saved layout data may already contain approved asset IDs while the first
  // authorized photo query is still pending. Never draw an empty picker,
  // unavailable frames, or actionable proof/layout controls in that interval.
  if(!sourceReady){
   const loading=sourceState==='loading';
   host.innerHTML='<div class="al-head"><div><div class="al-k">Print desk / Album design</div><h2>Album atelier</h2><p class="al-sub">Open project photos before editing or reviewing a saved layout.</p></div></div>'+
    (loading?'<p class="al-status" role="status" aria-live="polite">Opening project photos…</p><section class="al-empty al-source-state" data-album-source-state="loading" aria-busy="true"><h3>Verifying the photo source</h3><p>Your layout stays unchanged while project photos are checked.</p></section>':
      '<section class="al-empty al-source-state" data-album-source-state="error"><div role="alert"><h3>Could not verify project photos</h3><p>Your saved layout is unchanged. Check the connection or gallery access, then retry.</p></div>'+btn('retry-source','Retry project photos','class="al-primary"')+'</section>');
   return;
  }
  const wasInspecting=!!inspection;if(wasInspecting)closeInspection(false);++dragEpoch;clearDrag();const s=state.spreads[cur];if(!activePages(s).includes(side))side=activePages(s)[0];which=Math.min(which,activeBoxes(s[side]).length-1);const p=shown();
 const spreadId=tab==='proofs'&&p?.snapshot.spreads[Math.min(ri,p.snapshot.spreads.length-1)]?.id;
 const nextReview=spreadId?JSON.stringify([p.id,spreadId]):null;
 // Export and other redraws must not clear the form, but no unsaved review
 // text may carry over to a different proof or spread.
 const pendingText=nextReview&&nextReview===renderedReview?reviewText():null;
 renderedReview=nextReview;
 const header='<div class="al-head"><div><div class="al-k">Print desk / Album design</div><h2>Album atelier</h2><p class="al-sub">Arrange the pages, freeze a proof and review the exact revision.</p></div><div class="al-tools">'+(tab==='edit'?btn('undo','Undo',past.length?'':'disabled')+btn('redo','Redo',future.length?'':'disabled'):'')+btn('edit','Layout desk',tab==='edit'?'class="al-primary" aria-pressed="true"':'aria-pressed="false"')+btn('proofs','Proofs ('+state.proofs.length+')',tab==='proofs'?'class="al-primary" aria-pressed="true"':'aria-pressed="false"')+'</div></div><div class="al-status" aria-live="polite">'+E(msg)+'</div>'+
 '<div class="al-save-conflict" data-album-conflict '+(conflicted?'':'hidden')+'><p><strong>A newer copy is saved.</strong> Your unsaved edits are still in this tab. Copy anything you need before reopening.</p>'+btn('reopen-album','Reopen saved album')+'</div>';
 if(tab==='proofs'){host.innerHTML=header+(p?proofView(p):'<div class="al-empty"><div class="al-k">Proof archive</div><h3>No proof yet</h3><p>Choose a photo for every visible frame, then make a proof. The draft stays editable.</p>'+btn('edit','Open layout desk')+'</div>');if(pendingText)setReviewText(pendingText);if(wasInspecting)host.querySelector('[data-act=inspect]')?.focus({preventScroll:true});return;}
 const b=s[side].boxes[which],ratio=FORMATS[state.format].ratio;
 host.innerHTML=header+'<div class="al-work"><div class="al-table"><div class="al-topline"><span>Working copy</span><span>'+E(FORMATS[state.format].label)+'</span>'+btn('inspect','Inspect spread')+'</div><div class="al-stage">'+thumb(s,photos,{editing:true,sel:[side,which],ratio})+'</div><div class="al-pager">'+btn('prev','← Previous',cur===0?'disabled':'')+'<b>'+E(nice(s,cur))+' / '+state.spreads.length+'</b>'+btn('next','Next →',cur===state.spreads.length-1?'disabled':'')+'</div></div><div class="al-inspect"><h3>Page inspector</h3>'+select('mode','Spread construction',[['pages','Separate pages'],['panorama','Full spread']],s.mode)+select('side','Editing',activePages(s).map(x=>[x,x==='panorama'?'Entire spread':x==='left'?'Left page':'Right page']),side)+select('layout','Page layout',labels,s[side].layout)+select('frame','Selected frame',activeBoxes(s[side]).map((_,i)=>[String(i),'Frame '+(i+1)]),String(which))+select('photo','Photo for frame',[['','Choose a project photo'],...Array.from(photos.values(),p=>[p.id,photoLabel(p)])],b.id)+select('rotation','Photo rotation',[0,90,180,270].map(n=>[String(n),n+'°']),String(b.rotation||0))+select('zoom','Photo zoom',[...new Set([100,110,125,150,175,200,250,300,b.zoom||100])].sort((a,b)=>a-b).map(n=>[String(n),n+'%']),String(b.zoom||100))+field('x','Crop focus · horizontal',b.x,'type="range" min="0" max="100"')+field('y','Crop focus · vertical',b.y,'type="range" min="0" max="100"')+'<p class="al-sub">'+E(sourceText())+'</p>'+photoTray()+'</div></div><div class="al-bar"><div><h3>Spread sequence</h3><p class="al-sub">Each spread can use a different layout.</p></div><div class="al-tools">'+btn('add','+ Add spread')+btn('copy','Duplicate')+btn('up','Move earlier',cur===0?'disabled':'')+btn('down','Move later',cur===state.spreads.length-1?'disabled':'')+btn('delete','Remove…',state.spreads.length===1?'disabled':'')+'</div></div><div class="al-strip">'+state.spreads.map((v,i)=>btn('go',thumb(v,photos,{ratio,mark:false})+'<span>'+E(nice(v,i))+'</span>','class="al-swatch" data-i="'+i+'" aria-current="'+(cur===i)+'" aria-label="Open spread '+(i+1)+'"')).join('')+'</div><div class="al-bar"><div><h3>Book details</h3><p class="al-sub">Freeze before sharing. Later edits never replace an earlier proof.</p></div><div class="al-tools">'+btn('freeze',busy?'Making proof…':'Make proof','class="al-primary" '+(busy?'disabled':''))+'</div></div><div class="al-foot">'+field('title','Album title',state.title,'maxlength="100"')+field('spreadtitle','Spread caption',s.title,'maxlength="100"')+select('format','Page proportion',formatLabels,state.format)+'</div><div class="al-bar"><div><h3>Reuse a spread layout</h3><p class="al-sub">Take only the frame arrangement to another project. Photos, crop positions, captions and reviews stay here. Adding a layout creates a new empty spread after this one.</p></div><div class="al-tools">'+btn('save-layout','Download layout only')+btn('open-layout','Add spread from layout…')+'<input type="file" accept=".json,application/json" data-layout-file hidden></div></div>';if(wasInspecting)host.querySelector('[data-act=inspect]')?.focus({preventScroll:true});}
 function proofView(p){
 const rs=p.snapshot.spreads;ri=Math.min(ri,rs.length-1);const s=rs[ri],sum=summary(p),ready=proofPhotos.size===Object.keys(p.assets).length,a=p.reviews[s.id]||[];
 const statuses=rs.map(v=>status(p,v.id)),changes=statuses.filter(v=>v==='changes').length,pending=statuses.filter(v=>v==='pending').length;
 const reviewIndex='<div class="al-proof-index">'+select('reviewspread','Jump to spread',rs.map((v,i)=>[
   String(i),nice(v,i)+(v.title?' (spread '+(i+1)+')':'')+' · '+reviewLabels[statuses[i]]
 ]),String(ri))+'<p class="al-sub">'+changes+' '+(changes===1?'spread needs':'spreads need')+' changes · '+pending+' not reviewed</p></div>';
 const recovery=missingRevision===p.id?'<p>Some frozen proof images are unavailable. Open the working copy to make a new proof from the project photos. Previous approvals stay with this revision.</p>'+btn('edit','Open working copy'):'';
 return '<div class="al-bar"><div><div class="al-k">Proof archive</div><h3>'+E(p.snapshot.title)+'</h3><p class="al-sub">Frozen on this device · '+E(p.source==='approved'?'approved source selection'+galleryVersion(p.photoSelection):p.source==='sample'?'sample photos':'unapproved gallery selection')+' · '+sum.approved+'/'+sum.total+' spreads approved</p></div>'+select('revision','Version',state.proofs.map(v=>[v.id,'Revision '+v.number]),p.id)+'</div>'+reviewIndex+'<div class="al-work al-review-grid"><div class="al-table"><div class="al-topline"><span>Proof '+p.number+'</span><span>'+E(status(p,s.id))+'</span>'+btn('inspect','Inspect spread',ready?'':'disabled')+'</div><div class="al-stage">'+thumb(s,proofPhotos,{ratio:FORMATS[p.snapshot.format].ratio})+'</div><div class="al-pager">'+btn('rprev','← Previous',ri===0?'disabled':'')+'<b>'+E(nice(s,ri))+' / '+rs.length+'</b>'+btn('rnext','Next →',ri===rs.length-1?'disabled':'')+'</div></div><div class="al-inspect"><h3>Spread review</h3><p class="al-sub">Local review record. No invitation or message is sent.</p>'+field('reviewer','Reviewer name (optional)','','maxlength="80"')+'<label class="al-ctrl al-ctrl-text"><span>Comment on this spread</span><textarea data-input="comment" rows="3" maxlength="1000" placeholder="e.g. Move the portrait left"></textarea></label><div class="al-row">'+btn('approve','Approve spread','class="al-primary" '+(!ready?'disabled':''))+btn('changes','Request changes',!ready?'disabled':'')+btn('note','Add note',!ready?'disabled':'')+'</div><ul class="al-feed">'+a.map(r=>'<li><b>'+E(r.reviewer||'Local reviewer')+' · '+E(r.decision)+'</b><br>'+E(r.note)+'</li>').join('')+'</ul></div></div><div class="al-bar"><div><h3>Proof delivery</h3>'+recovery+'<p class="al-sub">A4 landscape viewing proof. Not a print lab master: no bleed, ICC profile or resolution certification.</p></div><div class="al-tools">'+btn('restore-layout','Restore as working copy',ready?'':'disabled')+btn('print','Download PDF proof',ready?'':'disabled')+btn('portable','Download client review',ready?'':'disabled')+btn('import','Import client response',ready?'':'disabled')+'<input type="file" accept=".json,application/json" data-import hidden><p class="al-sub">Client review is a private offline file with embedded photos. Send it only to your intended reviewer. Importing their response does not verify identity.</p>'+'</div></div>';}
 function browse(i){cur=i;side=activePages(state.spreads[cur])[0];which=0;draw();}
 function changed(){persist();draw();}
 function setValue(el){const name=el.dataset.input,v=el.value,s=state.spreads[cur],p=s[side];if(!name)return;
 if(name==='revision'){
  if(v===rev)return;
  if(!mayLeaveReview('another proof revision')){el.value=rev;return;}
  ri=0;getRevision(v);return;
 }
 if(name==='reviewspread'){
  const next=Number(v),p=shown();
  if(!p||!Number.isInteger(next)||next<0||next>=p.snapshot.spreads.length||next===ri)return;
  if(!mayLeaveReview('another spread')){
   el.value=String(ri);return;
  }
  ri=next;draw();host.querySelector('[data-input="reviewspread"]')?.focus({preventScroll:true});return;
 }
 if(name==='side'||name==='frame'){
  const focused=document.activeElement===el;
  if(name==='side'){side=v;which=0;}else which=Number(v);
  draw();if(focused)host.querySelector('[data-input="'+name+'"]')?.focus({preventScroll:true});return;
 }
 const focusedInspector=['format','mode','layout'].includes(name)&&document.activeElement===el;
 if(name==='title'){state.title=v.trim()||'Wedding album';}else if(name==='spreadtitle'){s.title=v.trim();}else if(name==='format'){state.format=v;}else if(name==='mode'){s.mode=v;side=activePages(s)[0];which=0;}else if(name==='layout'){setLayout(s,side,v);which=0;}else if(name==='photo'){if(v&&ctx.getAlbumSource){void placeFromPicker(el,v,s,side,which);return;}setFrame(p,which,v);}else if(name==='rotation'||name==='zoom'){
   adjustFrame(p.boxes[which],name,Number(v));changed();
   host.querySelector('[data-input="'+name+'"]')?.focus({preventScroll:true});return;
 }else if(name==='x'||name==='y'){
  // Native range inputs fire change after each arrow key. Replacing one
  // here would drop its focus and stop repeated keyboard adjustments.
  const box=p.boxes[which];box[name]=Number(v);paintCrop(el);
  const swatch=host.querySelector('.al-swatch[aria-current="true"]');
  const leaf=swatch?.querySelectorAll('.al-page')[activePages(s).indexOf(side)];
  const thumbnail=leaf?.querySelectorAll('.al-frame')[which]?.querySelector('img');
  if(thumbnail)thumbnail.style.objectPosition=box.x+'% '+box.y+'%';
  persist();return;
 }else return;changed();if(focusedInspector)host.querySelector('[data-input="'+name+'"]')?.focus({preventScroll:true});}
 function paintCrop(input){
  const name=input.dataset.input;if(name!=='x'&&name!=='y')return;
  const image=host.querySelector('.al-stage .al-frame[data-selected="yes"] img'),b=state.spreads[cur][side].boxes[which];
  if(image)image.style.objectPosition=(name==='x'?input.value:b.x)+'% '+(name==='y'?input.value:b.y)+'%';
 }
 function liveCrop(e){paintCrop(e.target);}
 async function handle(e){const el=e.target.closest('button[data-act]');if(!el||!host.contains(el))return;
 const act=el.dataset.act;
 if(!sourceReady){if(act==='retry-source'&&sourceState==='error'){sourceRetryFocus=true;void sync();}return;}
 const s=state.spreads[cur],p=shown();const safe=()=>{if(!gone)draw();};
 if(reviewPending){note('Still saving this review. Try again in a moment.');return;}
 if(busy&&['freeze','print','portable'].includes(act))return;
 try{if(act==='inspect'){if(!busy)inspectSpread(el);}
 else if(act==='undo'||act==='redo')step(act==='undo');
 else if(act==='restore-layout'&&p&&!busy){
  if(conflicted)throw changedInAnotherTab();
  if(!mayLeaveReview('the restored layout')||!confirm('Replace the working layout with proof '+p.number+'? Frozen versions and their decisions stay unchanged.'))return;
  host.inert=true;
  try{
   const source=await currentSource();
   if(gone)return;
   if(p.source!==source.mode||selectionKey(p.photoSelection)!==selectionKey(source.selection)||
     Object.keys(p.assets).some(id=>!source.photos.has(id)))
     throw Error('This proof uses a different selection or unavailable photos. Open the current gallery before restoring.');
   const next={...clone(state),...restoreLayout(p.snapshot)};
   await saveCurrent(next);
   if(gone)return;
   state=next;remember();useSource(source);tab='edit';browse(0);
   note('Restored proof '+p.number+' into the working copy. Approvals remain on their original versions.');
  }finally{host.inert=false}
 }
 else if(act==='reopen-album'){await reopenSavedAlbum();}
 else if(act==='edit'){
  if(tab==='proofs'){
   if(!mayLeaveReview('the layout desk'))return;
   ++gen;release();
  }
  tab='edit';draw();
 }
 else if(act==='proofs'){tab='proofs';if(state.proofs.length)await getRevision(p?.id||state.proofs.at(-1).id);else draw();}
 else if(act==='prev'||act==='next'){
  const focused=document.activeElement===el;
  browse(cur+(act==='next'?1:-1));
  if(focused)(host.querySelector('[data-act="'+act+'"]:not(:disabled)')||
    host.querySelector('[data-act="'+(act==='next'?'prev':'next')+'"]:not(:disabled)'))?.focus({preventScroll:true});
 }
 else if(act==='go'){
  const focused=document.activeElement===el;
  browse(Number(el.dataset.i));
  if(focused)host.querySelector('[data-act="go"][data-i="'+cur+'"]:not(:disabled)')?.focus({preventScroll:true});
 }
 else if(act==='frame'){side=el.dataset.side;which=Number(el.dataset.i);draw();host.querySelector('[data-input="photo"]')?.focus({preventScroll:true});}
 else if(act==='add'){const focused=document.activeElement===el;state.spreads.splice(cur+1,0,spread());persist();browse(cur+1);if(focused)host.querySelector('[data-act="add"]:not(:disabled)')?.focus({preventScroll:true});}
 else if(act==='save-layout'){
  download(new Blob([encodeLayoutCard(s)],{type:'application/json'}),'shubhavele-spread-layout.json');
  note('Downloaded the frame arrangement only. No project content is included.');
 }
 else if(act==='open-layout')host.querySelector('[data-layout-file]').click();
 else if(act==='copy'){const focused=document.activeElement===el;const n=clone(s);n.id=globalThis.crypto.randomUUID();n.title=s.title?s.title+' · copy':'';state.spreads.splice(cur+1,0,n);persist();browse(cur+1);if(focused)host.querySelector('[data-act="copy"]:not(:disabled)')?.focus({preventScroll:true});}
 else if(act==='up'||act==='down'){
  const to=cur+(act==='up'?-1:1),focused=document.activeElement===el;
  if(to<0||to>=state.spreads.length)return;
  move(state.spreads,cur,to);persist();browse(to);
  note('Spread moved to position '+(cur+1)+' of '+state.spreads.length+' in the working copy.');
  if(focused)(host.querySelector('[data-act="'+act+'"]:not(:disabled)')||
    host.querySelector('[data-act="'+(act==='up'?'down':'up')+'"]:not(:disabled)'))?.focus({preventScroll:true});
 }
 else if(act==='delete'&&state.spreads.length>1){if(window.confirm('Remove this spread from the working copy? Frozen proofs are not changed.')){state.spreads.splice(cur,1);persist();browse(Math.min(cur,state.spreads.length-1));}}
 else if(act==='freeze'&&!busy){
  if(conflicted)throw changedInAnotherTab();
  busy=true;draw();const next=clone(state),expected=selectionKey(photoSelection),mode=srcMode;
  if(ctx.getAlbumSource){
   const latest=await currentSource();if(gone)return;
   ++fetchN;useSource(latest);
   if(expected!==selectionKey(photoSelection)||mode!==srcMode)
    throw Error('The gallery selection changed. Check the photos, then make a proof again.');
  }
  const source=srcMode,selection=photoSelection,sourcePhotos=[...photos.values()];let pr,replacement=false;
  try{pr=freezeProof(next,sourcePhotos,{source,photoSelection:selection});}catch(err){
   if(err.code!=='ALBUM_DUPLICATE_PROOF')throw err;
   const old=next.proofs.at(-1);
   let pixels;
   try{pixels=await loadProofPixels(pid,old);}catch{throw Error('Could not check the existing proof. Try again without changing your layout.');}
   if(gone)return;
   if(Object.keys(old.assets).every(id=>validBlob(pixels.get(id))))throw err;
   pr=freezeProof(next,sourcePhotos,{source,photoSelection:selection,missingMediaOf:old.id});replacement=true;
  }
  await saveProofPixels(pid,pr,sourcePhotos);
  if(gone){await discardUnrecordedProof(pr);return;}
  // Append only the captured snapshot; never overwrite edits made while images decoded.
  state.proofs.push(pr);
  try{await persist();}catch(err){
   state.proofs=state.proofs.filter(p=>p.id!==pr.id);
   const discarded=await discardUnrecordedProof(pr);
   if(err.code===conflictCode)throw err;
   throw Error(discarded?'Could not save this proof. Your working copy is unchanged. Try again.':
    'Proof save could not be confirmed. Reopen the album before retrying.');
  }
  tab='proofs';ri=0;
  note('Revision '+pr.number+' frozen.'+(replacement?' Previous approvals were not copied.':' Image previews included.'));
  await getRevision(pr.id);
 }
 else if(act==='rprev'||act==='rnext'){
  if(!mayLeaveReview('another spread'))return;
  const focused=document.activeElement===el;
  ri+=act==='rnext'?1:-1;draw();
  if(focused)(host.querySelector('[data-act="'+act+'"]:not(:disabled)')||reviewInput('reviewspread'))?.focus({preventScroll:true});
 }
 else if(['approve','changes','note'].includes(act)&&p){
  if(proofPhotos.size!==Object.keys(p.assets).length)throw Error('Restore the frozen images before reviewing.');
  const spreadIndex=ri,{comment,reviewer}=reviewText();
  const saved=await saveProofReview(p,next=>review(next,next.snapshot.spreads[spreadIndex].id,
    act==='approve'?'approved':act==='changes'?'changes':'note',comment,reviewer));
  if(saved){
   const pending=reviewText();
   if(pending.comment===comment&&pending.reviewer===reviewer)setReviewText({});
   note('Saved for spread '+(spreadIndex+1)+' of revision '+p.number+'.');draw();
  }
 }
 else if(act==='portable'&&p&&!busy){
  busy=true;
  // Capture the selected revision's Blob references before FileReader can
  // yield. Switching revisions clears the visible proof's image map.
  const pixels=new Map(proofBlobs),ids=Object.keys(p.assets),embedded=new Map();
  if(ctx.beforeExport)await ctx.beforeExport();
  if(ids.some(id=>!pixels.get(id)))throw Error('A frozen image is unavailable.');
  for(const id of ids)embedded.set(id,{src:await fileText(pixels.get(id))});
  const r=await fetch(style);if(!r.ok)throw Error('Could not load proof stylesheet.');
  // Review recipients need an accessible position, not a studio filename.
  const photoAlt=(side,i)=>'Photo '+(i+1)+(side==='panorama'?' on this spread':' on the '+side+' page');
  const html=portableHTML(p,s=>thumb(s,embedded,{ratio:FORMATS[p.snapshot.format].ratio,photoAlt}),await r.text());
  if(gone)return;
  if(ctx.beforeExport)await ctx.beforeExport();if(gone)return;
  download(new Blob([html],{type:'text/html'}),'album-review-r'+p.number+'.html');
  note('Private offline review downloaded. It includes the images; return responses as JSON.');
 }
 else if(act==='import'&&p){host.querySelector('[data-import]').click();}
 else if(act==='print'&&p&&!busy){busy=true;note('Preparing frozen proof pages…');const blob=await renderPages(p,(s,frozenPhotos)=>thumb(s,frozenPhotos,{ratio:FORMATS[p.snapshot.format].ratio}),proofBlobs);if(ctx.beforeExport)await ctx.beforeExport();if(gone)return;download(blob,'album-proof-r'+p.number+'.pdf');if(ctx.afterProofPDF)await ctx.afterProofPDF(blob,p.number,p.snapshot);note('PDF proof downloaded. Open it to print.');}
 }catch(err){note(err?.message||'Album action failed.');}finally{if(act==='freeze'||act==='print'||act==='portable'){busy=false;safe();}}}
 async function change(e){
  try{
   const el=e.target;
   if(el.matches('[data-layout-file]')){
    const f=el.files?.[0];el.value='';await addLayoutFile(f);return;
   }
   if(el.matches('[data-import]')){
    const f=el.files?.[0],p=shown();el.value='';
    if(!f||!p)return;
    if(f.size>MAX_OFFLINE_RESPONSE_BYTES)throw Error('This response exceeds the '+MAX_OFFLINE_RESPONSE_BYTES/1024+' KiB limit.');
    const saved=await saveProofReview(p,async next=>applyOfflineReview(next,JSON.parse(await f.text())));
    if(saved){note('Imported offline decisions; reviewer identity is not verified.');draw();}
    return;
   }
   if(reviewPending){note('Still saving this review. Try again in a moment.');draw();return;}
   setValue(el);
  }catch(err){note(err?.message||'Could not save this edit.');}
 }
 host.addEventListener('change',change);host.addEventListener('input',liveCrop);host.addEventListener('click',handle);
 host.addEventListener('toggle',trayToggled,true);
 host.addEventListener('dragstart',dragStart);host.addEventListener('dragover',dragOver);
 host.addEventListener('drop',dropPhoto);host.addEventListener('dragend',clearDrag);
 document.addEventListener('studio:photos',sync);document.addEventListener('studio:approved',sync);draw();sync();
 const dispose=()=>{gone=true;closeInspection(false);++gen;release();document.removeEventListener('studio:photos',sync);document.removeEventListener('studio:approved',sync);host.removeEventListener('change',change);host.removeEventListener('input',liveCrop);host.removeEventListener('click',handle);host.removeEventListener('toggle',trayToggled,true);host.removeEventListener('dragstart',dragStart);host.removeEventListener('dragover',dragOver);host.removeEventListener('drop',dropPhoto);host.removeEventListener('dragend',clearDrag);host.remove();};
 // Worktable navigation may ask before replacing this component. Forced
 // removal of a project still calls dispose immediately; it never preserves
 // access to a removed project's media.
 dispose.mayLeave=mayLeaveWorktable;
 dispose.hasPendingReview=hasPendingReview;
 return dispose;
}

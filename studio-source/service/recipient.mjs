const csp="default-src 'none'; script-src 'self'; style-src 'self'; img-src blob:; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'";
const html=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Private photo review | Shubhavele</title><link rel="stylesheet" href="/review/style.css"><main><header><small>SHUBHAVELE &nbsp; / &nbsp; PRIVATE PROOF ROOM</small><h1 id="name">Your proof room</h1><p id="purpose">Opening your private review…</p></header><p id="status" role="status" aria-live="polite"></p><div id="controls"></div><div id="notes"></div><section id="grid" aria-label="Proof photographs"></section></main><script src="/review/client.js" defer></script></html>`;
const css=`#notes{overflow-wrap:anywhere}#notes textarea,#notes select{display:block;max-width:100%;font:inherit;padding:.4rem;margin:.5rem 0}#notes textarea{width:100%}*{box-sizing:border-box}body{margin:0;background:#f4f0e8;color:#25251f;font:16px/1.45 system-ui}main{max-width:1100px;margin:auto;padding:24px}header{padding:20px 0;border-bottom:1px solid #bab4a8}small{font-size:.72rem;letter-spacing:.14em;font-weight:700;color:#5c4d34}h1{font:clamp(2rem,7vw,4.4rem)/1.1 Georgia,serif;margin:.4em 0 .1em}#controls{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin:20px 0}button{font:inherit;color:inherit;cursor:pointer;padding:.6em 1em;border:1px solid #6b685e;background:#fffdf7;border-radius:6px}button:focus-visible,#tally:focus-visible{outline:3px solid #1e5982;outline-offset:2px}button:disabled,button[aria-disabled=true]{opacity:.7;cursor:not-allowed}#grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,215px),1fr));gap:16px}.proof{position:relative;display:grid;grid-template-rows:auto 1fr auto;text-align:left;padding:0;overflow:hidden}.proof[aria-pressed=true]{outline:3px solid #23573e}.proof[aria-pressed=true]:focus-visible{outline-color:#1e5982;box-shadow:inset 0 0 0 2px #23573e}.proof img,.empty{width:100%;aspect-ratio:4/3;object-fit:contain;background:#ded9cc}.empty{display:grid;place-items:center;color:#575445}.label{padding:10px;overflow-wrap:anywhere}.mark{padding:0 10px 10px;color:#294f3a;font-weight:650}.family{font-size:.85em}#status{min-height:1.5em;font-weight:600}#preview-note{color:#684321;flex-basis:100%}[hidden]{display:none!important}@media(max-width:500px){main{padding:16px}#grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.proof{font-size:.88rem}}`;
function browser(){
 const $=s=>document.getElementById(s),message=s=>{$('status').textContent=s};let token='',data,busy=false,epoch=0,controller,objectURLs=new Set(),observer,retrying=false;
 // Evaluation is a deliberately separate owner-authenticated lane; the
 // normal bearer-only recipient never sends the Studio account cookie.
 const evaluation=location.search==='?evaluation=1';
 // Cloudflare exact routes do not match a query string; the owner-only
 // slash-wildcard route must receive the canonical slash on the root API.
 const reviewPath=path=>'/api/review'+(evaluation&&path===''?'/':path)+(evaluation?'?evaluation=1':'');
 const credentials=evaluation?'same-origin':'omit';
 try{const fragment=new URLSearchParams(location.hash.slice(1)),key=fragment.get('review');if(location.hash)history.replaceState(null,'',location.pathname+(evaluation?'?evaluation=1':''));if(key&&/^ps1_[0-9a-f]{64}$/.test(key))token=key;}catch{}
 // Opening another private pass in the same tab must discard the previous gallery and re-authorize.
 window.addEventListener('hashchange',()=>{if(location.hash)location.reload()});
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
 function gate(){const box=$('controls'),form=el('form'),label=el('label','Your review pass '),field=el('input'),submit=el('button','Open private review');field.type='password';field.autocomplete='off';field.spellcheck=false;field.required=true;field.id='review-pass';label.htmlFor=field.id;label.append(field);submit.type='submit';form.append(label,submit);const enter=()=>{const value=field.value.trim();if(!/^ps1_[0-9a-f]{64}$/.test(value)){message('Enter the full pass beginning ps1_.');field.focus();return}token=value;field.value='';reload()};form.onsubmit=e=>{e.preventDefault();enter()};box.replaceChildren(form)}

 async function call(path,method='GET',body){
  const reviewRead=path===''&&method==='GET';
  let r;
  try{r=await fetch(reviewPath(path),{method,cache:'no-store',credentials,headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});}
  catch(e){if(!reviewRead)throw e;throw Object.assign(Error('Could not reach the private review.'),{temporaryReviewRead:true});}
  let v;try{v=await r.json()}catch{v={}}
  if(!r.ok){const e=new Error(v.error||'Review unavailable');e.status=r.status;e.temporaryReviewRead=reviewRead&&r.status>=500;throw e}
  return v;
 }
 function el(tag,txt,cls){const a=document.createElement(tag);if(txt!==undefined)a.textContent=txt;if(cls)a.className=cls;return a}
 function clean(){controller?.abort();controller=new AbortController();observer?.disconnect();objectURLs.forEach(u=>URL.revokeObjectURL(u));objectURLs.clear();retrying=false;epoch++}
 const tiles=new Map();
 // Preserve a reader's current place across writes and, when a conflict requires
 // a fresh rendering, return to the same logical control, not the first proof.
 function pending(button,on){if(on&&!button.disabled)button.setAttribute('aria-disabled','true');else button.removeAttribute('aria-disabled')}
 function reviewFocus(){
  const active=document.activeElement;
  for(const [assetId,tile]of tiles)if(tile.button===active)return {assetId};
  if(['approve','review-close','retry-previews','retry-review','tally'].includes(active?.id))return {id:active.id};
  return null;
 }
 function restoreReviewFocus(marker,tally){
  if(!marker)return;
  const control=marker.assetId?tiles.get(marker.assetId)?.button:$(marker.id);
  (control&&!control.disabled&&!control.hidden?control:tally).focus({preventScroll:true});
 }
 const unavailable=t=>!t||t.state==='missing'||t.state==='unavailable';
 const blockedPicks=()=>data.selectedAssetIds.some(id=>unavailable(tiles.get(id)));
 async function loadPhoto(id,stamp){
  const t=tiles.get(id);if(stamp!==epoch||!t||t.loading||t.state==='ready'||t.state==='missing')return;
  const signal=controller.signal,wasUnavailable=t.state==='unavailable';t.loading=true;t.pic.textContent='Loading proof…';let url,shown=false;
  try{
   const r=await fetch(reviewPath('/proofs/'+encodeURIComponent(id)),{headers:{Authorization:'Bearer '+token},credentials,cache:'no-store',signal});
   if(!r.ok||r.headers.get('Content-Type')?.split(';',1)[0].trim().toLowerCase()!=='image/png'){await r.body?.cancel();throw Error()}
   const blob=await r.blob();if(stamp!==epoch)return;
   url=URL.createObjectURL(blob);objectURLs.add(url);
   const img=new Image();img.alt='';
   await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=url;});
   if(stamp!==epoch)return;
   t.pic.replaceWith(img);shown=true;t.state='ready';
  }catch{if(stamp===epoch){t.pic.textContent='Preview unavailable';t.state='unavailable';}}
  finally{
   if(url&&!shown&&objectURLs.delete(url))URL.revokeObjectURL(url);
   if(stamp===epoch){t.loading=false;if(wasUnavailable||t.state==='unavailable')update()}
  }
 }
 async function retryPreviews(){
  if(busy||retrying)return;
  const stamp=epoch, ids=[...tiles].filter(([,t])=>t.state==='unavailable').map(([id])=>id);
  retrying=true;update();
  try{for(const id of ids){if(stamp!==epoch)return;await loadPhoto(id,stamp);}}
  finally{if(stamp===epoch){retrying=false;update()}}
 }
 function dirty(){return !!$('note-text') && $('note-text').value!==$('note-text').defaultValue}
 function renderNotes(){
   const box=$('notes');box.replaceChildren();
   if(!data.notes||data.locked||!data.selectedAssetIds.length)return;
   const label=el('label','Retouching notes for the Studio'),select=el('select');
   const input=el('textarea'),save=el('button','Save note'),discard=el('button','Discard edit');
   for(const id of data.selectedAssetIds){
     const item=data.items.find(i=>i.assetId===id);
     select.add(new Option(item.fileName+' · '+id,id));
   }
   const summary=el('ul');
   function showNotes(){
     summary.replaceChildren();
     for(const note of data.notes)if(data.selectedAssetIds.includes(note.assetId))
       summary.append(el('li',note.assetId+' · '+note.text));
   }
   input.id='note-text';input.maxLength=500;input.setAttribute('aria-label','Photo note');
   function read(){
     const note=data.notes.find(n=>n.assetId===select.value)?.text||'';
     input.defaultValue=note;input.value=note;showNotes();update();
   }
   input.oninput=update;select.onchange=read;discard.onclick=read;
   save.onclick=async()=>{
     if(busy||data.locked||!dirty())return;
     busy=true;update();
     try{
       const result=await call('/note','PUT',{expectedEdition:data.edition,assetId:select.value,text:input.value});
       data.edition=result.edition;data.notes=result.notes;read();message('Note saved');
     }catch(e){
       if(e.status!==400)await reload();
       message(e.message);
     }finally{busy=false;if(data)update()}
   };
   label.append(select);
   box.append(label,el('p','Only notes on the final photos are sent to the Studio. Save an empty note to remove it.'),input,save,discard,summary);
   read();
 }
 function update(){
   const box=$('notes');
   if($('note-text')){
     $('note-text').disabled=busy;
     box.querySelector('select').disabled=busy||dirty();
     for(const b of box.querySelectorAll('button'))b.disabled=busy||!dirty();
   }
const picks=new Set(data.selectedAssetIds),active=document.activeElement;let moved=false;for(const [id,t]of tiles){
  const picked=picks.has(id),held=unavailable(t);
  t.button.disabled=data.locked||(held&&!picked);pending(t.button,busy);
  moved=moved||(active===t.button&&t.button.disabled);
  t.button.setAttribute('aria-pressed',String(picked));t.mark.textContent=picked?(held&&!data.locked?'✓ Selected · remove':'✓ Selected'):(held?'Preview required':'Select photo');
 }
 const button=$('approve'),blocked=blockedPicks();
 if(button){button.disabled=dirty()||data.locked||!picks.size||blocked;pending(button,busy);moved=moved||(active===button&&button.disabled)}
 const retry=$('retry-previews'),tally=$('tally'),hidden=!retrying&&![...tiles.values()].some(t=>t.state==='unavailable');
 retry.hidden=hidden;pending(retry,busy||retrying);
 const failedSelection=data.selectedAssetIds.some(id=>tiles.get(id)?.state==='unavailable');
 const recovery=failedSelection?'Retry unavailable previews or remove': 'Ask the photographer for the missing previews or remove';
 $('preview-note').textContent=!data.locked&&blocked?(data.role==='couple'
  ?'Some selected previews are unavailable. '+recovery+' those selections before finalizing.'
  :'Some suggested previews are unavailable. '+recovery+' those suggestions.'):'';
 tally.textContent=picks.size+' of '+data.items.length+' selected'+(data.locked?(data.role==='family'?' · Suggestions closed':' · Finalized'):'');
 if(moved||(hidden&&active===retry))(hidden?tally:retry).focus({preventScroll:true});}
 async function save(id){if(dirty()){message('Save or discard your note before changing photos.');return}if(busy||data.locked)return;const ids=new Set(data.selectedAssetIds);if(!ids.has(id)&&unavailable(tiles.get(id)))return;busy=true;update();ids.has(id)?ids.delete(id):ids.add(id);message('Saving…');try{const r=await call('/picks','PUT',{expectedEdition:data.edition,selectedAssetIds:[...ids]});data.edition=r.edition;data.selectedAssetIds=r.selectedAssetIds;renderNotes();message('Saved')}catch(e){await reload();message(e.status===409?'Another device changed these picks. Showing the current selection.':e.message)}finally{busy=false;if(data)update()}}
 async function approve(){if(dirty()||busy||data.locked||!data.selectedAssetIds.length||blockedPicks()||!confirm('Finalize these '+data.selectedAssetIds.length+' photos? Your studio will receive this exact selection and it cannot be edited.'))return;busy=true;update();try{await call('/approve','POST',{expectedEdition:data.edition,...(data.notes?{notes:data.notes.filter(n=>data.selectedAssetIds.includes(n.assetId))}:{})});await reload();message('Approved. Your studio can now see this exact selection.')}catch(e){await reload();message(e.message)}finally{busy=false;if(data)update()}}
 function render(){const marker=reviewFocus();clean();const stamp=epoch;tiles.clear();$('name').textContent=data.name;$('purpose').textContent=(evaluation?'Private evaluation · only your signed-in Studio account. ':'')+(data.role==='family'?'Suggest your favorites. The couple decides the final list.':'Choose the photos for the album. Only the couple can finalize this gallery.');
 const ctrl=$('controls');ctrl.replaceChildren();const tally=el('strong');tally.id='tally';tally.tabIndex=-1;ctrl.append(tally);if(data.role==='couple'){const a=el('button','Approve final list');a.id='approve';a.onclick=approve;ctrl.append(a)}
 const close=el('button','Close private review');close.id='review-close';close.onclick=()=>{token='';clean();location.replace(evaluation?'/desk/':'/review/')};ctrl.append(close);
 const retry=el('button','Retry unavailable previews');retry.id='retry-previews';retry.hidden=true;retry.onclick=retryPreviews;ctrl.append(retry);
 const note=el('span');note.id='preview-note';note.setAttribute('role','status');ctrl.append(note);
 observer=new IntersectionObserver(items=>{for(const hit of items)if(hit.isIntersecting){observer.unobserve(hit.target);loadPhoto(hit.target.dataset.id,stamp)}},{rootMargin:'120px'});
 const grid=$('grid');grid.replaceChildren();for(const item of data.items){const b=el('button',undefined,'proof'),pic=el('span',item.hasProof?'Loading proof…':'Preview not available yet','empty');pic.dataset.id=item.assetId;b.append(pic,el('span',(item.ceremony?item.ceremony+' · ':'')+item.fileName+' · '+item.assetId,'label'));const mark=el('span','','mark');b.append(mark);const count=data.familyCounts?.[item.assetId];if(count>0)b.append(el('span',count+' family suggestion'+(count===1?'':'s'),'label family'));b.onclick=()=>save(item.assetId);tiles.set(item.assetId,{button:b,mark,pic,state:item.hasProof?'waiting':'missing',loading:false});grid.append(b);if(item.hasProof)observer.observe(pic)}renderNotes();update();restoreReviewFocus(marker,tally)}
 function reviewReadRetry(){
  $('name').textContent='Private review temporarily unavailable';
  $('purpose').textContent='Retry to check this same pass. Retrying does not resubmit any selections.';
  message('The private review could not be loaded. You can retry without entering the pass again.');
  const button=el('button','Retry private review');button.id='retry-review';button.type='button';
  button.onclick=()=>{
   if(button.getAttribute('aria-disabled')==='true')return;
   pending(button,true);message('Checking this review pass…');reload();
  };
  $('controls').replaceChildren(button);button.focus();
 }
 async function reload(){
  try{
   if(!token)throw Error('Open the full private link from your photographer.');
   data=await call('');
   if(data.role==='couple'&&data.locked&&data.approval)data.selectedAssetIds=data.approval.assetIds;
   render();message(data.locked?'This gallery has a final selection.':'Your selections save as you go.');
  }catch(e){
   const wasRetry=document.activeElement?.id==='retry-review';
   clean();data=null;$('notes').replaceChildren();tiles.clear();$('controls').replaceChildren();$('grid').replaceChildren();
   // Only a temporary metadata-read failure can reuse the current in-memory
   // pass. The server still authorizes every retry; there is no write replay.
   if(token&&e.temporaryReviewRead){reviewReadRetry();return;}
   token='';$('name').textContent='Private review unavailable';$('purpose').textContent=evaluation?'Open Studio with the approved account and create a current private evaluation review.':'Ask your photographer for a current link.';
   message(e.message);
   if(evaluation){const a=el('a','Return to your Studio');a.href='/desk/';$('controls').replaceChildren(a);return;}
   gate();
   if(wasRetry)$('review-pass').focus();
  }
 }
 reload();
}
const js='('+browser.toString()+')();';
export function reviewPage(request,path){
 if(request.method!=='GET')return null;const entry={'/review/':['text/html',html],'/review/style.css':['text/css',css],'/review/client.js':['application/javascript',js]}[path];
 if(!entry)return null;return new Response(entry[1],{headers:{'Content-Type':entry[0]+'; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':csp,'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'}});
}

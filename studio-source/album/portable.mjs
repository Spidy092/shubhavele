// A self-contained file, not a hosted or identity-verified link.
import {MAX_OFFLINE_RESPONSE_BYTES} from './model.mjs';
const esc=t=>String(t??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
function reviewScript(maxResponseBytes){
 const file=document.querySelector('[data-review]'),all=[...document.querySelectorAll('[data-page]')],status=document.querySelector('output');
 document.querySelector('form').addEventListener('submit',e=>{
  e.preventDefault();const spreads=[];
  for(const el of all){
   const decision=el.querySelector('select').value,note=el.querySelector('textarea').value.trim();
   if(!decision||decision==='changes'&&!note){
    el.querySelector(!decision?'select':'textarea').focus();
    status.textContent='Please give a decision on each spread and a note for requested changes.';return;
   }
   spreads.push({id:el.dataset.page,decision,note});
  }
  const result={kind:'shubhavele.album.review.1',id:typeof crypto.randomUUID==='function'?crypto.randomUUID():Date.now().toString()+'-'+Math.random().toString(36).slice(2),revision:file.dataset.review,reviewer:document.querySelector('#reviewer').value,spreads};
  // Check encoded bytes rather than characters so multilingual notes use the
  // same limit in this offline file and the photographer's import dialog.
  const response=new Blob([JSON.stringify(result)],{type:'application/json'});
  if(response.size>maxResponseBytes){
   status.textContent='This review file is too large ('+Math.ceil(response.size/1024)+' KiB; limit '+maxResponseBytes/1024+' KiB). Shorten some notes and try again. Your notes are still here.';return;
  }
  const u=URL.createObjectURL(response),a=document.createElement('a');
  a.download='album-review-r'+file.dataset.number+'.json';a.href=u;a.click();setTimeout(()=>URL.revokeObjectURL(u),30000);
  status.textContent='Review saved. Return the downloaded JSON file to your photographer. Nothing is sent automatically.';
 });
 // Edits after the previous local download must not retain its completion feedback.
 const form=document.querySelector('form');
 const markEdited=e=>{
  if(e.target?.matches?.('select,textarea,#reviewer')&&status.textContent==='Review saved. Return the downloaded JSON file to your photographer. Nothing is sent automatically.')
   status.textContent='Review edited after the previous download. Download another copy before returning it. Nothing is sent automatically.';
 };
 form.addEventListener('input',markEdited);form.addEventListener('change',markEdited);
 // Describe the existing note condition as soon as a spread decision changes.
 for(const el of all){
  const select=el.querySelector('select'),note=el.querySelector('textarea');
  const describe=()=>{
   const required=String(select.value==='changes');
   if(note.getAttribute('aria-required')!==required)note.setAttribute('aria-required',required);
  };
  select.addEventListener('change',describe);describe();
 }
 // Static viewers can display the pages without advertising a submit action
 // they cannot perform. Enhance only after the local handler is attached.
 for(const control of document.querySelectorAll('[data-review-controls]'))control.hidden=false;
 document.querySelector('[data-review-fallback]').hidden=true;
}
export function portableHTML(proof,render,css){
 const gall=proof.photoSelection?.revision;
 const source=proof.source==='approved'?'Uses an approved photo selection'+(Number.isSafeInteger(gall)&&gall>0?' · Gallery v'+gall:'')+'.':proof.source==='sample'?
   'Uses illustrative sample photos.':'The source photos were not recorded as approved.';
 const pages=proof.snapshot.spreads.map((s,i)=>'<article data-page="'+esc(s.id)+'"><div class="al-k">Spread '+(i+1)+' / '+proof.snapshot.spreads.length+'</div><h2>'+esc(s.title||'Spread '+(i+1))+'</h2>'+render(s)+'<div data-review-controls hidden><label>Decision<select required><option value="">Choose…</option><option value="approved">Approve this spread</option><option value="changes">Request changes</option></select></label><label>Spread notes (required for requested changes)<textarea aria-required="false" maxlength="1000" rows="2"></textarea></label></div></article>').join('');
 return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; img-src data:; style-src &#39;unsafe-inline&#39;; script-src &#39;unsafe-inline&#39;; form-action &#39;none&#39;; base-uri &#39;none&#39;"><title>'+esc(proof.snapshot.title)+' — proof '+proof.number+'</title><style>'+css+'\nbody{margin:0;background:#f2f0e9;color:#26362c;font:16px/1.5 system-ui}.portable{max-width:850px;margin:auto;padding:24px 15px}.portable h1{font:40px/1.05 Georgia,serif}.portable h2{font:23px/1.2 Georgia,serif}.portable h1,.portable h2{overflow-wrap:anywhere}.portable article{background:#fffdf9;border:1px solid #cdccbe;border-radius:10px;margin:20px 0;padding:15px}.portable label{display:block;font-weight:600;margin:.55rem 0}.portable label>*{display:block;width:100%;margin:.25rem 0}.portable output{display:block;margin:8px 0}</style><main class="al-host portable" data-review="'+esc(proof.id)+'" data-number="'+proof.number+'"><p class="al-k">Shubhavele / Private review file</p><h1>'+esc(proof.snapshot.title)+'</h1><p>Review '+proof.number+'. '+source+' This is a frozen layout for review, not an approval record.</p><p data-review-fallback><strong>Viewing only.</strong> Open this file in a browser with JavaScript enabled to fill in and download your review.</p><p data-review-controls hidden>Review each spread and return your downloaded response to the photographer. Your notes are not sent or saved automatically.</p><form>'+pages+'<div data-review-controls hidden><label>Your name<input id="reviewer" maxlength="80" required autocomplete="off"></label><button class="al-primary">Download my review</button><output aria-live="polite"></output></div></form></main><script>('+reviewScript.toString()+')('+MAX_OFFLINE_RESPONSE_BYTES+');</script></html>';
}

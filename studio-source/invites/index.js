import {modes,esc,sanitize,safePhoto,artwork,missing,dateTitle} from './designs.js';
import {createExport,bookletPages} from './exports.js';
const MODE_KEY='stationery-mode-v1', key=m=>'stationery-document-v1:'+m;
const TEXT_FIELDS=['one','two','date','time','venue','message'],HISTORY_LIMIT=30;
function draftReadiness(d){return missing(d)||'Name and date supplied for this draft. Rights, print approval and publication are not verified.'}
function programmeOmission(d){const count=d.events.filter(e=>!e.title.trim()&&(e.when.trim()||e.where.trim())).length;return count===0?'':count===1?'1 unnamed ceremony contains details not shown in the preview. Add its name to include those details.':count+' unnamed ceremonies contain details not shown in the preview. Add their names to include those details.'}
function fileName(s){return String(s).normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-+|-+$/g,'').slice(0,65)||'wedding'}
async function localImage(src){
 const im=new Image();im.src=src;await im.decode();
 const ratio=Math.min(1,1000/Math.max(im.naturalWidth,im.naturalHeight));
 const c=document.createElement('canvas');c.width=Math.max(1,Math.round(im.naturalWidth*ratio));c.height=Math.max(1,Math.round(im.naturalHeight*ratio));const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(im,0,0,c.width,c.height);const result=c.toDataURL('image/jpeg',.8);if(!safePhoto(result))throw Error('Please choose a smaller portrait.');return result;
}
export function mountInvites(root,ctx){
 const sessionDrafts=new Map(),portraitIntents=new Map(),saveReceipts=new Map(),editHistories=new Map();const initial=ctx.load(MODE_KEY,'invitation');let mode=Object.hasOwn(modes,initial)?initial:'invitation',d=sanitize(ctx.load(key(mode),{}),ctx.project,mode),busy=false,alive=true,change=0,approvedListIntent=0;
 const $=s=>root.querySelector(s);const note=m=>{if(!alive)return;const el=$('.inv-status');if(el)el.textContent=m;ctx.announce?.(m)};
 // A decode can finish after a later upload, approved choice or removal.
 // Only the latest explicit request in the currently open edition may write.
 function portraitIntent(){
  const edition=mode,ticket=Symbol();portraitIntents.set(edition,ticket);
  return ()=>alive&&mode===edition&&portraitIntents.get(edition)===ticket;
 }
 function settleSave(edition,version,mark,notice=''){
  if(!alive||saveReceipts.get(edition)?.version!==version)return;
  saveReceipts.set(edition,{version,mark,notice});
  if(mode===edition){$('.inv-savemark').textContent=mark;if(notice)note(notice)}
 }
 function save(){
  const edition=mode,version=++change,previous=saveReceipts.get(edition);
  sessionDrafts.set(edition,structuredClone(d));saveReceipts.set(edition,{version,mark:'Saving draft…',notice:''});
  $('.inv-savemark').textContent='Saving draft…';
  if(previous?.notice&&$('.inv-status').textContent===previous.notice)$('.inv-status').textContent='';
  try{const result=ctx.save(key(edition),structuredClone(d));Promise.resolve(result).then(()=>settleSave(edition,version,'Draft saved'),()=>settleSave(edition,version,'Not saved','Could not save this draft. Keep the tab open and download a copy.'))}
  catch(e){settleSave(edition,version,'Not saved','Draft not saved. Keep this tab open and download a copy.')}
 }
 function historyFor(){if(!editHistories.has(mode))editHistories.set(mode,{past:[],future:[]});return editHistories.get(mode)}
 function textSnapshot(){return {...Object.fromEntries(TEXT_FIELDS.map(f=>[f,d[f]])),events:d.events.map(({title,when,where})=>({title,when,where}))}}
 function pushHistory(stack,value){stack.push(value);if(stack.length>HISTORY_LIMIT)stack.shift()}
 function renderHistoryControls(){const h=historyFor(),undo=$('[data-act=undoEdit]'),redo=$('[data-act=redoEdit]');if(undo)undo.disabled=!h.past.length;if(redo)redo.disabled=!h.future.length}
 function rememberEdit(){const h=historyFor();pushHistory(h.past,textSnapshot());h.future.length=0;renderHistoryControls()}
 function focusAfterHistory(act){
  const button=$('[data-act='+act+']');if(!button?.disabled)return;
  const other=$('[data-act='+(act==='undoEdit'?'redoEdit':'undoEdit')+']');if(other&&!other.disabled)other.focus();else $('[data-field="one"]')?.focus();
 }
 function restoreEdit(act){
  const h=historyFor(),undo=act==='undoEdit',from=undo?h.past:h.future,to=undo?h.future:h.past,current=textSnapshot();
  if(!from.length)return;
  while(from.length&&JSON.stringify(from.at(-1))===JSON.stringify(current))from.pop();
  if(!from.length){renderHistoryControls();focusAfterHistory(act);return}
  pushHistory(to,current);const next=from.pop();
  for(const f of TEXT_FIELDS){d[f]=next[f];const field=$('[data-field="'+f+'"]');if(field)field.value=d[f]}
  d.events=next.events.map(e=>({...e}));
  save();rows();preview();renderHistoryControls();
  focusAfterHistory(act);
 }
 const fld=(label,f,type,n,placeholder='')=>'<label><span>'+label+'</span><input data-field="'+f+'" type="'+type+'" maxlength="'+n+'" value="'+esc(d[f])+'" placeholder="'+esc(placeholder)+'"></label>';
 function layout(){
 const receipt=saveReceipts.get(mode),history=historyFor(),m=modes[mode],part=d.mode==='date'?'Postcard':d.mode==='card'?'Printed invitation':'Invitation';
 root.innerHTML='<div class="inv-module"><header class="inv-heading"><div><p class="inv-kicker">PAPER &amp; MOTION &nbsp; / &nbsp; STUDIO EDITIONS</p><h2>Stationery desk</h2><p>Design the invitation, announce the date, or send a card to print.</p></div><span class="inv-savemark" role="status">'+esc(receipt?.mark??'Project draft')+'</span></header><div class="inv-modes" role="group" aria-label="Choose a stationery product">'+Object.entries(modes).map(([id,x])=>'<button data-mode="'+id+'" aria-pressed="'+(id===mode)+'"><span>'+x.edition+'</span>'+x.title+'</button>').join('')+'</div><div class="inv-grid"><section class="inv-stage" aria-label="Card preview"><div class="inv-proofhead"><span>DESIGN PROOF &nbsp; / &nbsp; '+m.edition+'</span><span>5 × 7 IN</span></div><div class="inv-artboard" data-theme="'+mode+'"><div class="inv-art"></div></div><div class="inv-proofcaption"><div><b>'+m.name+'</b><small>'+m.line+'</small></div>'+(mode!=='card'?'<button data-act="replay">Replay motion</button>':'')+'</div><details class="inv-enclosures"><summary>Guest details &amp; print enclosures</summary><div class="inv-extra"></div></details></section><section class="inv-controls" aria-label="Edit stationery"><header><p class="inv-kicker">'+part.toUpperCase()+' &nbsp; / &nbsp; PERSONALISE</p><h3>Make it theirs.</h3></header><div class="inv-inline" role="group" aria-label="Text and programme editing history"><button type="button" data-act="undoEdit" '+(!history.past.length?'disabled':'')+'>Undo text or programme edit</button><button type="button" data-act="redoEdit" '+(!history.future.length?'disabled':'')+'>Redo text or programme edit</button></div><div class="inv-fields"><div class="inv-pair">'+fld('First name','one','text',64,'First name')+fld('Second name (optional)','two','text',64,'Second name')+'</div><div class="inv-pair">'+fld('Event date','date','date',10)+fld('Time (optional)','time','time',5)+'</div>'+fld('Venue (optional)','venue','text',110,'Venue and city')+'<label><span>Guest note (optional)</span><textarea data-field="message" rows="3" maxlength="240" placeholder="Add a welcome or a note for guests">'+esc(d.message)+'</textarea></label></div><details class="inv-opt"><summary>Portrait &amp; artwork</summary><p>The full design works without a portrait. Add a JPEG, PNG or WebP, or choose a couple-approved photo.</p><label class="inv-file"><span>Upload portrait</span><input type="file" accept="image/jpeg,image/png,image/webp" data-photo></label><div class="inv-inline"><button data-act="approved">Choose approved photo</button><button data-act="removePhoto">Remove portrait</button></div><div class="inv-approved"></div>'+(mode!=='card'?'<label class="inv-check"><input type="checkbox" data-motion '+(d.motion?'checked':'')+'> Animate the guest opening</label>':'')+'</details><details class="inv-opt inv-program"><summary>Programme <span class="inv-count"></span></summary><p>Add a ceremony, time and place to the guest invitation and PDF enclosure. PNG and JPG show only the card front. <span class="inv-programme-status" role="status">'+esc(programmeOmission(d))+'</span></p><div class="inv-rows"></div><button data-act="addEvent">+ Add ceremony</button></details><section class="inv-delivery"><h4>Export stationery</h4><p class="inv-readiness" role="status">'+esc(draftReadiness(d))+'</p><div class="inv-exports"><button class="inv-main" data-out="pdf">Download PDF proof</button><button data-out="png">Download PNG</button><button data-out="jpg">Download JPG</button>'+(mode!=='card'?'<button data-out="html">Download guest HTML</button>':'')+'</div><p>JPG and PNG: 1500 × 2100 px card front for sharing. PDF proof: 5 × 7 in, RGB, no bleed. Print approval and rights are not verified in Studio.'+(mode!=='card'?' Guest HTML opens offline.':'')+'</p><p class="inv-status" role="status">'+esc(receipt?.notice??'')+'</p></section></section></div></div>';
 // HTML parsing removes a leading newline from textarea contents; restore the exact draft value.
 const messageField=$('[data-field="message"]');if(messageField)messageField.value=d.message;
 preview();rows();
 }
 function rows(){const e=$('.inv-rows');e.innerHTML=d.events.map((v,i)=>'<fieldset><legend>Ceremony '+(i+1)+'</legend>'+[['title','Ceremony name',75],['when','Date and time',80],['where','Location',100]].map(([f,l,n])=>'<label><span>'+l+'</span><input data-event="'+i+'" data-part="'+f+'" value="'+esc(v[f])+'" maxlength="'+n+'"></label>').join('')+'<div class="inv-inline"><button data-act="up" data-i="'+i+'" '+(i===0?'disabled':'')+'>Move up</button><button data-act="down" data-i="'+i+'" '+(i===d.events.length-1?'disabled':'')+'>Move down</button><button data-act="removeEvent" data-i="'+i+'">Remove</button></div></fieldset>').join('');$('.inv-count').textContent=d.events.length?'· '+d.events.length:''}
 function preview(replay=false){
 const readiness=$('.inv-readiness'),message=draftReadiness(d);if(readiness.textContent!==message)readiness.textContent=message;
 $('.inv-art').innerHTML=artwork(d);$('.inv-art').classList.remove('moving');if(replay&&d.motion&&!matchMedia('(prefers-reduced-motion: reduce)').matches){void $('.inv-art').offsetWidth;$('.inv-art').classList.add('moving')}
 const programmeStatus=$('.inv-programme-status'),omission=programmeOmission(d);if(programmeStatus&&programmeStatus.textContent!==omission)programmeStatus.textContent=omission;
 const extra=$('.inv-extra');const ev=d.events.filter(x=>x.title.trim());
 extra.innerHTML='<b>'+esc([d.one,d.two].filter(Boolean).join(' & '))+'</b><p>'+esc([dateTitle(d.date),d.time,d.venue].filter(Boolean).join(' · '))+'</p>'+(d.message?'<p>'+esc(d.message)+'</p>':'')+ev.map(x=>'<p><strong>'+esc(x.title)+'</strong><br>'+esc([x.when,x.where].filter(Boolean).join(' · '))+'</p>').join('')+'<small>'+ (1+bookletPages(d).length)+' PDF page(s) including the card front.</small>';
 const rm=$('[data-act=removePhoto]');if(rm)rm.disabled=!d.photo;
 const rep=$('[data-act=replay]');if(rep)rep.disabled=!d.motion;
 }
 function input(e){
 let t=e.target;if(t.matches('[data-field]')){const f=t.dataset.field;
  if(f==='date'){
   const unsupportedDate='Choose a date with a four-digit year. Your draft date has not changed.';
   // Native date inputs may expose extended years, but the existing draft supports YYYY-MM-DD.
   if(/^\d{5,}-\d{2}-\d{2}$/.test(t.value)){t.value=d.date;note(unsupportedDate);return}
   if($('.inv-status').textContent===unsupportedDate)$('.inv-status').textContent='';
  }
  if(TEXT_FIELDS.includes(f)&&d[f]!==t.value)rememberEdit();d[f]=t.value;save();preview()}else if(t.matches('[data-event]')){const row=d.events[Number(t.dataset.event)],part=t.dataset.part;if(row){if(['title','when','where'].includes(part)&&row[part]!==t.value)rememberEdit();row[part]=t.value;save();preview()}}
 }
 async function changeInput(e){const t=e.target;if(t.matches('[data-motion]')){d.motion=t.checked;save();preview()}
 if(!t.matches('[data-photo]')||!t.files?.length)return;
 const f=t.files[0],isCurrent=portraitIntent();t.value='';if(f.size>12*1024*1024||!['image/jpeg','image/png','image/webp'].includes(f.type)){note('Choose a JPEG, PNG or WebP under 12 MB.');return}
 const url=URL.createObjectURL(f);
 try{const val=await localImage(url);if(isCurrent()){d.photo=val;save();preview();note('Portrait added to this design.')}}catch{if(isCurrent())note('That image could not be opened. Try a JPEG, PNG or WebP.')}finally{URL.revokeObjectURL(url)}}
 async function click(e){
 let b=e.target.closest('button');if(!b||!root.contains(b))return;
 if(b.dataset.mode){
 approvedListIntent++;mode=b.dataset.mode;d=sanitize(sessionDrafts.get(mode)??ctx.load(key(mode),{}),ctx.project,mode);try{ctx.save(MODE_KEY,mode)}catch{}layout();$('[data-mode="'+mode+'"]').focus();return;
 }
 const act=b.dataset.act,i=Number(b.dataset.i);
 if(act==='undoEdit'||act==='redoEdit'){restoreEdit(act);return}
 if(act==='addEvent'){if(d.events.length>=60){note('This document already has 60 ceremonies.');return}rememberEdit();d.events.push({title:'',when:'',where:''});save();rows();preview();$('.inv-rows fieldset:last-child input').focus();}
 if(act==='up'||act==='down'){const j=i+(act==='up'?-1:1);if(j>=0&&j<d.events.length){if(['title','when','where'].some(k=>d.events[i]?.[k]!==d.events[j]?.[k]))rememberEdit();[d.events[i],d.events[j]]=[d.events[j],d.events[i]];save();rows();preview();const next=$('[data-act="'+act+'"][data-i="'+j+'"]'),other=$('[data-act="'+(act==='up'?'down':'up')+'"][data-i="'+j+'"]');if(next&&!next.disabled)next.focus();else if(other&&!other.disabled)other.focus();else $('.inv-rows [data-event="'+j+'"]')?.focus();}}
 if(act==='removeEvent'&&d.events[i]){rememberEdit();d.events.splice(i,1);save();rows();preview();if(d.events.length){$('.inv-rows [data-event="'+Math.min(i,d.events.length-1)+'"]')?.focus()}else $('[data-act=addEvent]').focus()}
 if(act==='removePhoto'){portraitIntent();d.photo='';save();preview();note('Portrait removed.')}
 if(act==='replay'){preview(true);if(matchMedia('(prefers-reduced-motion: reduce)').matches)note('Your device requests reduced motion. The final artwork is shown.');}
 if(act==='approved'){
  const hold=mode,ticket=++approvedListIntent;const current=()=>alive&&hold===mode&&ticket===approvedListIntent;try{const pics=await ctx.getApprovedPhotos?.()||[];if(!current())return;
  const area=$('.inv-approved');area.replaceChildren();if(!pics.length){note('No couple-approved photos in this project yet. You can upload a portrait instead.');return}
  const safe=pics.filter(p=>{try{if(!p?.src)return false;const u=new URL(p.src,location.href);return /^data:image\/(jpeg|png|webp);base64,/i.test(p.src)||((u.protocol==='blob:'||/^https?:$/.test(u.protocol))&&u.origin===location.origin)}catch{return false}});
  if(!safe.length){note('Approved files have no images available in this workspace.');return}
  for(const p of safe){const pick=document.createElement('button');pick.type='button';pick.textContent=[p.name||'Approved portrait',p.ceremony||'No ceremony',String(p.id||'').slice(-12)].filter(Boolean).join(' · ');pick.addEventListener('click',async()=>{
   if(!alive||hold!==mode)return;
   const isCurrent=portraitIntent();
   try{const val=await localImage(p.src);if(isCurrent()){d.photo=val;save();preview();area.replaceChildren();note('Approved portrait added.')}}
   catch{if(isCurrent())note('Could not open that photo. Upload it from your device instead.')}
  });area.append(pick)}
  }catch{if(current())note('The approved list could not be opened.')}
 }
 if(b.dataset.out&&!busy){const issue=missing(d);if(issue){note(issue);$(d.one.trim()?'[data-field=date]':'[data-field=one]').focus();return}
 const captured=structuredClone(d),type=b.dataset.out;busy=true;b.disabled=true;
 try{const content=await createExport(captured,type);if(!alive)return;const u=URL.createObjectURL(content);const a=document.createElement('a');a.href=u;a.download=fileName([captured.one,captured.two].filter(Boolean).join('-'))+'-'+captured.mode+(type==='pdf'?'-proof':'')+'.'+type;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);note(type==='pdf'?'Draft PDF proof ready to download.':type.toUpperCase()+' download prepared.')}catch{note('The file could not be exported. The draft has not changed.')}finally{b.disabled=false;busy=false}}
 }
 layout();root.addEventListener('input',input);root.addEventListener('change',changeInput);root.addEventListener('click',click);
 return ()=>{alive=false;root.removeEventListener('input',input);root.removeEventListener('change',changeInput);root.removeEventListener('click',click)};
}

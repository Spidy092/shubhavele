import {EMPTY,LIMIT,validName,validGroup,record,toggle,makeApproval,exportCSV,exportManifest,filterPhotos} from './model.mjs';
const key='gallery.proofs.v1';
const E=(tag,attrs={},children=[])=>{const el=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(v==null)continue;if(k==='text')el.textContent=v;else if(k==='class')el.className=v;else if(k.startsWith('on'))el.addEventListener(k.slice(2),v);else el.setAttribute(k,v)}for(const c of children){if(c)el.append(c)}return el};
const btn=(label,action,cls='',attrs={})=>E('button',{type:'button',text:label,class:cls,onclick:action,...attrs});
const panelText=(txt)=>E('p',{class:'pg-note',text:txt});
const sel=(value,options,cb,label)=>{const s=E('select',{'aria-label':label,onchange:()=>cb(s.value,s)});for(const [v,n] of options)s.append(E('option',{value:v,text:n}));s.value=value;return s};
const short=id=>id.slice(-8), count=(n,w)=>n+' '+w+(n===1?'':'s');
const wrapLabel=(name,control)=>E('label',{class:'pg-field'},[E('span',{text:name}),control]);
const safeSrc=x=>{if(typeof x!=='string')return '';if(/^data:image\/(jpeg|png|webp|gif);base64,/i.test(x))return x;if(x.startsWith('data:image/svg+xml')&&x.length<220000)return x;try{let u=new URL(x,location.href);if(u.origin===location.origin&&['http:','https:','file:'].includes(u.protocol))return u.href}catch{}return ''};
const image=p=>{const src=safeSrc(p.src);return src?E('img',{src,alt:p.name,loading:'lazy',decoding:'async',draggable:'false'}):E('span',{class:'pg-placeholder',text:'No preview'})};
function saveFile(name,text,type='text/csv;charset=utf-8'){const url=URL.createObjectURL(new Blob([text],{type}));const a=E('a',{href:url,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000)}
const localLock=(name,fn)=>navigator.locks?navigator.locks.request(name,fn):fn();
async function shrink(file){
 if(!validName(file.name)||!['image/jpeg','image/png','image/webp'].includes(file.type)||!file.size||file.size>20*1024*1024)throw Error('Use a JPEG, PNG or WebP up to 20 MB.');
 const url=URL.createObjectURL(file);let im;try{im=new Image();im.src=url;await im.decode();if(!im.naturalWidth||!im.naturalHeight||im.naturalWidth*im.naturalHeight>90000000)throw Error('Image dimensions are too large.');const scale=Math.min(1,1600/Math.max(im.naturalWidth,im.naturalHeight)),canvas=E('canvas');canvas.width=Math.max(1,Math.round(im.naturalWidth*scale));canvas.height=Math.max(1,Math.round(im.naturalHeight*scale));const ct=canvas.getContext('2d',{alpha:false});ct.fillStyle='#fff';ct.fillRect(0,0,canvas.width,canvas.height);ct.drawImage(im,0,0,canvas.width,canvas.height);const src=canvas.toDataURL('image/jpeg',0.82);const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());const sha256=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');return {src,sha256}}finally{URL.revokeObjectURL(url)}
}
export function mountGallery(root,ctx){
 const lock='shubhavele:gallery:'+ctx.project.id;
 let active=true, photos=[], albumSource=null, role=['studio','family','couple'].includes(ctx.proofRole)?ctx.proofRole:'studio',group='',filter='',page=1,compare=[],lastStatus='',busy=false,modal=null,groupDraft='',renderTicket=0;
 const state=()=>record(ctx.load(key,EMPTY())), notice=(s)=>{lastStatus=s;const n=root.querySelector('[data-gallery-status]');if(n)n.textContent=s;ctx.announce?.(s)};

 function close(){if(modal){if(modal.open)modal.close();modal.remove();modal=null}}
 function dialog(titleText,content,onClose){close();const title=E('h3',{text:titleText,id:'pg-dialog-title'});const dlg=E('dialog',{class:'pg-dialog','aria-labelledby':'pg-dialog-title'},[E('header',{},[title,btn('Close',close,'pg-small')]),content]);document.body.append(dlg);modal=dlg;dlg.addEventListener('close',()=>{dlg.remove();if(modal===dlg)modal=null;onClose?.()},{once:true});dlg.showModal();return dlg}
 function clearId(a){return a.filter(id=>photos.some(p=>p.id===id))}
 async function change(id){
   if(busy)return;const dest=role;if(dest==='studio')return;
   try{await localLock(lock,async()=>{ctx.save(key,toggle(state(),dest,id,photos))});draw();const b=root.querySelector('[data-pick="'+CSS.escape(id)+'"]');if(!modal)b?.focus({preventScroll:true});notice(dest==='family'?'Family suggestion saved.':'Couple selection saved.')}catch(e){notice('Could not save: '+e.message)}
 }
 function pickButton(p,s=state()){const picked=s[role]?.includes(p.id);return btn(picked?(role==='family'?'Suggested ✓':'Selected ✓'):(role==='family'?'Suggest':'Select'),()=>change(p.id),picked?'pg-action is-on':'pg-action',{'aria-pressed':String(!!picked),'aria-label':(role==='family'?'Suggest ':'Select ')+p.name+' · '+short(p.id),'data-pick':p.id})}
 function openProof(ids){
   const initial=ids.map(id=>photos.find(p=>p.id===id)).filter(Boolean);if(!initial.length)return;
   const area=E('div',{class:initial.length>1?'pg-view pg-compare':'pg-view'});
   for(const p of initial){const pic=image(p);if(pic.tagName==='IMG')pic.loading='eager';const vp=E('div',{class:'pg-viewport'},[pic]);const z=btn('Zoom in',()=>{const on=vp.classList.toggle('is-zoom');z.textContent=on?'Fit photo':'Zoom in';z.setAttribute('aria-pressed',String(on))},'pg-small',{'aria-pressed':'false'});const body=E('div',{class:'pg-view-file'},[vp,E('h4',{text:p.name}),panelText((p.ceremony||'Unsorted')+' · '+p.id),z]);if(role!=='studio'){const s=state(),chosen=s[role].includes(p.id);const cb=btn(chosen?'Remove choice':role==='family'?'Suggest photo':'Select photo',async()=>{await change(p.id);cb.textContent=state()[role].includes(p.id)?'Remove choice':role==='family'?'Suggest photo':'Select photo';cb.setAttribute('aria-pressed',String(state()[role].includes(p.id)))},'pg-action',{'aria-pressed':String(chosen)});body.append(cb)}if(role==='couple')body.append(editableNote(p));else if(role==='studio'&&state().notes[p.id])body.append(panelText('Couple’s note: '+state().notes[p.id]));area.append(body)}
   const returnTo=ids.length>1?'[data-gallery-open-compare]':'[data-gallery-inspect="'+CSS.escape(ids[0])+'"]';
   dialog(initial.length>1?'Compare two proofs':'Inspect proof',area,()=>{
     if(!active||modal)return;
     // Picking inside the reader replaces the contact sheet, so the native
     // dialog's original opener may no longer exist or match the filter.
     const opener=root.querySelector(returnTo);
     (opener&&!opener.disabled?opener:root.querySelector('[aria-label="Filter by selection"]'))?.focus();
   });
 }
 function editableNote(p){
   let base=state().notes[p.id]||'',shownSaved=null,pending=false;
   const txt=E('textarea',{'aria-label':'Couple’s note for '+p.name,maxlength:'500',rows:'2',placeholder:'Optional: crop or retouching request'});txt.value=base;
   const live=E('span',{role:'status',class:'pg-note'});
   const saved=E('p',{class:'pg-note','data-note-conflict-saved':''});
   const draft=E('p',{class:'pg-note','data-note-conflict-draft':''});
   const conflict=E('div',{class:'pg-note-conflict',hidden:''},[
     E('strong',{text:'This note changed in another tab.'}),
     E('p',{text:'Current saved note'}),saved,E('p',{text:'Your unsaved note'}),draft
   ]);
   const displayConflict=current=>{
     shownSaved=current;saved.textContent=current||'No saved note.';draft.textContent=txt.value.trim()||'No note.';conflict.hidden=false;
     live.textContent='No changes saved. Review both notes before replacing.';
   };
   const resetConflict=()=>{shownSaved=null;conflict.hidden=true};
   txt.addEventListener('input',()=>{if(!conflict.hidden)draft.textContent=txt.value.trim()||'No note.'});
   const busy=(next)=>{pending=next;save.disabled=keep.disabled=replace.disabled=next};
   async function saveAgainst(expected){
     if(pending)return;const typed=txt.value,n=typed.trim();busy(true);
     try{
       const result=await localLock(lock,async()=>{
         const s=state(),current=s.notes[p.id]||'';
         if(current!==expected)return {conflict:current};
         if(n)s.notes[p.id]=n;else delete s.notes[p.id];ctx.save(key,s);return {saved:n};
       });
       if('conflict' in result){displayConflict(result.conflict);return}
       base=result.saved;resetConflict();
       // Never replace input that the couple changed during a delayed lock.
       if(txt.value===typed)txt.value=base;
       live.textContent=txt.value.trim()===base?'Note saved. Included when this proof is approved.':'Note saved. Newer text is not saved yet.';
     }catch(e){live.textContent=e.message}finally{busy(false)}
   }
   const save=btn('Save note',()=>saveAgainst(base),'pg-small');
   const keep=btn('Keep saved note',async()=>{
     if(pending)return;const typed=txt.value;busy(true);
     try{
       const current=await localLock(lock,async()=>state().notes[p.id]||'');
       base=current;resetConflict();
       if(txt.value===typed){txt.value=current;live.textContent='Current saved note kept.'}else live.textContent='Current saved note kept. Newer text is not saved yet.';
     }catch(e){live.textContent=e.message}finally{busy(false)}
   },'pg-small');
   const replace=btn('Replace saved note',()=>{if(shownSaved!==null)return saveAgainst(shownSaved)},'pg-small');
   conflict.append(keep,replace);
   return E('div',{class:'pg-proof-note'},[wrapLabel('Note for the studio',txt),save,live,conflict]);
 }
 function settings(){
   const current=state();const t=E('input',{type:'number',min:'1',max:String(LIMIT),value:current.target??'','aria-label':'Requested final photo count',placeholder:'No fixed count'});
   const status=E('span',{role:'status',class:'pg-note'});return E('details',{class:'pg-settings'},[E('summary',{text:'Set a selection target (optional)'}),panelText('Leave this blank for any number of picks, or set the exact count the couple should approve.'),wrapLabel('Requested final photo count',t),btn('Save target',async()=>{try{const n=t.value===''?null:Number(t.value);if(n!==null&&(!Number.isInteger(n)||n<1||n>LIMIT))throw Error('Enter a whole number from 1 to '+LIMIT+'.');await localLock(lock,async()=>{const s=state();s.target=n;ctx.save(key,s)});draw();notice(n===null?'Fixed count removed.':'The couple will be asked for exactly '+n+' proofs.')}catch(e){status.textContent=e.message}},'pg-small'),status]);
 }
 async function finalize(){
   if(role!=='couple'||busy)return;const s=state();if(!s.couple.length){notice('Select a photo first.');return}
   let before;try{before=makeApproval(s,photos).snapshot}catch(e){notice(e.message);return}const rows=before.rows;
   const items=rows.map(r=>E('li',{},[
     E('span',{text:(r.ceremony||'Unsorted')+' / '+r.name+' · '+short(r.id)}),
     r.note?panelText('Retouching note: '+r.note):null
   ]));
   const content=E('div',{class:'pg-confirm'},[panelText('Review the proofs and any retouching notes below. Future changes create a new revision; they do not replace this handoff.'),E('ol',{},items)]);
   const ok=btn('Approve '+count(rows.length,'proof'),async()=>{if(busy)return;busy=true;ok.disabled=true;let saved=null;
     try{
       await localLock(lock,async()=>{
         const fresh=await ctx.listPhotos(),next=makeApproval(state(),fresh);
         if(JSON.stringify(next.snapshot.rows)!==JSON.stringify(rows))throw Error('Selection changed. Review the updated list first.');
         ctx.save(key,next.state);saved=next.snapshot;
         await ctx.setApprovedIds(saved.rows.map(r=>r.id),{revision:saved.revision,approvedAt:saved.approvedAt});
       });
       close();await refresh();notice('Approved revision '+saved.revision+' · '+count(rows.length,'proof')+'.');
     }catch(e){
       close();if(saved)await refresh();
       notice(saved?'Local approval for Gallery revision '+saved.revision+' was saved, but Album handoff could not finish. Review and approve the same selection again to retry.':
        'No new approval was saved: '+e.message);
     }finally{busy=false;if(active)draw()}
   },'pg-primary');content.append(ok);dialog('Approve the final list?',content);
 }
 async function importFiles(files,ceremony,progress){
   const groupName=ceremony.trim();if(role!=='studio'||busy)return;if(!validGroup(groupName)){notice('Enter a ceremony or collection name (1–90 characters).');return}
   if(!files.length)return;const batch=Array.from(files);if(batch.length+photos.length>LIMIT){notice('This project supports up to '+LIMIT+' proofs. Choose fewer files.');return}
   busy=true;const added=[],sources={},rejected=[];let saved=0;
   try{for(const [i,f] of batch.entries()){if(!active)break;progress.textContent='Preparing '+(i+1)+' of '+batch.length+'…';try{const {src,sha256}=await shrink(f),id=crypto.randomUUID();added.push({id,name:f.name,src,ceremony:groupName});sources[id]={sha256,path:f.webkitRelativePath||''}}catch(e){rejected.push(f.name+': '+(e.message||'unreadable file'))}}
    if(added.length){await localLock(lock,async()=>{const curr=await ctx.listPhotos();if(curr.length+added.length>LIMIT)throw Error('The project proof limit has been reached.');
      // Store source fingerprints first. Unreferenced metadata after a failed media write is harmless.
      const s=state();s.sources={...s.sources,...sources};ctx.save(key,s);await ctx.setPhotos([...curr,...added]);saved=added.length})}
    group=groupName;page=1;filter='';lastStatus='Imported '+count(saved,'proof')+' into '+groupName+'.'+(rejected.length?' Skipped '+rejected.length+': '+rejected.slice(0,2).join('; '):'');
   }catch(e){lastStatus='Could not finish import: '+e.message+' Keep your original files.'}finally{busy=false;await refresh();notice(lastStatus)}
 }
 function redrawKeepingFocus(control,selector,fallback){
  const heldFocus=document.activeElement===control;
  draw();
  if(!heldFocus)return;
  const replacement=root.querySelector(selector);
  const next=replacement&&!replacement.disabled?replacement:fallback?root.querySelector(fallback):null;
  next?.focus({preventScroll:true});
 }
 function turnPage(delta,control){
  page+=delta;
  const direction=delta<0?'previous':'next',summarySelector='[data-gallery-page-summary]';
  redrawKeepingFocus(control,'[data-gallery-page="'+direction+'"]',summarySelector);
  const summary=root.querySelector(summarySelector),status=root.querySelector('[data-gallery-status]');
  if(summary&&status&&document.activeElement!==summary)status.textContent=summary.textContent;
 }
 function roleButton(r,label){return btn(label,e=>{role=r;filter='';page=1;compare=[];lastStatus='';redrawKeepingFocus(e.currentTarget,'[data-gallery-role="'+r+'"]')},r===role?'active':'',{'aria-pressed':String(r===role),'data-gallery-role':r})}
 function draw(){
  if(!active)return;
  if(group&&!photos.some(p=>p.ceremony===group)){group='';page=1;}
  const s=state(), approved=s.approvals.at(-1),filtered=filterPhotos(photos,group,filter,s);page=Math.max(1,Math.min(page,Math.ceil(filtered.length/24)));compare=clearId(compare);
  const shell=E('section',{class:'pg-shell','aria-label':'Photo gallery and proofing'});
  const status=E('p',{class:'pg-status','data-gallery-status':'',role:'status',text:lastStatus});
  const groups=[...new Set(photos.map(p=>p.ceremony).filter(Boolean))];
  shell.append(E('div',{class:'pg-lead'},[E('div',{},[E('span',{class:'pg-eyebrow',text:'Proofing room / Contact sheet'}),E('h2',{text:'The proofing desk'}),panelText('A family can suggest a frame. The couple decides which exact files go to the album.')]),E('div',{class:'pg-tally'},[E('b',{text:String(photos.length).padStart(2,'0')}),E('span',{text:'proofs'})])]));
  if(!ctx.proofRole)shell.append(E('div',{class:'pg-role'},[E('span',{text:'Preview workspace as'}),E('div',{class:'pg-roles'},[roleButton('studio','Photographer'),roleButton('family','Family'),roleButton('couple','Couple')])]),panelText('Role previews are local to this browser. Switching here does not grant anyone access.'));
  if(role==='studio'){
    const g=E('input',{placeholder:'e.g. Mehendi',maxlength:'90',value:groupDraft||group,'aria-label':'Import ceremony'});g.oninput=()=>{groupDraft=g.value};const up=E('input',{type:'file',multiple:'',accept:'image/jpeg,image/png,image/webp','aria-label':'Choose proof photos'}),upfolder=E('input',{type:'file',multiple:'',webkitdirectory:'', 'aria-label':'Choose a proof folder'});up.className=upfolder.className='pg-file-input';
    const progress=E('span',{class:'pg-note',role:'status'});for(const input of [up,upfolder])input.onchange=()=>{const f=[...input.files];input.value='';importFiles(f,g.value,progress)};
    const choose=input=>{if(busy)return;if(!validGroup(g.value)){g.setCustomValidity('Enter the ceremony or collection name.');g.reportValidity();g.setCustomValidity('');g.focus();return}input.click()};
    shell.append(E('div',{class:'pg-import'},[wrapLabel('Import into ceremony',g),btn('Add photos',()=>choose(up),'pg-primary'),btn('Add folder',()=>choose(upfolder),'pg-small'),up,upfolder,progress]),panelText('JPEG, PNG or WebP • 20 MB per file • optimized proofs stay in this browser; keep the originals. Folder import also preserves relative paths.'),settings());
  }
  const numbers=E('div',{class:'pg-numbers'},[E('strong',{text:count(s.family.length,'family suggestion')}),E('strong',{text:count(s.couple.length,'couple pick')}),E('strong',{text:approved?'Approved v'+approved.revision+' locally':'No approval yet'})]);shell.append(numbers);if(s.target)shell.append(E('div',{class:'pg-target'},[E('label',{text:'Selection target: '+s.couple.length+' / '+s.target+' proofs'}),E('progress',{max:String(s.target),value:String(s.couple.length),'aria-label':'Couple selection target'})]));
  if(role!=='family'&&approved&&albumSource){
   const selection=albumSource.selection;
   const delivered=selection?.revision===approved.revision&&selection.approvedAt===approved.approvedAt;
   // The local decision and the Album handoff are saved separately; always
   // report the source actually read from Album, not the last Gallery action.
   const message=delivered?'Album is using Gallery v'+approved.revision+'.':
    (selection?'Album is still using Gallery v'+selection.revision+'.':'Album is not using a numbered Gallery revision yet.')+
    ' Gallery v'+approved.revision+' has not reached it. In Couple, open Review and approve and confirm the same selection to retry.';
   shell.append(E('p',{class:'pg-note','data-gallery-handoff-status':'',text:message}));
  }
  if(role==='couple')shell.append(E('div',{class:'pg-decision'},[panelText('Family suggestions do not change your picks.'),btn('Review and approve',finalize,'pg-primary',s.couple.length?{}:{disabled:''})]));
  shell.append(E('div',{class:'pg-filters'},[wrapLabel('Ceremony',sel(group,[['','All ceremonies'],...groups.map(g=>[g,g])],(v,el)=>{group=v;page=1;redrawKeepingFocus(el,'[aria-label="Filter by ceremony"]')},'Filter by ceremony')),wrapLabel('Show',sel(filter,[['','Every proof'],['family','Family suggestions'],['couple','Couple picks'],['unpicked','Not picked by couple']],(v,el)=>{filter=v;page=1;redrawKeepingFocus(el,'[aria-label="Filter by selection"]')},'Filter by selection')),btn('Compare ('+compare.length+'/2)',()=>openProof(compare),'pg-small',{'data-gallery-open-compare':'',...(compare.length===2?{}:{disabled:''})}),btn('Clear comparison',e=>{if(!compare.length)return;compare=[];redrawKeepingFocus(e.currentTarget,'[data-gallery-clear-compare]','[aria-label="Filter by selection"]');notice('Comparison cleared.')},'pg-small',{'data-gallery-clear-compare':'',...(compare.length?{}:{disabled:''})})]),status);
  if(!filtered.length)shell.append(E('div',{class:'pg-empty'},[E('b',{text:photos.length?'No matching proofs':'Your contact sheet starts here.'}),panelText(photos.length?'Change a filter to see more photos.':role==='studio'?'Name a ceremony and add the first photos above.':'The photographer has not added proofs yet.')]));
  else{const grid=E('div',{class:'pg-grid'}),familySet=new Set(s.family),coupleSet=new Set(s.couple);for(const p of filtered.slice((page-1)*24,page*24)){const selected=compare.includes(p.id),inspect=btn('',()=>openProof([p.id]),'pg-image',{'aria-label':'Inspect '+p.name+' · '+short(p.id),'data-gallery-inspect':p.id});inspect.append(image(p));if(coupleSet.has(p.id))inspect.append(E('span',{class:'pg-badge',text:'Couple pick'}));const cb=btn(selected?'Compared ✓':'Compare',()=>{if(!selected&&compare.length>=2){notice('Two proofs are ready. Open Compare (2/2) or remove one.');return}compare=selected?compare.filter(id=>id!==p.id):[...compare,p.id];draw();root.querySelector('[data-compare="'+CSS.escape(p.id)+'"]')?.focus({preventScroll:true})},'pg-small',{'aria-pressed':String(selected),'data-compare':p.id,'aria-label':'Compare '+p.name+' · '+short(p.id)});grid.append(E('article',{class:'pg-card'},[inspect,E('div',{class:'pg-caption'},[E('b',{text:p.name}),E('small',{text:(p.ceremony||'Unsorted')+' · '+short(p.id)}),familySet.has(p.id)?E('span',{class:'pg-suggestion',text:'Family suggestion'}):null,E('div',{class:'pg-card-actions'},[role!=='studio'?pickButton(p,s):null,cb])])]))}shell.append(grid);if(filtered.length>24)shell.append(E('nav',{class:'pg-pages','aria-label':'Contact sheet pages'},[btn('Previous',e=>turnPage(-1,e.currentTarget),'pg-small',{'data-gallery-page':'previous',disabled:page<=1?'':null}),E('span',{text:'Page '+page+' of '+Math.ceil(filtered.length/24),tabindex:'-1','data-gallery-page-summary':''}),btn('Next',e=>turnPage(1,e.currentTarget),'pg-small',{'data-gallery-page':'next',disabled:page*24>=filtered.length?'':null})]))}
  if(role!=='family'&&s.approvals.length){
    const history=E('section',{class:'pg-history'},[
      E('h3',{text:'Approved handoffs'}),
      panelText('Each version keeps its approved picks and original filenames, file IDs and available source fingerprints. Later picks do not change earlier exports.'),
      panelText('Use CSV for spreadsheets or JSON for exact file matching in other tools. Both include approved metadata only, not photos.')
    ]);
    for(const snap of [...s.approvals].reverse()){
      const name='approved-proofs-v'+snap.revision;
      const actions=E('div',{class:'pg-history-actions'},[
        btn('Export v'+snap.revision+' CSV',()=>{saveFile(name+'.csv',exportCSV(snap));notice('Exported approved version '+snap.revision+' CSV.')},'pg-small'),
        btn('Export v'+snap.revision+' JSON',()=>{saveFile(name+'.json',exportManifest(snap),'application/json;charset=utf-8');notice('Exported approved version '+snap.revision+' JSON.')},'pg-small')
      ]);
      history.append(E('div',{class:'pg-history-row'},[
        E('span',{text:'Version '+snap.revision+' · '+count(snap.rows.length,'proof')+' · '+new Date(snap.approvedAt).toLocaleString()}),actions
      ]));
    }
    shell.append(history);
  }
  root.replaceChildren(shell)
 }
 async function refresh(){const ticket=++renderTicket;try{
  const source=await ctx.getAlbumSource?.(),next=source?source.photos:await ctx.listPhotos();
  if(active&&ticket===renderTicket){
   const previousRetry=root.querySelector('[data-gallery-load-retry]'),retryFocused=previousRetry&&document.activeElement===previousRetry;
   photos=next;albumSource=source||null;draw();
   if(retryFocused)root.querySelector('[aria-label="Filter by ceremony"]')?.focus();
  }
 }catch(e){if(active&&ticket===renderTicket){
  const previousRetry=root.querySelector('[data-gallery-load-retry]'),retryFocused=previousRetry&&document.activeElement===previousRetry;
  const retry=btn('Retry contact sheet',()=>{if(retry.getAttribute('aria-disabled')==='true')return;retry.setAttribute('aria-disabled','true');retry.textContent='Retrying contact sheet…';return refresh()},'pg-small',{'data-gallery-load-retry':''});
  root.replaceChildren(E('div',{class:'pg-empty'},[E('p',{role:'alert',text:'Could not load this project’s proofs: '+e.message}),retry]));
  if(retryFocused)retry.focus();
 }}}
 function sync(e){if(e.type==='storage' || e.type==='studio:photos')refresh()}
 window.addEventListener('storage',sync);document.addEventListener('studio:photos',sync);refresh();return ()=>{active=false;close();window.removeEventListener('storage',sync);document.removeEventListener('studio:photos',sync)};
}

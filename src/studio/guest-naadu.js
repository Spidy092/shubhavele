import {emptyInvitation,normalizeInvitation,renderInvitationHtml,getInvitationAssetIds,MAX_CEREMONIES,ORDINARY_NAADU_V1_CAPABILITY} from '../../workers/shared/invitations.mjs';
import {createLocalImageSelection, LOCAL_IMAGE_ACCEPT} from './local-guest-images.mjs';
import {GUEST_DRAFT_TEMPLATE_ID} from './guest-entry.mjs';
const $=id=>document.getElementById(id);
const key='shubhavele:guest:naadu:v1';
const temporaryDraftWarning='Refreshing or closing this tab will discard your edits.';
const params=new URLSearchParams(location.search);
const eligible=(params.get('template')||params.get('templateId'))===GUEST_DRAFT_TEMPLATE_ID&&params.get('mode')!=='reset'&&!['token','order_id','orderId','invitation','invite'].some(n=>params.has(n));
const root=$('guest-workspace');
const validId=x=>typeof x==='string'&&x.length===36&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const fail=code=>{throw new Error(code);};
const empty=()=>emptyInvitation('naadu');
const fields=['title','celebrants','eventDate','eventTime','venue','description'];
const guestTextFields=['title','celebrants','venue','description'];
const clean=x=>{
  const d=normalizeInvitation(x,{templateId:'naadu'});
  if(d.eventTime&&!d.eventDate)fail('date_required');
  if(d.address||d.mapUrl||d.coverImageAlt||getInvitationAssetIds(d).length||d.sections.some(s=>s.type!=='text'||s.imageAlt))fail('unsupported');
  return d;
};
if(root&&eligible)start();
function start(){
  const form=$('guest-form'), list=$('guest-sections'), frame=$('guest-preview'), submit=$('guest-open-preview');
  const ceremonies=$('guest-ceremonies'), addCeremony=$('guest-add-ceremony'), ceremonyStatus=$('guest-ceremony-move-status');
  const previewHeading=$('guest-preview-heading'), previewControls=$('guest-preview-controls');
  const revealFocus=element=>{element.focus({preventScroll:true});element.scrollIntoView({block:'start',inline:'nearest',behavior:'instant'});};
  $('guest-back-to-edit').addEventListener('click',()=>revealFocus($('guest-title')));
  const signIn=$('guest-sign-in'), claim=$('guest-claim'), discard=$('guest-discard'), add=$('guest-add-section'), link=$('guest-saved-link');
  const status=$('guest-save-status'), err=$('guest-error'), info=$('guest-account-note');
  const photoPanel=$('guest-local-photos'), photoInput=$('guest-local-photo-files'), photoList=$('guest-local-photo-list');
  const photoStatus=$('guest-local-photo-status'), photoDiscard=$('guest-discard-photos');
  const photos=globalThis.Blob?.prototype.arrayBuffer&&globalThis.HTMLImageElement?.prototype.decode&&
    globalThis.URL?.createObjectURL&&globalThis.URL?.revokeObjectURL&&globalThis.AbortController ?
    createLocalImageSelection() : null;
  let photoVersion=0;
  function clearLocalPhotos(){
    photoVersion++;
    photos?.discard();
    photoInput.value='';
    photoList.replaceChildren();
    photoStatus.textContent='';
    photoDiscard.disabled=true;
  }
  function mayPickPhotos(){
    return Boolean(photos&&!locked&&$('auth').hidden&&
      ['signed-out','unavailable'].includes(root.dataset.sessionState));
  }
  function updateLocalPhotos(){
    const show=mayPickPhotos();
    if(!show&&!photoPanel.hidden)clearLocalPhotos();
    photoPanel.hidden=!show;
  }
  photoInput.accept=LOCAL_IMAGE_ACCEPT;
  photoInput.addEventListener('change',async()=>{
    const files=[...photoInput.files];
    if(!files.length||!mayPickPhotos()){photoInput.value='';return;}
    const current=++photoVersion;
    photoDiscard.disabled=false;photoStatus.textContent='Checking sample photos…';
    try{
      const result=await photos.select(files);
      if(current!==photoVersion||result.status!=='selected'||!mayPickPhotos())return;
      photoList.replaceChildren(...result.previews.map((preview,i)=>{
        const item=element('li'), image=element('img');
        image.src=preview.url;image.alt='Local sample photo '+(i+1);image.decoding='async';
        item.append(image);return item;
      }));
      photoStatus.textContent=result.previews.length===1?'1 sample photo, only on this device.':
        result.previews.length+' sample photos, only on this device.';
    }catch(e){
      if(current!==photoVersion||!mayPickPhotos())return;
      photoStatus.textContent=e.code==='TOO_MANY'?'Choose up to four sample photos.':
        ['FILE_TOO_LARGE','TOTAL_BYTES_TOO_LARGE','DIMENSIONS_TOO_LARGE','TOTAL_PIXELS_TOO_LARGE'].includes(e.code)?
          'Choose smaller sample photos.':
          'Could not preview that selection. Choose still JPEG, PNG or WebP sample photos.';
    }finally{
      if(current===photoVersion){
        photoInput.value='';
        photoDiscard.disabled=!photos.snapshot().length;
      }
    }
  });
  photoDiscard.addEventListener('click',()=>{
    clearLocalPhotos();photoStatus.textContent='Sample photos discarded.';photoInput.focus();
  });
  window.addEventListener('pagehide',clearLocalPhotos);
  let storage, view=null, draft=empty(), busy=false, discarding=false, unsaved=false, conflict=false, locked=false, saved='', sequence=Promise.resolve();
  let latestLocalSave=0,latestLocalRejection=0;
  let pendingMasked=false,sessionSuspended=false,sessionProbe=0;
  try{storage=window.localStorage;storage.getItem(key);if(!navigator.locks?.request)storage=null;}catch{storage=null;}
  const panelOwner=()=>root.dataset.sessionState==='verified'&&(root.dataset.accountId||'')||'';
  const owner=()=>sessionSuspended?'':panelOwner();
  async function currentVerifiedOwner(){
    const response=await fetch('/api/auth/get-session?disableCookieCache=true',{credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json'}});
    if(!response.ok)return '';
    const session=await response.json();
    return session?.user?.emailVerified===true&&typeof session.user.id==='string'?session.user.id:'';
  }
  function maskPendingDraft(){
    if(!view?.pending||pendingMasked)return;
    pendingMasked=true;draft=empty();fill();
  }
  async function recheckPendingSession(){
    if(!view?.pending||document.hidden)return;
    const expected=view.pending.owner,probe=++sessionProbe;
    // The normal app's cached identity is not authoritative after changing
    // accounts in another tab. Hide account-bound content until verified.
    sessionSuspended=true;maskPendingDraft();controls();
    try{
      const actual=await currentVerifiedOwner();
      if(probe!==sessionProbe||!view?.pending||view.pending.owner!==expected)return;
      if(actual===expected&&panelOwner()===expected&&!document.hidden){
        sessionSuspended=false;
        if(!busy)hydrate();
      }
    }catch{}finally{if(probe===sessionProbe)controls();}
  }
  function suspendPendingSession(){
    ++sessionProbe;
    if(view?.pending){sessionSuspended=true;maskPendingDraft();controls();}
  }
  window.addEventListener('focus',recheckPendingSession);
  window.addEventListener('pagehide',suspendPendingSession);
  window.addEventListener('pageshow',event=>{if(event.persisted)recheckPendingSession();});
  document.addEventListener('visibilitychange',()=>document.hidden?suspendPendingSession():recheckPendingSession());

  const flag=(name,value)=>{$(name).disabled=value;};
  let semanticMessage='';
  function alert(text=''){semanticMessage='';err.textContent=text;err.hidden=!text;}
  function note(text){if(status.textContent!==text)status.textContent=text;}
  // Native segmented date/time values can look blank while incomplete.
  // Preserve the last complete model until the user finishes or clears it.
  function nativeTimingIssue(scope=root){
    let first=null;
    for(const input of scope.querySelectorAll('input[type="date"],input[type="time"]')){
      if(input.validity.badInput){
        input.setAttribute('aria-invalid','true');input.setAttribute('aria-describedby','guest-error');first??=input;
        const hint=$('guest-semantic-'+input.dataset.guestSemantic);
        if(hint){hint.hidden=true;hint.textContent='';}
      }else if(input.getAttribute('aria-describedby')==='guest-error'){
        input.removeAttribute('aria-invalid');input.removeAttribute('aria-describedby');
      }
    }
    return first;
  }
  function holdIncompleteTiming({focus=false,scope=root}={}){
    const input=nativeTimingIssue(scope);
    if(!input)return false;
    unsaved=true;hidePreview();note(storage?'Latest changes not saved':'Preview only · Not saved. '+temporaryDraftWarning);
    alert('Enter a complete valid date or time, or clear the field.');
    controls();if(focus)revealFocus(input);return true;
  }
  const read=()=>{
    const raw=storage.getItem(key);if(raw===null)return null;
    if(raw.length>65536)fail('bad_storage');
    const r=JSON.parse(raw);
    if(r.schema!==1||!validId(r.id)||!Number.isSafeInteger(r.version)||r.version<1||(r.pending&&(!validId(r.pending.requestId)||typeof r.pending.owner!=='string'||!r.pending.owner)))fail('bad_storage');
    return {...r,draft:clean(r.draft)};
  };
  const put=r=>{
    const raw=JSON.stringify(r);if(new TextEncoder().encode(raw).length>65536)fail('too_large');storage.setItem(key,raw);
  };
  const tx=fn=>navigator.locks.request(key,{mode:'exclusive'},fn);
  const same=(a,b)=>a?.id===b?.id&&a?.version===b?.version;
  function lastSavedDraftStillHere(){
    if(!storage||!view)return false;
    try{return JSON.stringify(read())===JSON.stringify(view);}catch{return false;}
  }
  function controls(){
    const mismatch=Boolean(view?.pending&&view.pending.owner!==owner());
    if(mismatch)maskPendingDraft();
    locked=busy||conflict||Boolean(view?.pending)||Boolean(saved);
    flag('guest-fields',locked);flag('guest-section-fields',locked);flag('guest-ceremony-fields',locked);
    submit.disabled=discarding||mismatch||Boolean(saved);
    discard.disabled=locked||!view;
    add.disabled=draft.sections.length>=32;
    signIn.hidden=root.dataset.sessionState!=='signed-out';
    signIn.disabled=busy||unsaved;
    signIn.textContent=view?.draft?.title?'Sign in to save':'Sign in';
    claim.hidden=!owner()||mismatch||Boolean(saved);
    claim.disabled=busy||unsaved||conflict||!view?.draft?.title;
    updateLocalPhotos();
    info.textContent=mismatch?'A save is pending. Use the same verified account to retry it.':
      saved?'This draft is now saved to your account.':
      view?.pending?'Retry the pending save to this account. It will not create a second copy.':
      !storage?'This browser can’t keep these edits for account saving. You can still preview them in this tab.':
      owner()?'Save to '+(root.dataset.accountEmail||'your verified account')+'. This will not publish the invitation.':
      root.dataset.sessionState==='unavailable'?'Account saving is unavailable here. You can still edit and preview on this device.':
      root.dataset.sessionState==='unverified'?'Verify your email before saving to your account.':
      'On a shared device, discard this draft when you’re done.';
  }
  const element=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;return e;};
  function registerSemantic(label,box,key,caption){
    const hint=element('span');hint.id='guest-semantic-'+key;hint.className='studio-small';hint.hidden=true;
    box.dataset.guestSemantic=key;box.setAttribute('aria-label',caption);label.append(hint);
  }
  function applySemantic(issues,focus=false){
    let first=null;
    for(const box of form.querySelectorAll('[data-guest-semantic]')){
      const hint=$('guest-semantic-'+box.dataset.guestSemantic),message=issues.get(box.dataset.guestSemantic)||'';
      if(!hint)continue;
      const description=box.getAttribute('aria-describedby');
      if(box.validity.badInput||(description&&description!==hint.id)){
        hint.hidden=true;hint.textContent='';continue;
      }
      hint.textContent=message;hint.hidden=!message;
      if(message){box.setAttribute('aria-invalid','true');box.setAttribute('aria-describedby',hint.id);first??=box;}
      else if(description===hint.id){box.removeAttribute('aria-invalid');box.removeAttribute('aria-describedby');}
    }
    if(focus&&first)revealFocus(first);
  }
  // Explain the existing canonical rejection without introducing another validation rule.
  function semanticIssues(data){
    const issues=new Map(),limits=ORDINARY_NAADU_V1_CAPABILITY;
    // Isolate just the rejected text using the same canonical normalizer.
    // Shared limits are descriptive guidance; no additional validation rule.
    const checkText=(key,value,max)=>{
      try{normalizeInvitation({templateId:'naadu',...value},{templateId:'naadu'});}
      catch{issues.set(key,'Use readable text up to '+max+' characters; remove unsupported control characters.');}
    };
    const checkDate=(key,value)=>{
      try{normalizeInvitation({templateId:'naadu',...value},{templateId:'naadu'});}
      catch{issues.set(key,'Enter a valid date with a four-digit year (0001–9999), or leave it blank.');}
    };
    for(const name of guestTextFields)checkText(name,{[name]:data[name]},limits.fieldLimits[name]);
    checkDate('eventDate',{eventDate:data.eventDate});
    if(data.eventTime&&!data.eventDate)issues.set('eventDate','Add an event date before entering a time.');
    for(const section of data.sections){
      const base={id:section.id,type:section.type,enabled:section.enabled};
      for(const name of ['title','text'])checkText('section-'+section.id+'-'+name,{sections:[{...base,[name]:section[name]}]},limits.sectionFieldLimits[name]);
    }
    for(const c of data.ceremonies){
      const prefix='ceremony-'+c.id+'-',base={id:c.id,enabled:c.enabled};
      for(const name of ['title','venue'])checkText(prefix+name,{ceremonies:[{...base,[name]:c[name]}]},limits.ceremonyFieldLimits[name]);
      checkDate(prefix+'date',{ceremonies:[{...base,date:c.date}]});
      if(c.time&&!c.date)issues.set(prefix+'date','Add a date for this ceremony time.');
      if(c.time&&!c.timeZone.trim())issues.set(prefix+'timeZone','Add a named time zone for this ceremony time.');
      else if(c.timeZone.trim()){
        try{normalizeInvitation({templateId:'naadu',ceremonies:[{id:c.id,enabled:c.enabled,timeZone:c.timeZone}]},{templateId:'naadu'});}
        catch{issues.set(prefix+'timeZone','Choose a supported named time zone, such as Asia/Kolkata or UTC.');}
      }
    }
    return issues;
  }
  function explainSemantic(issues,fallback){
    return issues.size===1?[...issues.values()][0]:issues.size?'Correct the '+issues.size+' indicated fields before saving or previewing.':fallback;
  }
  function reportSemantic(issues,fallback){
    const message=explainSemantic(issues,fallback);alert(message);
    if(issues.size)semanticMessage=message;
  }
  function clearSemanticAlert(){
    if(semanticMessage&&err.textContent===semanticMessage)alert();
  }
  function input(caption,value,limit,onChange,multi=false,type="text",semanticKey=''){
    const label=element('label',caption), box=element(multi?'textarea':'input');
    if(!multi)box.type=type;
    if(type==='text')box.maxLength=limit;box.value=value;box.autocomplete='off';if(multi)box.rows=2;
    const timing=type==='date'||type==='time';
    const changed=()=>{if(locked)return;if(timing&&box.validity.badInput){save();return;}onChange(box.value);save();};
    box.addEventListener('input',changed);
    if(timing)box.addEventListener('keyup',()=>{if(box.value===''&&(box.validity.badInput||box.getAttribute('aria-invalid')==='true'))changed();});
    label.append(box);if(semanticKey)registerSemantic(label,box,semanticKey,caption);return label;
  }
  const undoSection=$('guest-undo-section'), sectionStatus=$('guest-section-status');
  let removed=null;
  undoSection.addEventListener('click',()=>{
    if(locked||!removed||draft.sections.length>=32)return;
    const index=Math.min(removed.index,draft.sections.length);
    draft.sections.splice(index,0,removed.section);
    removed=null;
    renderSections();
    save();
    sectionStatus.textContent='Section restored at position '+(index+1)+'.';
    list.children[index].querySelector('input').focus();
  });
  function renderSections(){
    undoSection.hidden=!removed;
    undoSection.disabled=draft.sections.length>=32;
    sectionStatus.textContent='';
    list.replaceChildren();
    draft.sections.forEach((s,i)=>{
      const row=element('li'), visible=element('label','Show section '+(i+1)), box=element('input'), actions=element('div');
      visible.className='studio-check';box.type='checkbox';box.checked=s.enabled;visible.prepend(box);
      box.addEventListener('change',()=>{if(!locked){s.enabled=box.checked;save();}});
      actions.className='studio-actions';
      const addAction=(name,disabled,update)=>{
        const button=element('button',name);button.type='button';button.className='studio-button';button.disabled=disabled;
        button.setAttribute('aria-label',name+' section '+(i+1));
        button.addEventListener('click',()=>{if(locked)return;const index=update();renderSections();save();
          if(name==='Move up'||name==='Move down'){
            const moved=list.children[index];
            const primary=moved?.querySelector('button[aria-label="'+name+' section '+(index+1)+'"]');
            const other=name==='Move up'?'Move down':'Move up';
            const alternate=moved?.querySelector('button[aria-label="'+other+' section '+(index+1)+'"]');
            ([primary,alternate].find(control=>control&&!control.disabled)||moved?.querySelector('input')||add).focus();
            sectionStatus.textContent='Section moved to position '+(index+1)+' of '+draft.sections.length+'.';
            return;
          }
          if(name==='Duplicate')sectionStatus.textContent='Section '+(index+1)+' is a hidden copy.';
          if(name==='Remove')sectionStatus.textContent='Section removed. You can undo the last removal in this tab.';
          (list.children[index]?.querySelector('input')||add).focus();});
        actions.append(button);
      };
      addAction('Move up',i===0,()=>{[draft.sections[i-1],draft.sections[i]]=[draft.sections[i],draft.sections[i-1]];return i-1;});
      addAction('Move down',i===draft.sections.length-1,()=>{[draft.sections[i+1],draft.sections[i]]=[draft.sections[i],draft.sections[i+1]];return i+1;});
      addAction('Duplicate',draft.sections.length>=32,()=>{
        draft.sections.splice(i+1,0,{...s,id:crypto.randomUUID(),enabled:false});
        return i+1;
      });
      addAction('Remove',false,()=>{
        removed={section:s,index:i};
        draft.sections.splice(i,1);
        return Math.min(i,draft.sections.length-1);
      });
      row.append(input('Section '+(i+1)+' title',s.title,160,v=>s.title=v,false,'text','section-'+s.id+'-title'),
        input('Section '+(i+1)+' text',s.text,1500,v=>s.text=v,true,'text','section-'+s.id+'-text'),visible,actions);list.append(row);
    });
    add.disabled=draft.sections.length>=32;
  }
  function renderCeremonies(){
    ceremonyStatus.textContent='';
    ceremonies.replaceChildren();
    draft.ceremonies.forEach((c,i)=>{
      const n=i+1,row=element('li'),actions=element('div'),visible=element('label','Show ceremony '+n), check=element('input');
      actions.className='studio-actions';visible.className='studio-check';check.type='checkbox';check.checked=c.enabled;visible.prepend(check);
      check.addEventListener('change',()=>{if(!locked){c.enabled=check.checked;save();}});
      const field=(label,key,limit,type='text')=>{
        const caption='Ceremony '+n+' '+label,el=input(caption,c[key],limit,v=>{c[key]=v;},false,type);
        if(['date','timeZone','title','venue'].includes(key))registerSemantic(el,el.querySelector('input'),'ceremony-'+c.id+'-'+key,caption);
        return el;
      };
      const zone=field('time zone','timeZone',64);zone.querySelector('input').placeholder='e.g. Asia/Kolkata';
      const action=(label,disabled,change)=>{
        const b=element('button',label);b.type='button';b.className='studio-button';b.disabled=disabled;b.setAttribute('aria-label',label+' ceremony '+n);
        b.addEventListener('click',()=>{
          if(locked||holdIncompleteTiming({focus:true,scope:ceremonies}))return;
          const j=change();renderCeremonies();save();
          const moved=ceremonies.children[j];
          if(label==='Move up'||label==='Move down'){
            const primary=moved?.querySelector('button[aria-label="'+label+' ceremony '+(j+1)+'"]');
            const other=label==='Move up'?'Move down':'Move up';
            const alternate=moved?.querySelector('button[aria-label="'+other+' ceremony '+(j+1)+'"]');
            ([primary,alternate].find(control=>control&&!control.disabled)||moved?.querySelector('input')||addCeremony).focus();
            ceremonyStatus.textContent='Ceremony moved to position '+(j+1)+' of '+draft.ceremonies.length+'.';
            return;
          }
          (moved?.querySelector('input')||addCeremony).focus();
        });
        actions.append(b);
      };
      const move=step=>{const j=i+step;[draft.ceremonies[i],draft.ceremonies[j]]=[draft.ceremonies[j],draft.ceremonies[i]];return j;};
      action('Move up',i===0,()=>move(-1));action('Move down',i===draft.ceremonies.length-1,()=>move(1));
      action('Remove',false,()=>{draft.ceremonies.splice(i,1);return Math.min(i,draft.ceremonies.length-1);});
      row.append(field('name','title',160),field('date','date',10,'date'),zone,field('time','time',5,'time'),field('venue','venue',260),visible,actions);ceremonies.append(row);
    });
    addCeremony.disabled=draft.ceremonies.length>=MAX_CEREMONIES;
  }
  addCeremony.addEventListener('click',()=>{
    if(locked||draft.ceremonies.length>=MAX_CEREMONIES||holdIncompleteTiming({focus:true,scope:ceremonies}))return;
    draft.ceremonies.push({id:crypto.randomUUID(),enabled:true,title:'',date:'',time:'',timeZone:'',venue:''});
    renderCeremonies();save();ceremonies.lastElementChild?.querySelector('input')?.focus();
  });
  function hidePreview(){previewControls.hidden=true;frame.hidden=true;frame.removeAttribute('srcdoc');$('guest-preview-empty').hidden=false;}
  function fill(){
    removed=null;
    for(const name of fields)form.elements.namedItem(name).value=draft[name];
    renderSections();renderCeremonies();nativeTimingIssue();applySemantic(new Map());hidePreview();
  }
  function hydrate(){
    if(storage){
      try{view=read();if(!view?.pending)sessionSuspended=false;conflict=false;unsaved=false;pendingMasked=Boolean(view?.pending&&view.pending.owner!==owner());draft=pendingMasked?empty():view?.draft||empty();fill();
          note(view?.pending?'Account save pending':view?'Saved on this device':'Nothing saved yet.');}
      catch{storage=null;unsaved=true;note('Preview only · Not saved. '+temporaryDraftWarning);alert('Couldn’t read the browser draft. It has not been changed.');}
    }else if(!view)note('Preview only · Browser storage unavailable. '+temporaryDraftWarning);
    controls();
  }
  function save(){
    hidePreview();
    if(holdIncompleteTiming())return;
    if(!storage){
      unsaved=true;note('Preview only · Not saved. '+temporaryDraftWarning);
      try{clean(draft);applySemantic(new Map());clearSemanticAlert();}
      catch{const issues=semanticIssues(draft);applySemantic(issues);if(issues.size)reportSemantic(issues,'');else clearSemanticAlert();}
      controls();return;
    }
    const captured=structuredClone(draft), receipt=++latestLocalSave;
    // Known canonical field errors belong to the current form, not to an
    // earlier storage transaction. Diagnose before waiting on the Web Lock.
    // The existing queued canonical check remains authoritative for writes.
    let valid=false,issues=null;
    try{clean(captured);valid=true;}catch{try{issues=semanticIssues(captured);}catch{/* existing queued generic failure */}}
    if(issues?.size){
      latestLocalRejection=receipt;unsaved=true;
      applySemantic(issues);note('Latest changes not saved');reportSemantic(issues,'');controls();return;
    }
    latestLocalRejection=0;
    if(valid){applySemantic(new Map());clearSemanticAlert();}
    // Only the exact newest queued snapshot can acknowledge current edits.
    unsaved=true;note('Saving on this device…');controls();
    sequence=sequence.then(async()=>{
      let semantic=null;
      try{
        let data;
        try{data=clean(captured);}
        catch(e){semantic=semanticIssues(captured);throw e;}
        if(receipt===latestLocalSave&&!nativeTimingIssue())applySemantic(new Map());
        view=await tx(()=>{
          const previous=read();
          if(previous?.pending||!same(previous,view))fail('concurrent');
          const next={schema:1,id:previous?.id||crypto.randomUUID(),version:(previous?.version||0)+1,draft:data,pending:null};
          put(next);return next;
        });
        // This completed transaction is only a receipt for its captured draft.
        if(holdIncompleteTiming())return;
        if(receipt!==latestLocalSave){
          unsaved=true;
          if(!discarding&&latestLocalRejection!==latestLocalSave)note('Saving on this device…');
        }else{
          unsaved=false;
          if(!discarding)note('Saved on this device');
          alert();
        }
      }catch(e){
        // Keep a current field rejection actionable across an older local
        // non-concurrent failure. Genuine storage conflicts still lock editing.
        if(receipt!==latestLocalSave&&e.message!=='concurrent'){
          if(latestLocalRejection===latestLocalSave){controls();return;}
          // An older quota rejection did not reject the newer queued edit.
          // Keep its pending receipt truthful only when the exact previous
          // confirmed storage record is still present. Latest failures and
          // genuine conflicts keep their existing actionable warnings.
          if(e.name==='QuotaExceededError'&&lastSavedDraftStillHere()){controls();return;}
        }
        if(semantic?.size){
          if(holdIncompleteTiming())return;
          if(receipt!==latestLocalSave){controls();return;}
        }
        unsaved=true;conflict=e.message==='concurrent';note('Latest changes not saved');
        const priorStillSaved=e.name==='QuotaExceededError'&&lastSavedDraftStillHere();
        alert(conflict?'This draft changed in another tab. Reload before saving again.':
          e.message==='date_required'?'Add an event date before entering a time.':
          priorStillSaved?'Browser storage is full. The last saved version is still on this device. If you refresh now, your latest edits won’t be included.':
          'Couldn’t save these details to the browser.');
        if(semantic!==null&&receipt===latestLocalSave&&!nativeTimingIssue()){
          applySemantic(semantic);if(semantic.size)reportSemantic(semantic,'');
        }
      }
      controls();
    });
  }
  function formChange(e){
    const input=e.target,name=input.name;
    if(locked||!fields.includes(name))return;
    if((name==='eventDate'||name==='eventTime')&&input.validity.badInput){save();return;}
    draft[name]=input.value;save();
  }
  form.addEventListener('input',formChange);
  form.addEventListener('keyup',e=>{
    const input=e.target;
    if((input.name==='eventDate'||input.name==='eventTime')&&input.value===''&&(input.validity.badInput||input.getAttribute('aria-invalid')==='true'))formChange(e);
  });
  add.addEventListener('click',()=>{
    if(locked||draft.sections.length>=32)return;
    draft.sections.push({type:'text',id:crypto.randomUUID(),enabled:true,title:'',text:''});renderSections();save();list.lastChild?.querySelector('input')?.focus();
  });
  form.addEventListener('submit',e=>{
    e.preventDefault();if(submit.disabled||holdIncompleteTiming({focus:true}))return;
    try{frame.srcdoc=renderInvitationHtml(clean(draft),{preview:true,requireTitle:false});applySemantic(new Map());clearSemanticAlert();frame.hidden=false;previewControls.hidden=false;$('guest-preview-empty').hidden=true;if(!unsaved)alert();revealFocus(previewHeading);}
    catch{const issues=semanticIssues(draft);applySemantic(issues,true);reportSemantic(issues,'Check your event details before opening the preview.');}
  });
  discard.addEventListener('click',async()=>{
    if(discard.disabled||busy||!confirm('Discard this draft from this browser?'))return;
    // Keep the confirmed draft stable until its storage transaction returns.
    // A new edit queued during a held Web Lock could otherwise be saved after
    // the visible editor was cleared, resurrecting the local draft on reload.
    busy=true;discarding=true;controls();clearLocalPhotos();note('Discarding local draft…');
    try{
      await sequence;
      note('Discarding local draft…');
      await tx(()=>{const current=read();if(!same(current,view)||current?.pending)fail('concurrent');storage.removeItem(key);});
      hydrate();alert();
    }catch(e){
      if(e.message==='concurrent'){conflict=unsaved=true;note('Draft changed in another tab');}
      else note('Local draft was not discarded');
      alert('The draft changed. Reload and check it before discarding.');
    }finally{discarding=false;busy=false;controls();}
  });
  signIn.addEventListener('click',async()=>{
    await sequence;
    if(unsaved)return;
    clearLocalPhotos();
    root.dispatchEvent(new Event('guest-request-sign-in'));
    updateLocalPhotos();
  });
  claim.addEventListener('click',async()=>{
    if(busy||claim.disabled)return;
    clearLocalPhotos();
    busy=true;controls();alert();
    let receiptConfirmed=false;
    try{
      await sequence;
      const expectedOwnerId=owner();
      if(!expectedOwnerId||unsaved||conflict||!view?.draft.title)fail('not_ready');
      view=await tx(()=>{
        const r=read();
        if(!same(r,view)||(r.pending&&r.pending.owner!==expectedOwnerId))fail('account_changed');
        if(!r.pending){r.pending={owner:expectedOwnerId,requestId:crypto.randomUUID()};put(r);}
        return r;
      });
      const receiptView=view;
      if(owner()!==expectedOwnerId)fail('account_changed');
      note('Saving draft to your account…');
      const r=await fetch('/api/invitations/claim-local',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
        headers:{'Content-Type':'application/json',Accept:'application/json'},
        body:JSON.stringify({templateId:'naadu',localDraftId:receiptView.pending.requestId,expectedOwnerId,draft:receiptView.draft})});
      if(!r.ok)fail('not_confirmed');
      const dto=await r.json();
      if(!validId(dto?.id)||!Number.isSafeInteger(dto.version)||dto.version<1||(dto.templateId??dto.draft?.templateId)!=='naadu')fail('not_confirmed');
      receiptConfirmed=true;
      await tx(async()=>{
        const current=read();
        if(!same(current,receiptView)||current?.pending?.requestId!==receiptView.pending.requestId)fail('account_changed');
        // A real successful server receipt can arrive after sign-out/account
        // switch in another tab. Keep the durable pending copy until this
        // browser is confirmed as the same verified account again.
        let liveOwner='';
        try{liveOwner=await currentVerifiedOwner();}catch{}
        if(liveOwner!==expectedOwnerId||panelOwner()!==expectedOwnerId||document.hidden){
          sessionSuspended=true;maskPendingDraft();fail('account_changed');
        }
        sessionSuspended=false;
        storage.removeItem(key);
      });
      view=null;pendingMasked=false;draft=empty();fill();saved=dto.id;link.href='/app/?invitation='+encodeURIComponent(saved);link.hidden=false;
      note('Saved to your account');link.focus();
    }catch{
      note(receiptConfirmed?'Confirm the same account to finish saving':'Account save not confirmed');
      alert(receiptConfirmed?'The save returned a receipt, but this tab must verify the same account before clearing its local copy. Retry with that account.':'Your draft is still on this device. If an account save started, retry with the same verified account.');
    }finally{
      busy=false;
      if(view?.pending&&pendingMasked&&owner()===view.pending.owner&&!sessionSuspended)hydrate();else controls();
    }
  });
  let last=owner();
  root.addEventListener('guest-session',()=>{
    ++sessionProbe;
    sessionSuspended=false;
    if(view?.pending){sessionSuspended=true;maskPendingDraft();}
    updateLocalPhotos();
    if(owner()!==last){saved='';link.hidden=true;}last=owner();
    sequence.then(()=>{if(!busy){if(!unsaved||view?.pending)hydrate();else controls();}if(view?.pending)void recheckPendingSession();});
  });
  window.addEventListener('storage',e=>{
    if(e.key!==key||busy||!storage)return;
    sequence.then(()=>{
      try{const next=read();if(next?.pending){sessionSuspended=true;hydrate();void recheckPendingSession();}else{conflict=unsaved=true;note('Draft changed in another tab');alert('Reload before editing or saving this draft.');controls();}}
      catch{alert('The browser draft could not be read.');}
    });
  });
  const eventDate=form.elements.namedItem('eventDate');
  registerSemantic(eventDate.closest('label'),eventDate,'eventDate','Date');
  for(const name of guestTextFields){
    const box=form.elements.namedItem(name),label=box.closest('label');
    if(label)registerSemantic(label,box,name,label.textContent.trim());
  }
  root.hidden=false;hydrate();
}

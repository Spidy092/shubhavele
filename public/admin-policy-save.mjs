import {adminPolicyFeedbackAfterEdit} from './admin-policy-dirty-status.mjs';

// SYS calls this with a complete group and a stable operation UUID.
// On unknown outcomes reconcile the current revision before any retry.
export async function saveCustomerPolicy({group,expectedRevision,operation,value}) {
  try {
    const response=await fetch('/api/super-admin/customer-policy',{
      method:'POST',mode:'same-origin',credentials:'same-origin',redirect:'error',
      headers:{'Content-Type':'application/json','X-Policy-Action':'save'},
      body:JSON.stringify({group,expectedRevision,operation,value})
    });
    if(response.status===201){
      const result=await response.json();
      if(result.ok===true&&result.group===group&&result.revision===expectedRevision+1)
        return {ok:true,group,revision:result.revision};
    }
    return {ok:false,reason:({400:'invalid',403:'denied',409:'conflict'})[response.status]??'unavailable'};
  } catch {return {ok:false,reason:'unavailable'};}
}

if(typeof document!=='undefined'){
  // Warn only about actual unsaved form edits, without persisting the draft
  // or initiating a Save. Browser navigation remains the user's decision.
  const dirtyForms=new Set();
  const beforeLeave=event=>{event.preventDefault();event.returnValue=true;};
  function markDirty(form,dirty){
    const hadDirty=dirtyForms.size>0;
    if(dirty)dirtyForms.add(form);else dirtyForms.delete(form);
    const hasDirty=dirtyForms.size>0;
    if(hadDirty!==hasDirty){
      if(hasDirty)document.defaultView?.addEventListener('beforeunload',beforeLeave);
      else document.defaultView?.removeEventListener('beforeunload',beforeLeave);
    }
  }
  for(const form of document.querySelectorAll('form[data-policy]')){
    const button=form.querySelector('button');
    const status=form.querySelector('output');
    let busy=false;
    const currentValues=()=>JSON.stringify(Array.from(form.querySelectorAll('[name]'),field=>[field.name,field.value]));
    let confirmedValues=currentValues();
    const revisionAtLoad=Number(form.dataset.revision);
    let loadedRevision=Number.isSafeInteger(revisionAtLoad)&&revisionAtLoad>0;
    function clearCorrection(){
      const field=form.querySelector('[aria-errormessage="registration-correction"]');
      if(!field)return;
      field.removeAttribute('aria-invalid');
      field.removeAttribute('aria-errormessage');
      form.querySelector('#registration-correction')?.remove();
      status.textContent='';
    }
    form.addEventListener('input',event=>{
      if(event.target.hasAttribute('aria-errormessage')||event.target.name==='enabled')clearCorrection();
      if(event.target.matches('input[name],select[name]')){
        markDirty(form,currentValues()!==confirmedValues);
        const feedback=adminPolicyFeedbackAfterEdit(status.textContent,{
          edited:true,busy,recoveryLocked:button.disabled,loadedRevision
        });
        if(feedback!==status.textContent)status.textContent=feedback;
      }
    });
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      if(busy)return;
      // Only a previously published revision loaded into this form gets the
      // initial blank-to-unsaved cue. A later validation/recovery message
      // retains its own established behavior after a Save attempt.
      loadedRevision=false;
      clearCorrection();
      const submittedValues=currentValues();
      const value={};
      for(const field of form.querySelectorAll('[name]')){
        const raw=field.value;
        value[field.name]=field.dataset.type==='boolean'?(raw===''?null:raw==='true'):
          raw===''?null:field.type==='number'?Number(raw):raw;
      }
      if(value.enabled===false)for(const key of Object.keys(value))if(key!=='enabled')delete value[key];
      // Disabling the focused button during an asynchronous save can move
      // keyboard focus to the document. Reclaim it only if the user has not
      // moved to another control and the Save action becomes available again.
      const restoreSaveFocus=document.activeElement===button;
      busy=true;
      button.disabled=true;
      const fields=form.querySelector('fieldset');
      fields.disabled=true;
      status.textContent='Saving…';
      const result=await saveCustomerPolicy({group:form.dataset.policy,
        expectedRevision:Number(form.dataset.revision),operation:crypto.randomUUID(),value});
      fields.disabled=false;
      if(result.ok){
        confirmedValues=submittedValues;
        markDirty(form,currentValues()!==confirmedValues);
        form.dataset.revision=String(result.revision);
        const summary=fields.querySelector("p");
        if(summary)summary.textContent="Current revision "+result.revision+".";
        status.textContent='Saved revision '+result.revision+'.';
      }else{
        status.textContent=({conflict:'Settings changed. Copy your edits and reload before saving.',
          invalid:'Check the values and try again.',denied:'Save denied. Check your verification and permissions.',
          unavailable:'Save unconfirmed. Copy your edits and reload to check the current revision.'})[result.reason];
      }
      // Only name a missing field after a rejected enabled registration draft.
      // Other rejection causes keep the server-neutral fallback.
      if(result.reason==='invalid'&&form.dataset.policy==='registrationDraft'&&value.enabled===true){
        const empty=Array.from(fields.querySelectorAll('[data-empty]')).find(field=>field.value==='');
        if(empty){
          const correction=document.createElement('small');
          correction.id='registration-correction';
          correction.textContent=empty.dataset.empty;
          empty.after(correction);
          empty.setAttribute('aria-errormessage',correction.id);
          empty.setAttribute('aria-invalid','true');
          empty.focus();
        }
      }
      busy=['conflict','unavailable'].includes(result.reason);
      button.disabled=busy;
      if(restoreSaveFocus&&!busy&&document.activeElement===document.body)button.focus();
    });
    button.disabled=false;
  }
}

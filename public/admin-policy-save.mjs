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
  for(const form of document.querySelectorAll('form[data-policy]')){
    const button=form.querySelector('button');
    const status=form.querySelector('output');
    let busy=false;
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      if(busy)return;
      const value={};
      for(const field of form.querySelectorAll('[name]')){
        const raw=field.value;
        value[field.name]=field.dataset.type==='boolean'?(raw===''?null:raw==='true'):
          raw===''?null:field.type==='number'?Number(raw):raw;
      }
      if(value.enabled===false)for(const key of Object.keys(value))if(key!=='enabled')delete value[key];
      busy=true;
      button.disabled=true;
      const fields=form.querySelector('fieldset');
      fields.disabled=true;
      status.textContent='Saving…';
      const result=await saveCustomerPolicy({group:form.dataset.policy,
        expectedRevision:Number(form.dataset.revision),operation:crypto.randomUUID(),value});
      fields.disabled=false;
      if(result.ok){
        form.dataset.revision=String(result.revision);
        const summary=fields.querySelector("p");
        if(summary)summary.textContent="Current revision "+result.revision+".";
        status.textContent='Saved revision '+result.revision+'.';
      }else{
        status.textContent=({conflict:'Settings changed. Copy your edits and reload before saving.',
          invalid:'Check the values and try again.',denied:'Save denied. Check your verification and permissions.',
          unavailable:'Save unconfirmed. Copy your edits and reload to check the current revision.'})[result.reason];
      }
      busy=['conflict','unavailable'].includes(result.reason);
      button.disabled=busy;
    });
    button.disabled=false;
  }
}

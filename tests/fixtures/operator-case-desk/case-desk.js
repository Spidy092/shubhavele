// Non-shipping UI fixture. The injected function supplies an already-authorized
// synthetic DTO or null. This consumer establishes no identity, MFA or permission.
function mountOperatorCaseDesk(doc, source) {
  const categories=Object.freeze({
    order:'Order', publishing:'Publishing', access:'Access', refund:'Refund', abuse:'Abuse', dispute:'Dispute',
  });
  const statuses=Object.freeze({open:'Open', review:'Under review', closed:'Closed'});
  const refPattern=/^CASE-[A-Z0-9]{6,10}$/u;
  const datePattern=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/u;
  const fields=['reference','category','status','updatedAt'];
  const form=doc.getElementById('case-lookup'), input=doc.getElementById('case-ref');
  const button=doc.getElementById('case-submit'), result=doc.getElementById('case-result');
  const status=doc.getElementById('status');
  const cells=Object.fromEntries(fields.map(field=>[field,result.querySelector('[data-field="'+field+'"]')]));
  let read=source, generation=0, pending=null;
  function clearSummary() {
    result.hidden=true;
    for(const cell of Object.values(cells))cell.textContent='';
  }
  function reset(message) {
    const current=++generation;
    pending?.controller.abort();pending=null;
    clearSummary();
    form.removeAttribute('aria-busy');status.textContent=message;
    return current;
  }
  function display(data,ref) {
    if(!data||Object.keys(data).length!==fields.length||fields.some(k=>!Object.hasOwn(data,k))||
       data.reference!==ref||!Object.hasOwn(categories,data.category)||!Object.hasOwn(statuses,data.status)||
       typeof data.updatedAt!=='string'||!datePattern.test(data.updatedAt))return false;
    const date=new Date(data.updatedAt);
    if(!Number.isFinite(date.valueOf())||date.toISOString().replace('.000Z','Z')!==data.updatedAt)return false;
    cells.reference.textContent=data.reference;cells.category.textContent=categories[data.category];
    cells.status.textContent=statuses[data.status];
    cells.updatedAt.textContent=data.updatedAt.replace('T',' ').replace('Z',' UTC');
    result.hidden=false;return true;
  }
  async function lookup(event) {
    event.preventDefault();
    const ref=input.value.trim().toUpperCase();
    if(pending?.ref===ref)return; // Keep the in-flight read and its lifetime intact.
    const version=reset('Enter an exact case reference to begin.');
    input.removeAttribute('aria-invalid');
    if(!refPattern.test(ref)){
      input.setAttribute('aria-invalid','true');
      status.textContent='Enter a valid case reference, for example CASE-A72QL5.';return;
    }
    const controller=new AbortController();
    pending={ref,controller};
    const signal=controller.signal;
    form.setAttribute('aria-busy','true');status.textContent='Checking case access…';
    let data;
    try { data=await read(ref,{signal}); }
    catch { data=null; }
    if(version!==generation)return; // Includes switching away and back despite a late response.
    pending=null;form.removeAttribute('aria-busy');
    status.textContent=display(data,ref)?'Case summary shown.':'Case unavailable. Check the reference or request authorized access.';
  }
  const changed=()=>{
    input.removeAttribute('aria-invalid');
    reset('Enter an exact case reference to begin.');
  };
  input.disabled=false;button.disabled=false;
  input.addEventListener('input',changed);form.addEventListener('submit',lookup);
  return {
    // This is the fixture host's context-change event, not a user role selector.
    replaceSource(next) {
      reset('Enter an exact case reference to begin.');
      input.value='';input.removeAttribute('aria-invalid');read=next;
    },
    dispose() {
      reset('Enter an exact case reference to begin.');
      input.value='';input.disabled=true;button.disabled=true;
      input.removeEventListener('input',changed);form.removeEventListener('submit',lookup);
    },
  };
}

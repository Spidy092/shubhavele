// Private test browser only. The test HTTP bridge owns the real local ledger.
const $=id=>document.getElementById(id);
const product='fixture-web-invitation', reason='fixture-ui-review';
const key=kind=>'fixture-'+kind+'-'+crypto.randomUUID();
let current=null,busy=false;
const money=n=>{
 if(!Number.isSafeInteger(n)||n<0)return 'Price unavailable';
 // Keep minor units exact, including values whose division by 100 loses a paise.
 const paise=BigInt(n),whole=paise/100n,fraction=String(paise%100n).padStart(2,'0');
 return new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:2})
  .formatToParts(whole).map(part=>part.type==='fraction'?fraction:part.value).join('');
};
const parse=value=>{if(!/^\d{1,9}(?:\.\d{1,2})?$/.test(value))throw Error('Enter a positive amount with at most two decimal places.');
 const [whole,frac='']=value.split('.'),amount=Number(whole)*100+Number(frac.padEnd(2,'0'));
 if(!Number.isSafeInteger(amount)||amount<=0)throw Error('Enter a positive amount.');return amount;};
const selected=()=>current?.versions.find(v=>v.version===$('version').value);
function status(message,error=false){const e=$('status');e.setAttribute('role',error?'alert':'status');e.textContent=message;}
async function call(action,extra={}){
 const r=await fetch('./fixture-action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
 actor:$('actor').value,action,req:{product,reason,operation:key('op'),...extra}
 })});
 const result=await r.json();if(!r.ok)throw Error(({
 distinct_reviewer_required:'A different authorized reviewer is required.',
 unavailable:'This simulated identity has no current pricing permission.',
 active_price_changed:'The active price changed. Refresh and review the latest version.',
 invalid_amount:'The amount is outside the supplied fixture limits.',
 version_changed:'The price version changed. Review it again.'
 })[result.error]??'The operation was not confirmed. No new active price is assumed.');
 return result;
}
function controls(){
 const v=selected(),active=current?.versions.find(x=>x.version===current.active);
 $('active').textContent=current?(active?money(active.amountPaisa):'No active price'):'Price information unavailable';
 $('generation').textContent=current?'Publication generation: '+current.generation:'';
 const describe=v?money(v.amountPaisa)+' · '+v.state+' · revision '+v.revision:'No version selected';
 $('details').textContent=describe;
 $('diff').textContent=v?(current?(active?money(active.amountPaisa):'No active price'):'Price information unavailable')+' → '+money(v.amountPaisa)+' · '+(v.reviewDigest?'Reviewed version':'Not reviewed'):'Select a draft to see the difference.';
 $('create').disabled=busy||!current;
 $('edit').disabled=busy||!v||!['draft','reviewed'].includes(v.state);
 $('review').disabled=busy||!v||v.state!=='draft';
 $('activate').disabled=busy||!v||v.state!=='reviewed';
 $('copy').disabled=busy||!v||v.state!=='historical';
 $('retire').disabled=busy||!active;
 $('actor').disabled=busy;$('refresh').disabled=busy;$('version').disabled=busy||!current;
}
async function refresh(prefer){
 const data=await call('list');current=data;
 const prev=prefer??$('version').value; $('version').replaceChildren(...data.versions.map(v=>{
 const o=document.createElement('option');o.value=v.version;o.textContent=v.state+' · '+money(v.amountPaisa)+' · revision '+v.revision;return o;}));
 if(data.versions.some(x=>x.version===prev))$('version').value=prev;
 $('edit-amount').value=selected()?(selected().amountPaisa/100).toFixed(2):'';controls();
}
async function run(fn){
 if(busy)return;busy=true;controls();
 try{const result=await fn();await refresh(result?.draft?.version??result?.active?.version);status('Fixture operation confirmed. No real price has changed.');}
 catch(e){try{await refresh();}catch{current=null;$('version').replaceChildren();$('edit-amount').value='';}status(e.message,true);}
 finally{busy=false;controls();}
}
$('actor').addEventListener('change',async()=>{if(busy)return;busy=true;current=null;$('version').replaceChildren();$('edit-amount').value='';controls();
 try{await refresh();status('Fixture identity changed.');}catch(e){status(e.message,true);}finally{busy=false;controls();}});
$('refresh').addEventListener('click',()=>run(async()=>null));
$('version').addEventListener('change',()=>{$('edit-amount').value=selected()?(selected().amountPaisa/100).toFixed(2):'';controls();});
$('create').addEventListener('click',()=>run(()=>call('draft',{version:key('price'),amountPaisa:parse($('new-amount').value)})));
$('edit').addEventListener('click',()=>run(()=>{const v=selected();return call('edit',{version:v.version,expectedRevision:v.revision,amountPaisa:parse($('edit-amount').value)});}));
$('review').addEventListener('click',()=>run(()=>{const v=selected();return call('review',{version:v.version,expectedRevision:v.revision,expectedAmountPaisa:v.amountPaisa});}));
$('activate').addEventListener('click',()=>run(()=>{const v=selected();return call('activate',{version:v.version,expectedRevision:v.revision,reviewDigest:v.reviewDigest,expectedActive:current.active,expectedGeneration:current.generation});}));
$('copy').addEventListener('click',()=>run(()=>call('restoreDraft',{version:key('price'),sourceVersion:selected().version})));
$('retire').addEventListener('click',()=>run(()=>call('retire',{expectedActive:current.active,expectedGeneration:current.generation})));
refresh().catch(e=>status(e.message,true));

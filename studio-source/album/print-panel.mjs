import {labProfile,renderLabCandidate} from './print-export.mjs';
import {renderAlbumBook} from './index.js';

const fields=[
 ['name','Lab / product specification','text'],['width','Trimmed single-page width (mm)','number'],['height','Trimmed single-page height (mm)','number'],
 ['bleed','Outer bleed (mm)','number'],['inside','Inside bleed per page (mm; 0 for spreads)','number'],
 ['margin','Safe margin (mm)','number'],['gutter','Additional binding keep-clear (mm, per side)','number'],
 ['ppi','Required output / minimum effective PPI','number'],['colour','Required lab colour space (sRGB only supported)','text']
];
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const toObject=form=>({...Object.fromEntries(new FormData(form)),acknowledged:form.elements.acknowledged.checked});
function download(blob,name){
 const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),60000);
}
export function mountPrintPanel(parent,{getPin,originals,format,key}){
 const panel=document.createElement('details');panel.className='al-print-panel';parent.append(panel);
 function add(parent,tag,text){const e=document.createElement(tag);if(text)e.textContent=text;parent.append(e);return e}
 add(panel,'summary','Lab-size PDF candidate');
 add(panel,'p','Prepare the exact client-approved layout using matched local originals. Enter your lab’s actual trim, bleed, binding and resolution specification. This is not a certified print master, embedded ICC conversion, PDF/X, or an order to a lab.');
 const form=add(panel,'form');form.className='al-print-form';
 let old={};try{old=JSON.parse(localStorage.getItem(key+':print-profile')||'{}')||{}}catch{}
 for(const [name,title,type] of fields){
  const label=add(form,'label',title),input=add(label,'input');input.type=type;input.name=name;input.required=true;
  if(type==='number'){input.min='0';input.step='any';}else input.maxLength=100;
  input.value=old[name]??'';
 }
 const label=add(form,'label','Lab output'),select=add(label,'select');select.name='output';select.required=true;
 for(const [v,n] of [['','Choose required output'],['spreads','Two-page spreads'],['pages','Individual pages']]){const option=add(select,'option',n);option.value=v}select.value=old.output??'';
 const consent=add(form,'label'),ack=add(consent,'input');ack.type='checkbox';ack.name='acknowledged';ack.required=true;
 consent.append(' I confirm this is a lab-review candidate: untagged DeviceRGB, no embedded lab ICC or PDF/X certification.');
 const prepare=add(form,'button','Prepare and check candidate');prepare.type='submit';
 const note=add(panel,'p');note.setAttribute('role','status');note.className='al-print-status';
 const findings=add(panel,'ul');findings.className='al-print-findings';const actions=add(panel,'div');actions.className='al-print-actions';
 let generation=0;
 function reset(){generation++;note.textContent='';findings.replaceChildren();actions.replaceChildren();}
 form.addEventListener('input',reset);
 form.onsubmit=async e=>{
  e.preventDefault();reset();const mine=generation;prepare.disabled=true;
  try{
   const spec=labProfile(toObject(form),format);
   const pin=await getPin();
   if(mine!==generation||!panel.isConnected)return;
   localStorage.setItem(key+':print-profile',JSON.stringify({...spec,acknowledged:false}));
   const result=await renderLabCandidate(pin,spec,originals,renderAlbumBook,{signal:()=>mine!==generation||!panel.isConnected,progress:s=>note.textContent=s});
   if(mine!==generation||!panel.isConnected)return;
   for(const err of result.errors)add(findings,'li',err);
   for(const warning of result.warnings)add(findings,'li',warning);
   if(!result.pdf){note.textContent='Candidate not created. Correct the approved layout or lab specification and try again.';return;}
   if(!same(await getPin(),pin))throw Error('The approved layout or proof changed during export. Reopen the current approval.');
   if(mine!==generation||!panel.isConnected)return;
   note.textContent='Prepared '+result.manifest.pages.length+' pages · layout v'+pin.layoutRevision+' · proof '+pin.proofEdition+'. Inspect crop, trim and colour with your lab before printing.';
   const confirmation=add(actions,'label'),reviewed=add(confirmation,'input');reviewed.type='checkbox';confirmation.append(' I will inspect the candidate and verify the listed safe-area checks with the lab.');
   const pdf=add(actions,'button','Download lab-review PDF'),receipt=add(actions,'button','Download version & profile manifest');pdf.disabled=receipt.disabled=true;
   reviewed.onchange=()=>{pdf.disabled=receipt.disabled=!reviewed.checked;};
   const getDownload=(blob,name)=>async()=>{
    if(!reviewed.checked||mine!==generation||!panel.isConnected||!same(labProfile(toObject(form),format),spec))return;
    try{if(!same(await getPin(),pin)||mine!==generation||!panel.isConnected||!reviewed.checked)throw Error('Approval changed. Prepare the current layout again.');
     download(blob,name);
    }catch(error){reset();note.textContent=error.message;}
   };
   pdf.onclick=getDownload(result.pdf,'album-lab-candidate-v'+pin.layoutRevision+'.pdf');
   receipt.onclick=getDownload(new Blob([JSON.stringify(result.manifest,null,2)+'\n'],{type:'application/json'}),'album-lab-candidate-v'+pin.layoutRevision+'.json');
  }catch(error){if(mine===generation){findings.replaceChildren();note.textContent=error.message;}}
  finally{prepare.disabled=false;}
 };
}

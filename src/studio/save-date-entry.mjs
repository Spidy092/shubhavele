// Normal customer app entry only. Never accepts arbitrary return URLs; existing
// invitation, payment, Studio and Admin continuations retain precedence.
import {SAVE_DATE_IDS,SAVE_DATE_V1_PINS,saveDateId} from '../lib/save-date-draft-contract.mjs';
const labels={'rose-post':'Rose Post','first-flame':'First Flame','monsoon-plume':'Monsoon Plume','blossom-passage':'Blossom Passage','wingbeat':'Wingbeat','silver-tide':'Silver Tide','golden-coordinates':'Golden Coordinates'};
const key='shv:save-date-account-return:v1',maxAge=30*60*1000;
const target=id=>'/api/save-date/editor/'+id+'/';
function continuation(){
 const params=new URLSearchParams(location.search);
 const allowed=params.getAll('saveDate').length===1&&SAVE_DATE_IDS.includes(params.get('saveDate'))&&[...params.keys()].every(k=>k==='saveDate');
 if(allowed){const marker={templateId:params.get('saveDate'),createdAt:Date.now()};try{sessionStorage.setItem(key,JSON.stringify(marker))}catch{}return marker}
 if(location.search||location.hash){try{sessionStorage.removeItem(key)}catch{}return null}
 try{const marker=JSON.parse(sessionStorage.getItem(key)||'null');if(marker&&SAVE_DATE_IDS.includes(marker.templateId)&&Number.isSafeInteger(marker.createdAt)&&marker.createdAt<=Date.now()&&Date.now()-marker.createdAt<=maxAge)return marker;sessionStorage.removeItem(key)}catch{}
 return null
}
function clearContinuation(){try{sessionStorage.removeItem(key)}catch{}}
const exactPins=p=>p&&Object.keys(p).sort().join(',')===Object.keys(SAVE_DATE_V1_PINS).sort().join(',')&&Object.entries(SAVE_DATE_V1_PINS).every(([k,v])=>p[k]===v);
const acq=async(path,signal)=>{const r=await fetch('/api/save-date/'+path,{credentials:'same-origin',cache:'no-store',redirect:'error',signal,headers:{Accept:'application/json'}});if(!r.ok)throw Error('unavailable');return r.json()};
function install(){
 const root=document.getElementById('save-date-account'),panel=document.getElementById('guest-workspace');if(!root||!panel)return;
 const choices=root.querySelector('[data-save-date-templates]'),list=root.querySelector('[data-save-date-drafts]'),status=root.querySelector('[data-save-date-status]'),retry=root.querySelector('[data-save-date-retry]');
 let marker=continuation(),run=0,abort;
 const verified=()=>panel.dataset.sessionState==='verified'&&typeof panel.dataset.accountId==='string'&&panel.dataset.accountId?panel.dataset.accountId:null;
 function conceal(){run++;abort?.abort();root.hidden=true;choices.replaceChildren();list.replaceChildren();status.textContent='';retry.hidden=true}
 const link=(text,url,description)=>{const li=document.createElement('li'),a=document.createElement('a');a.className='studio-button';a.href=url;a.textContent=text;li.append(a);if(description){const p=document.createElement('p');p.className='studio-small';p.textContent=description;li.append(p)}return li};
 async function refresh(){
  conceal();const owner=verified();if(!owner||document.hidden)return;
  const n=run;abort=new AbortController();const signal=abort.signal,still=()=>n===run&&verified()===owner&&!document.hidden;
  try{
   const cap=await acq('capabilities',signal);
   if(!still()||cap.privateDrafts!==true||cap.ownerId!==owner||!exactPins(cap.pins)||cap.sharedPreviewAvailable!==false||cap.checkoutAvailable!==false||!Array.isArray(cap.templates)||!cap.templates.length||new Set(cap.templates).size!==cap.templates.length||!cap.templates.every(id=>SAVE_DATE_IDS.includes(id)))return;
   if(marker&&cap.templates.includes(marker.templateId)){const path=target(marker.templateId);marker=null;clearContinuation();location.replace(path);return}
   if(marker){marker=null;clearContinuation()}
   for(const id of cap.templates){const li=document.createElement('li'),a=document.createElement('a'),label=document.createElement('span'),sha=cap.artwork?.[id];a.className='save-date-design';a.href=target(id);label.textContent=labels[id];if(typeof sha==='string'&&/^[a-f0-9]{64}$/.test(sha)){const img=document.createElement('img');img.src='/api/save-date/scene-assets/'+sha;img.alt='';img.loading='lazy';img.decoding='async';img.width=96;img.height=124;img.addEventListener('error',()=>img.remove(),{once:true});a.append(img)}a.append(label);li.append(a);choices.append(li)}
   root.hidden=false;status.textContent='Loading your private cards…';
   try{
    const data=await acq('drafts',signal);if(!still()||data.ownerId!==owner||!Array.isArray(data.drafts))return;
    // Verify a fresh capability before inserting private names after an awaited read.
    const fresh=await acq('capabilities',signal);if(!still()||fresh.ownerId!==owner||!exactPins(fresh.pins)||!Array.isArray(fresh.templates)){conceal();return}
    for(const row of data.drafts){if(!saveDateId(row?.id)||!cap.templates.includes(row.templateId)||!fresh.templates.includes(row.templateId)||!exactPins(row.pins)||!Number.isSafeInteger(row.version)||row.version<1||typeof row.draft?.first!=='string'||typeof row.draft.second!=='string')continue;const a=link(row.draft.first+' & '+row.draft.second,target(row.templateId)+'?draft='+row.id,labels[row.templateId]+' · version '+row.version);list.append(a)}
    status.textContent=list.children.length?'Choose a saved card to reopen it.':'No Save-the-Date drafts yet. Choose a design to start.';
   }catch{if(still()){status.textContent='Saved cards could not be loaded. Your existing drafts are unchanged.';retry.hidden=false}}
  }catch{if(still())conceal()}
 }
 panel.addEventListener('guest-session',refresh);retry.addEventListener('click',refresh);addEventListener('focus',refresh);addEventListener('pagehide',conceal);addEventListener('pageshow',refresh);document.addEventListener('visibilitychange',()=>document.hidden?conceal():refresh());void refresh()
}
if(typeof document!=='undefined')install();


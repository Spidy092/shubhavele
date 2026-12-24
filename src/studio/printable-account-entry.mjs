// Injected ONLY by the explicit local review build. No public Pages artwork or
// private candidate registry is imported by the ordinary customer app.
import {checkedPrintableCapability,localPrintableOrigin,PRINTABLE_ACCOUNT_PATH} from '../printable/normal-entry-contract.mjs';
function install(){
 const root=document.getElementById('printable-account-entry'),session=document.getElementById('guest-workspace'),link=root?.querySelector('[data-printable-link]');
 if(!root||!session||!link||location.pathname!=='/app/'||!localPrintableOrigin(location.origin)||location.search||location.hash)return;
 let generation=0,abort=null,active=null,timer=0;
 const context=()=>session.dataset.sessionState==='signed-out'?{owner:null}:session.dataset.sessionState==='verified'&&session.dataset.accountId?{owner:session.dataset.accountId}:null;
 function conceal(){generation++;abort?.abort();active=null;clearTimeout(timer);root.hidden=true;link.removeAttribute('href');}
 const fetchCap=async(signal)=>{
  const r=await fetch('/api/printable/capabilities',{credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json'},signal});
  if(!r.ok)return null;return checkedPrintableCapability(await r.json());
 };
 async function refresh(){
  conceal();const current=context();if(!current||document.hidden)return;
  const v=generation;abort=new AbortController();const cap=await fetchCap(abort.signal).catch(()=>null);
  if(v!==generation||document.hidden||context()?.owner!==current.owner||!cap||cap.ownerId!==current.owner)return;
  active=cap;link.href=PRINTABLE_ACCOUNT_PATH;root.hidden=false;
  timer=setTimeout(conceal,Math.max(0,Math.min(cap.evaluationExpiresMs-Date.now(),2147483647)));
 }
 link.addEventListener('click',async e=>{
  e.preventDefault();const old=active,current=context();if(!old||!current)return conceal();
  const v=generation,fresh=await fetchCap(undefined).catch(()=>null);
  if(v!==generation||document.hidden||context()?.owner!==current.owner||!fresh||fresh.ownerId!==current.owner||fresh.evaluationExpiresMs!==old.evaluationExpiresMs)return conceal();
  location.assign(PRINTABLE_ACCOUNT_PATH);
 });
 session.addEventListener('guest-session',refresh);window.addEventListener('focus',refresh);window.addEventListener('pagehide',conceal);window.addEventListener('pageshow',refresh);
 document.addEventListener('visibilitychange',()=>document.hidden?conceal():refresh());void refresh();
}
if(typeof document!=='undefined')install();

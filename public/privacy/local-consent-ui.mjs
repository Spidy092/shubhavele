import {activeSurface,CHOICE_KEY,createLocalConsent} from './local-consent.mjs';
const area=document.querySelector('[data-private-cookie-choices]');
if(area)mount(area);
function mount(area){
 const declared=area.dataset.privateCookieChoices,valid=()=>activeSurface(location,declared)===declared;
 if(!valid())return;
 const storage={getItem:key=>localStorage.getItem(key),setItem:(key,val)=>localStorage.setItem(key,val)};
 const ctrl=createLocalConsent({surface:declared,storage,arrival:()=>({search:location.search,referrer:document.referrer})});
 const el=sel=>area.querySelector(sel),intro=el('[data-intro]'),settings=el('[data-settings]'),reopen=el('[data-do="reopen"]');
 const analytics=el('[data-purpose="analytics"]'),marketing=el('[data-purpose="marketing"]'),message=el('[data-message]');
 const labels={catalogue_view:'Catalogue viewed after opt-in',catalogue_browse:'Collection browsed',catalogue_filter:'Filter used',template_preview_click:'Template preview requested',customize_click:'Customization requested',customer_editor_save_click:'Save requested',customer_editor_section_add:'Section addition requested',customer_editor_section_move:'Section move requested',customer_editor_preview_click:'Preview requested',customer_editor_checkout_click:'Checkout requested'};
 let editing=false,lastChoice='';
 const choiceKey=s=>String(s.chosen)+Number(s.preferences.analytics)+Number(s.preferences.marketing)+String(s.available);
 function describe(s){const parts=Object.entries(s.counts).map(([k,v])=>labels[k]+': '+v);
  if(s.attribution){const {channel,medium,campaign}=s.attribution;parts.push('Arrival: '+channel+' · '+medium+' · '+campaign);}
  return parts.length?parts.join('; '):'No optional measurement in this tab.';
 }
 function paint({syncInputs=false}={}){
  if(!valid()){area.hidden=true;return;}
  const s=ctrl.snapshot();lastChoice=choiceKey(s);area.hidden=false;intro.hidden=s.chosen||editing;settings.hidden=!editing;reopen.hidden=!s.chosen||editing;
  if(syncInputs){analytics.checked=s.preferences.analytics;marketing.checked=s.preferences.marketing;}
  el('[data-summary]').textContent=describe(s);
  if(!s.available)message.textContent='Your browser could not save these choices. Optional measurement is off in this tab. Retry or clear this site’s data to change saved choices elsewhere.';
 }
 if(!ctrl.snapshot().chosen)document.body.prepend(area); // show the first-visit notice without covering the invitation or blocking use.
 paint({syncInputs:true});
 area.addEventListener('click',ev=>{
  if(!ev.isTrusted||!valid()||!(ev.target instanceof Element))return;
  const btn=ev.target.closest('button[data-do]');if(!btn||!area.contains(btn))return;
  const a=btn.dataset.do;
  if(a==='manage'||a==='reopen'){editing=true;message.textContent='';paint({syncInputs:true});el('[data-heading]').focus();return;}
  if(a==='cancel'){editing=false;message.textContent='No changes saved.';paint({syncInputs:true});(reopen.hidden?intro.querySelector('[data-do="manage"]'):reopen).focus();return;}
  if(!['reject','accept','save'].includes(a))return;
  const prefs=a==='save'?{analytics:analytics.checked,marketing:marketing.checked}:{analytics:a==='accept',marketing:a==='accept'};
  const ok=ctrl.choose(prefs);editing=!ok;message.textContent=ok?'Cookie choices saved.':'';
  paint({syncInputs:true});(ok?reopen:el('[data-heading]')).focus();
 });
 area.addEventListener('keydown',ev=>{
  if(ev.key==='Escape' && editing){editing=false;message.textContent='No changes saved.';paint({syncInputs:true});
   (reopen.hidden?intro.querySelector('[data-do="manage"]'):reopen).focus();}
 });
 function syncChoice(){if(!valid()){area.hidden=true;return;}const changed=choiceKey(ctrl.snapshot())!==lastChoice;
  if(changed){editing=false;message.textContent='Cookie choices updated.';}paint({syncInputs:changed});}
 addEventListener('storage',ev=>{if(ev.key===CHOICE_KEY||ev.key===null)syncChoice();});addEventListener('pageshow',syncChoice);addEventListener('popstate',syncChoice);addEventListener('hashchange',syncChoice);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncChoice();});
 // Explicit trusted activations of known controls only. No text, href, form
 // values, pointer coordinates, selectors, input/change/typing stream, or DOM replay is recorded.
 const clicks=declared==='catalogue'?[
  ['.hero-action,.showcase-browse','catalogue_browse'],['.filters button[data-filter]','catalogue_filter'],
  ['a.showcase-card,a.invite-link,a[data-mood-preview]','template_preview_click'],['a.invite-edit','customize_click']
 ]:[
  ['#editor:not([hidden]) [data-action="section-up"],#editor:not([hidden]) [data-action="section-down"]','customer_editor_section_move'],
  ['#editor:not([hidden]) #private-preview,#guest-workspace:not([hidden]) #guest-open-preview','customer_editor_preview_click'],
  ['#guest-workspace:not([hidden]) #guest-add-section','customer_editor_section_add'],
 ];
 function note(step){if(ctrl.record(step))el('[data-summary]').textContent=describe(ctrl.snapshot());}
 document.addEventListener('click',ev=>{
  if(!ev.isTrusted||!valid()||!(ev.target instanceof Element)||area.contains(ev.target))return;
  for(const [selector,step] of clicks){if(ev.target.closest(selector)){note(step);break;}}
 });
 if(declared==='customer-editor')document.addEventListener('submit',ev=>{
  if(!ev.isTrusted||!valid()||!(ev.target instanceof HTMLFormElement)||!ev.target.closest('#editor:not([hidden])'))return;
  const steps=new Map([['draft-form','customer_editor_save_click'],['add-section','customer_editor_section_add'],['checkout','customer_editor_checkout_click']]);
  const step=steps.get(ev.target.id);if(step)note(step);
 });
}

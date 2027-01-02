const fields=[['submittedHouseholds','Responded households'],['attendingHouseholds','Attending households'],['declinedHouseholds','Declined households'],['cancelledHouseholds','Cancelled households'],['attendingHeadcount','Attending people'],['reservedHeadcount','Reserved places']];
const keys=fields.map(([k])=>k);
const exact=(v,w)=>Boolean(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===w.slice().sort().join(','));
const integer=v=>Number.isSafeInteger(v)&&v>=0;
const idPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const eventPattern=/^[A-Za-z0-9_-]{1,100}$/;
const unavailable=()=>Object.freeze({state:'unavailable'});
export function projectCustomerRsvpAggregate(v,expectedEvent){
 if(typeof expectedEvent!=='string'||!eventPattern.test(expectedEvent))return unavailable();
 if(!exact(v,['state','eventId','eventVersion','counts','visits'])||v.state!=='available'||v.eventId!==expectedEvent||!Number.isSafeInteger(v.eventVersion)||v.eventVersion<=0||v.visits!=='off'||!exact(v.counts,keys)||!keys.every(k=>integer(v.counts[k])))return unavailable();
 const c=v.counts;
 if(c.submittedHouseholds!==c.attendingHouseholds+c.declinedHouseholds+c.cancelledHouseholds||c.attendingHeadcount<c.attendingHouseholds||c.reservedHeadcount<c.attendingHeadcount)return unavailable();
 return Object.freeze({state:'available',eventVersion:v.eventVersion,rows:Object.freeze(fields.map(([key,label])=>Object.freeze({key,label,value:c[key]})))});
}
const same=(a,b)=>Boolean(a&&b&&a.inv===b.inv&&a.ownerId===b.ownerId&&a.invitationId===b.invitationId&&a.selection===b.selection&&a.epoch===b.epoch&&a.eventId===b.eventId);
export function createCustomerRsvpAggregateController({root,readContext}){
 if(!root)return {clear(){},render(){}};
 const button=root.querySelector('#customer-rsvp-aggregate-check'),status=root.querySelector('#customer-rsvp-aggregate-status'),counts=root.querySelector('#customer-rsvp-aggregate-counts');
 if(!button||!status||!counts)return {clear(){},render(){root.hidden=true;}};
 let bound=null,sequence=0,flight=null;
 const context=()=>{const c=readContext();return c&&typeof c.ownerId==='string'&&c.ownerId&&typeof c.invitationId==='string'&&idPattern.test(c.invitationId)&&typeof c.eventId==='string'&&eventPattern.test(c.eventId)&&c.eventId===root.dataset.localEventId?c:null;};
 function clear(){sequence++;flight?.abort();flight=null;bound=null;counts.replaceChildren();counts.hidden=true;status.textContent='';button.disabled=false;button.textContent='Check RSVP totals';root.hidden=true;}
 function render(){const current=context();if(!same(current,bound)){clear();if(current){bound=current;root.hidden=false;status.textContent='Check the latest available response totals.';}}}
 async function check(){
  const c=context();if(!c||!same(c,bound)||flight)return;
  const request=++sequence,controller=new AbortController();flight=controller;
  const current=()=>request===sequence&&flight===controller&&same(context(),c);
  counts.replaceChildren();counts.hidden=true;status.textContent='Checking RSVP totals…';button.disabled=true;
  const deadline=setTimeout(()=>controller.abort(),10000);
  try{
   // Fixture-only endpoint; never add to ordinary product Worker.
   const response=await fetch('/api/invitations/'+encodeURIComponent(c.invitationId)+'/rsvp-aggregate/'+encodeURIComponent(c.eventId),{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json','x-invitation-context':encodeURIComponent(c.ownerId)},signal:controller.signal});
   if(!current())return;
   const data=response.ok&&(response.headers.get('content-type')||'').includes('application/json')?await response.json():null;
   if(!current())return;
   const view=projectCustomerRsvpAggregate(data,c.eventId);
   if(view.state!=='available'){status.textContent='RSVP totals are unavailable. Check again.';return;}
   for(const row of view.rows){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=row.label;dd.textContent=String(row.value);counts.append(dt,dd);}
   counts.hidden=false;status.textContent='Latest checked RSVP totals for this event. Reserved places and attending people are different.';
  }catch{if(current())status.textContent='RSVP totals are unavailable. Check again.';}
  finally{clearTimeout(deadline);if(current()){flight=null;button.disabled=false;button.textContent='Check again';}}
 }
 button.addEventListener('click',()=>void check());
 return {clear,render};
}

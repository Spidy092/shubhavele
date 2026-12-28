import test from 'node:test';
import assert from 'node:assert/strict';
import {createCustomerRegistrationDraftController} from '../public/app/customer-registration-drafts.js';

// Actual mounted controller with fictional DOM/API boundaries only. No browser,
// provider, server or real account data. The existing native runner is separate.
function el(tag='div'){
 const attributes=new Map(),listeners=new Map();
 return {tag,children:[],value:'',textContent:'',hidden:false,disabled:false,dataset:{},
  getAttribute:k=>attributes.get(k)??null,setAttribute:(k,v)=>attributes.set(k,String(v)),
  removeAttribute:k=>attributes.delete(k),addEventListener:(k,f)=>listeners.set(k,f),
  replaceChildren(...v){this.children=v;},append(...v){this.children.push(...v);},focus(){globalThis.document.activeElement=this;},
  click(){if(!this.disabled)listeners.get('click')?.({target:this});},
  input(v){this.value=v;listeners.get('input')?.({target:this});}
 };
}
const required=['customer-registration-panel','registration-drafts-open','registration-drafts-content','registration-drafts-status',
 'registration-drafts-list','registration-name-create','registration-create','registration-retry-create','registration-check-create',
 'registration-open-confirmed','registration-list-limits','registration-detail','registration-detail-heading','registration-name-edit',
 'registration-name-save','registration-price','registration-price-label','registration-capacity','registration-deadline',
 'registration-terms-save','registration-fees','registration-terms-limits','registration-saved-terms','registration-check','registration-discard'];
const configRef='a'.repeat(64),id='00000000-0000-4000-8000-000000000011';
const limits={currency:'INR',precision:2,minTicketMinor:100,maxTicketMinor:100000,maxCapacity:10,quantityLimit:2,
 feeMinor:50,feePayer:'organizer',feeBasis:'per_registration',reservationTtlMs:60000,maxDeadlineHorizonMs:604800000,
 nameLimit:40,maxEvents:3,allowDuplicateNames:false};
const cap={available:true,state:'draft-disabled',registrationEnabled:false,configRef,limits};
async function fixture(run){
 const savedGlobals=new Map(['document','window','sessionStorage'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 const elements=new Map(required.map(k=>[k,el()])),body=el(),storage=new Map(),posts=[];
 const deadline=new Date(Date.now()+86400000);deadline.setUTCSeconds(0,0);
 let row={registrationId:id,name:'Fictional original',nameVersion:1,draftVersion:1};
 let draft={version:1,state:'draft-disabled',configRef,currency:'INR',precision:2,ticketMinor:1234,feeMinor:50,
  feePayer:'organizer',feeBasis:'per_registration',capacity:3,quantityLimit:2,reservationTtlMs:60000,
  registrationDeadlineMs:deadline.getTime(),createdAt:Date.now()};
 const details=()=>({...cap,eventKey:id,version:draft.version,draft:{...draft}});
 const context={inv:'fictional',ownerId:'fictional',invitationId:'fictional-invitation',selection:1,epoch:1,ready:true,marker:cap};
 const document={activeElement:body,body,getElementById:k=>elements.get(k)??null,createElement:el,addEventListener(){},removeEventListener(){}};
 const globals={document,window:{addEventListener(){},confirm:()=>true},sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}};
 for(const [k,v] of Object.entries(globals))Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:v});
 let rejected=false;
 const api=async(path,options={})=>{
  if(!options.method){if(path.endsWith('/registration-drafts'))return {...cap,registrations:[{...row}]};if(path.endsWith('/'+id))return details();}
  if(options.method==='POST'){
   posts.push({path,body:structuredClone(options.json)});
   if(rejected)throw Object.assign(new Error('Fictional stale result'),{status:409});
   if(path.endsWith('/name')){row={...row,name:options.json.name,nameVersion:row.nameVersion+1};return {...row};}
   if(path.endsWith('/'+id)){draft={...draft,...options.json,version:draft.version+1};delete draft.expectedVersion;delete draft.expectedOwnerId;row.draftVersion=draft.version;return details();}
  }
  throw Error('Unexpected fictional request: '+path);
 };
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 const get=k=>elements.get(k);
 try{
  const controller=createCustomerRegistrationDraftController({readContext:()=>context,api});
  assert.ok(controller);controller.render();get('registration-drafts-open').click();await tick();
  get('registration-drafts-list').children[0].children[0].click();await tick();
  assert.equal(get('registration-detail').hidden,false);
  await run({get,posts,tick,reject:()=>{rejected=true},row:()=>({...row}),draft:()=>({...draft}),
   concurrentRename:()=>{row={...row,name:'Fictional newer name',nameVersion:row.nameVersion+1};}});
 }finally{
  for(const [k,descriptor] of savedGlobals){if(descriptor)Object.defineProperty(globalThis,k,descriptor);else delete globalThis[k];}
 }
}
const unsaved='Unsaved changes in this tab. Registration remains disabled.';
test('ordinary name edit never keeps a stale name-saved status; restoring value is still read-only',async()=>{
 await fixture(async({get,posts,tick,row})=>{
  const name=get('registration-name-edit'),save=get('registration-name-save'),status=get('registration-drafts-status');
  name.input('Fictional saved name');save.click();await tick();
  assert.equal(status.textContent,'Name saved. Registration remains disabled.');assert.equal(posts.length,1);
  name.input('Fictional staged name');
  assert.equal(status.textContent,unsaved);assert.equal(row().name,'Fictional saved name');assert.equal(posts.length,1);
  name.input('Fictional saved name');assert.equal(status.textContent,'Name saved. Registration remains disabled.');
  assert.equal(save.disabled,true);assert.equal(posts.length,1);
 });
});
test('ordinary terms edit after save is unsaved and a genuine return to saved terms restores acknowledgement',async()=>{
 await fixture(async({get,posts,tick,draft})=>{
  const price=get('registration-price'),save=get('registration-terms-save'),status=get('registration-drafts-status');
  price.input('15.00');save.click();await tick();
  assert.equal(status.textContent,'Terms saved. Registration remains disabled.');assert.equal(posts.length,1);
  price.input('16.00');assert.equal(status.textContent,unsaved);assert.equal(draft().ticketMinor,1500);assert.equal(posts.length,1);
  price.input('15.00');assert.equal(status.textContent,'Terms saved. Registration remains disabled.');
  assert.equal(save.disabled,true);assert.equal(posts.length,1);
 });
});
test('failed rename and explicit stale conflict retain exact guidance, staged name and locked writes',async()=>{
 await fixture(async({get,posts,tick,reject,concurrentRename,row})=>{
  const name=get('registration-name-edit'),save=get('registration-name-save'),status=get('registration-drafts-status');
  name.input('Fictional staged name');concurrentRename();reject();save.click();await tick();
  assert.equal(status.textContent,'Could not confirm the name change. Check current saved data before retrying.');
  assert.equal(save.disabled,true);
  get('registration-check').click();await tick();
  assert.match(status.textContent,/Saved registration changed/);assert.equal(name.value,'Fictional staged name');
  assert.equal(row().name,'Fictional newer name');assert.equal(save.disabled,true);assert.equal(posts.length,1);
 });
});

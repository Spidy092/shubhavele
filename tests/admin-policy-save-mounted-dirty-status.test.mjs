import test from 'node:test';
import assert from 'node:assert/strict';

let instance=0;
function mockForm(group='planning',revision=1){
 const status={textContent:''},button={disabled:true},summary={textContent:'Loaded revision '+revision};
 const input=(name,value,type='number')=>{
  const attrs=new Map();
  return {name,value,type,dataset:{},focused:false,correction:null,
   matches:selector=>selector==='input[name],select[name]',
   hasAttribute:key=>attrs.has(key),setAttribute:(key,val)=>attrs.set(key,val),
   removeAttribute:key=>attrs.delete(key),getAttribute:key=>attrs.get(key)??null,
   after(node){this.correction=node;node.remove=()=>{this.correction=null;};},focus(){this.focused=true;}};
 };
 const fields=group==='registrationDraft'
  ?[input('enabled','true','select-one'),input('currency','','select-one')]
  :[input('planning.tasks_enabled','true','select-one'),input('planning.tasks_limit','2')];
 fields[0].dataset.type='boolean';
 if(group==='registrationDraft')fields[1].dataset.empty='Currency: Choose an option.';
 const fieldset={disabled:false,querySelector:selector=>selector==='p'?summary:null,
  querySelectorAll:selector=>selector==='[data-empty]'?fields.filter(f=>f.dataset.empty):[]};
 const listeners={};
 const form={dataset:{policy:group,revision:String(revision)},addEventListener(type,handler){listeners[type]=handler;},
  querySelector(selector){
   if(selector==='button')return button;
   if(selector==='output')return status;
   if(selector==='fieldset')return fieldset;
   if(selector==='[aria-errormessage="registration-correction"]')return fields.find(f=>f.getAttribute('aria-errormessage')==='registration-correction')??null;
   if(selector==='#registration-correction')return fields.find(f=>f.correction)?.correction??null;
   return null;
  },querySelectorAll:selector=>selector==='[name]'?fields:[]};
 return {form,fields,button,status,summary,fieldset,
  edit:(field,value)=>{field.value=value;return listeners.input({target:field});},
  emit:target=>listeners.input({target}),
  submit:()=>listeners.submit({preventDefault(){}})};
}
async function mount(t,forms,respond){
 const documentBefore=Object.getOwnPropertyDescriptor(globalThis,'document');
 Object.defineProperty(globalThis,'document',{configurable:true,value:{
  querySelectorAll:selector=>selector==='form[data-policy]'?forms.map(f=>f.form):[],
  createElement:()=>({id:'',textContent:'',remove(){}})
 }});
 t.after(()=>{if(documentBefore)Object.defineProperty(globalThis,'document',documentBefore);else delete globalThis.document;});
 const requests=[];
 t.mock.method(globalThis,'fetch',async(path,init)=>{
  assert.equal(path,'/api/super-admin/customer-policy');
  assert.equal(init.method,'POST');
  const body=JSON.parse(init.body);
  requests.push(body);
  return respond(body,requests.length);
 });
 // Query only forces a new mount of the exact production client; helper is its normal relative import.
 await import('../public/admin-policy-save.mjs?fictional-mount='+(++instance));
 return requests;
}
const ok=body=>Response.json({ok:true,group:body.group,revision:body.expectedRevision+1},{status:201});
const savedRevision=f=>f.form.dataset.revision;

test('actual Save handler changes confirmed feedback on an ordinary input without a POST or revision change',async t=>{
 const planning=mockForm(),other=mockForm('suggestions',4);
 const requests=await mount(t,[planning,other],ok);
 await planning.submit();
 assert.equal(planning.status.textContent,'Saved revision 2.');
 assert.equal(planning.summary.textContent,'Current revision 2.');
 assert.equal(savedRevision(planning),'2');
 // An event from outside the actual named form controls must not mark it dirty.
 planning.emit({name:'',hasAttribute:()=>false,matches:()=>false});
 assert.equal(planning.status.textContent,'Saved revision 2.');
 planning.edit(planning.fields[0],'false');
 assert.equal(planning.status.textContent,'Unsaved changes.');
 assert.equal(planning.summary.textContent,'Current revision 2.');
 assert.equal(savedRevision(planning),'2');
 assert.equal(planning.fields[0].value,'false');
 assert.equal(planning.button.disabled,false);
 assert.equal(other.status.textContent,'');
 planning.edit(planning.fields[1],'3');
 assert.equal(planning.status.textContent,'Unsaved changes.');
 assert.equal(requests.length,1);
 await planning.submit();
 assert.equal(planning.status.textContent,'Saved revision 3.');
 assert.equal(savedRevision(planning),'3');
 assert.equal(requests.length,2);
 assert.equal(requests[1].expectedRevision,2);
 assert.deepEqual(requests[1].value,{'planning.tasks_enabled':false,'planning.tasks_limit':3});
 assert.notEqual(requests[0].operation,requests[1].operation);
});

test('loaded positive revision initial input marks unsaved; input while a Save is pending does not replace status or retry',async t=>{
 const f=mockForm();
 let release;
 const pending=new Promise(resolve=>{release=resolve;});
 const requests=await mount(t,[f],async body=>{await pending;return ok(body);});
 f.edit(f.fields[1],'4');
 assert.equal(f.status.textContent,'Unsaved changes.');
 assert.equal(f.summary.textContent,'Loaded revision 1');
 assert.equal(savedRevision(f),'1');
 assert.equal(requests.length,0);
 const saving=f.submit();
 assert.equal(f.status.textContent,'Saving…');
 assert.equal(f.button.disabled,true);
 assert.equal(f.fieldset.disabled,true);
 f.edit(f.fields[1],'5'); // Simulated input dispatch even though fieldset is disabled.
 await f.submit();
 assert.equal(f.status.textContent,'Saving…');
 assert.equal(requests.length,1);
 release();
 await saving;
 assert.equal(f.status.textContent,'Saved revision 2.');
 assert.equal(f.button.disabled,false);
 assert.equal(f.fieldset.disabled,false);
 assert.equal(requests[0].value['planning.tasks_limit'],4);
});

test('unpublished revision zero keeps its initial blank status and never sends a POST on input',async t=>{
 const f=mockForm('suggestions',0);
 const requests=await mount(t,[f],ok);
 f.edit(f.fields[0],'false');
 assert.equal(f.status.textContent,'');
 assert.equal(savedRevision(f),'0');
 assert.equal(requests.length,0);
});

for(const [name,statusCode,message] of [
 ['conflict',409,'Settings changed. Copy your edits and reload before saving.'],
 ['unconfirmed',503,'Save unconfirmed. Copy your edits and reload to check the current revision.']
]){
 test(name+' retains recovery guidance, fields and locked Save after an ordinary edit',async t=>{
  const f=mockForm();
  const requests=await mount(t,[f],()=>new Response(null,{status:statusCode}));
  await f.submit();
  assert.equal(f.status.textContent,message);
  f.edit(f.fields[0],'false');
  assert.equal(f.status.textContent,message);
  assert.equal(f.fields[0].value,'false');
  assert.equal(f.button.disabled,true);
  assert.equal(f.fieldset.disabled,false);
  assert.equal(savedRevision(f),'1');
  await f.submit();
  assert.equal(requests.length,1);
 });
}

test('registration correction clears by existing input path; denied feedback stays unchanged',async t=>{
 const registration=mockForm('registrationDraft');
 const requests=await mount(t,[registration],(_body,n)=>new Response(null,{status:n===1?400:403}));
 await registration.submit();
 const currency=registration.fields[1];
 assert.equal(currency.getAttribute('aria-invalid'),'true');
 assert.equal(currency.correction?.textContent,'Currency: Choose an option.');
 assert.equal(currency.focused,true);
 registration.edit(currency,'INR');
 assert.equal(currency.getAttribute('aria-invalid'),null);
 assert.equal(currency.correction,null);
 assert.equal(registration.status.textContent,'');
 assert.equal(requests.length,1);
 await registration.submit();
 assert.equal(registration.status.textContent,'Save denied. Check your verification and permissions.');
 registration.edit(currency,'INR');
 assert.equal(registration.status.textContent,'Save denied. Check your verification and permissions.');
 assert.equal(requests.length,2);
});

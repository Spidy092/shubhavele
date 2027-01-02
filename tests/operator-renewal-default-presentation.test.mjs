import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Existing pure renderer and inline draft presentation only, synthetic DTOs
// and inert controls. No protected route, auth, ledger, actual settings or request.
const source=readFileSync(new URL('../workers/application/operator-pricing.mjs',import.meta.url),'utf8');
const start=source.indexOf("const ROOT="),end=source.indexOf("export async function parseOperatorPricingForm",start);
assert.ok(start>=0&&end>start);
const render=Function(source.slice(start,end).replace('export function renderOperatorPricingDetail','function renderOperatorPricingDetail')+';return renderOperatorPricingDetail')();
const make=(over={})=>({id:'standard-invitation',revision:1,label:'Fictional offer',family:'invitation',billingBasis:'one-time',amountPaisa:1,storageBytes:null,photoCount:null,trialDays:null,state:'private-draft',publicDisplay:false,liveCheckout:false,currency:'INR',hostingDays:null,guestAccessDays:null,retentionDays:null,seatCount:null,taxTreatment:'inclusive',taxRateBasisPoints:0,initialHostingMonths:12,renewalAmountPaisa:null,renewalMonths:null,termsDraftRecorded:true,initialHostingStartBasis:'first-successful-publication',reason:'fictional',recordedAt:0,...over});
async function html(o=make(),latest=true,canEdit=true){const r=render(o,[o],null,latest,canEdit,true,false);assert.equal(r.status,200);return r.text()}
const action=/type="button" data-renewal-default/;
test('only an eligible existing editable private draft exposes the explicit renewal suggestion',async()=>{
 const page=await html();assert.match(page,action);
 for(const id of ['premium-invitation','signature-invitation'])assert.match(await html(make({id})),action);
 assert.match(page,/name="renewalPrice" value=""/);assert.match(page,/name="renewalMonths" value=""/);
 assert.match(page,/Use approved renewal draft default \(₹1,999 incl\. applicable tax \/ 12 months\)/);assert.match(page,/Nothing is saved, published or charged/);
 for(const o of [make({renewalAmountPaisa:0,renewalMonths:1}),make({renewalAmountPaisa:199900,renewalMonths:12}),make({taxTreatment:'exclusive'}),make({initialHostingMonths:null,initialHostingStartBasis:null}),make({id:'printable-invitation',initialHostingMonths:null,initialHostingStartBasis:null}),make({taxTreatment:null,taxRateBasisPoints:null})])assert.doesNotMatch(await html(o),action);
 assert.doesNotMatch(await html(make(),false,true),action);assert.doesNotMatch(await html(make(),true,false),action);
});
test('legacy unavailable or malformed term data never gains a suggestion',async()=>{
 const legacy=make({taxTreatment:null});for(const k of ['taxRateBasisPoints','initialHostingMonths','renewalAmountPaisa','renewalMonths','termsDraftRecorded','initialHostingStartBasis'])delete legacy[k];
 const unavailable=render(legacy,[legacy],null,true,true,false,false);assert.equal(unavailable.status,200);assert.doesNotMatch(await unavailable.text(),action);
 const malformed=make({renewalAmountPaisa:0});const invalid=render(malformed,[malformed],null,true,true,true,false);assert.equal(invalid.status,503);assert.doesNotMatch(await invalid.text(),action);
});
function fixture(page,values={}){
 const script=page.match(/<script nonce="[^"]+">([^]*?)<\/script>/)?.[1];assert.ok(script);
 const listeners=new Map(),pageListeners=new Map(),clickListeners=new Map(),attrs=new Set();
 const fields=Object.fromEntries(Object.entries({renewalPrice:'',renewalMonths:'',taxTreatment:'inclusive',initialHostingMonths:'12',...values}).map(([k,value])=>[k,{value}]));
 const save={disabled:false},s={textContent:''},d={disabled:false,addEventListener(k,fn){clickListeners.set(k,fn)}};
 const form={elements:{namedItem:k=>fields[k]},querySelector(sel){if(sel==='button[type=submit]')return save;if(sel==='button')return d;if(sel==='[role=status]')return s;if(sel==='[data-renewal-default]')return action.test(page)?d:null;throw Error(sel)},addEventListener(k,fn){listeners.set(k,[...(listeners.get(k)||[]),fn])},removeAttribute:k=>attrs.delete(k),setAttribute:k=>attrs.add(k),hasAttribute:k=>attrs.has(k)};
 const emit=k=>{for(const fn of listeners.get(k)||[])fn()};
 Function('document','addEventListener',script)({querySelector:()=>form},(k,fn)=>pageListeners.set(k,[...(pageListeners.get(k)||[]),fn]));
 return {fields,save,s,d,emit,click:()=>clickListeners.get('click')?.(),pageshow:()=>{for(const fn of pageListeners.get('pageshow')||[])fn()},attrs};
}
test('explicit fill changes only two editable values and keeps submit/reset separate',async()=>{
 const page=await html(),f=fixture(page,{untouched:'fictional'});
 assert.equal(f.d.disabled,false);assert.equal(f.fields.renewalPrice.value,'');assert.equal(f.fields.renewalMonths.value,'');
 f.click();assert.equal(f.fields.renewalPrice.value,'1999');assert.equal(f.fields.renewalMonths.value,'12');assert.equal(f.fields.untouched.value,'fictional');assert.equal(f.fields.taxTreatment.value,'inclusive');assert.equal(f.fields.initialHostingMonths.value,'12');assert.equal(f.d.disabled,true);assert.equal(f.save.disabled,false);assert.equal(f.s.textContent,'');
 f.fields.renewalPrice.value='17';f.click();assert.equal(f.fields.renewalPrice.value,'17');
 f.emit('submit');assert.equal(f.save.disabled,true);assert.equal(f.s.textContent,'Saving private draft…');assert.equal(f.attrs.has('aria-busy'),true);
 f.pageshow();assert.equal(f.save.disabled,false);assert.equal(f.s.textContent,'');assert.equal(f.attrs.has('aria-busy'),false);assert.equal(f.d.disabled,true);
});
test('runtime guard preserves partial/zero edits and changed prerequisite fields',async()=>{
 const page=await html();
 for(const values of [{renewalPrice:'0'},{renewalMonths:'12'},{renewalPrice:' '},{taxTreatment:'exclusive'},{initialHostingMonths:''}]){
  const f=fixture(page,values);assert.equal(f.d.disabled,true);f.click();
  for(const [k,v] of Object.entries(values))assert.equal(f.fields[k].value,v);
  assert.notEqual(f.fields.renewalPrice.value,'1999');
 }
 const f=fixture(page);f.fields.renewalPrice.value='0';f.emit('input');assert.equal(f.d.disabled,true);f.click();assert.equal(f.fields.renewalPrice.value,'0');
 f.fields.renewalPrice.value='';f.emit('change');assert.equal(f.d.disabled,false);
 f.emit('submit');f.click();assert.equal(f.fields.renewalPrice.value,'');assert.equal(f.d.disabled,true);
 f.pageshow();assert.equal(f.d.disabled,false);f.click();assert.equal(f.fields.renewalPrice.value,'1999');
});

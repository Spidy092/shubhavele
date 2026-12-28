import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Exact current ordinary ceremony source and canonical server date helper.
// This is a source-level DOM/state fixture, not a native browser or write.
const source=readFileSync(new URL('../public/app/studio.js',import.meta.url),'utf8');
const server=readFileSync(new URL('../workers/shared/invitations.mjs',import.meta.url),'utf8');
function between(text,start,end){
  const a=text.indexOf(start),b=text.indexOf(end,a);
  assert.ok(a>=0&&b>a,start+' source boundary');
  return text.slice(a,b);
}
const issueCode=between(source,'function ownerCeremonyIssue(','function ownerCeremonyReady(');
const readyCode=between(source,'function ownerCeremonyReady(','function renderOwnerCeremonies(');
const changeCode=between(source,'function ownerCeremonyChange(','function ownerCeremonyAction(');
const canonical=new Function(between(server,'const NO_CONTROLS =','\n')+'\n'+
  between(server,'function string(','\n}')+'\n}\n'+
  between(server,'function dateOnly(','function timeOnly(')+';return dateOnly')();
const warning='Enter a valid date with a four-digit year (0001–9999), or leave it blank.';
const plain=x=>typeof x==='string'?x:'';
const ceremony=(date='',time='',timeZone='')=>({id:'ceremony-one',date,time,timeZone,title:'Fictional ceremony',venue:'',enabled:true});
function makeFixture({dirty=false,formal=false}={}){
  const state={dirty},entry=ceremony(),box={hidden:true,textContent:''},notice={id:'owner-ceremony-issue-1',hidden:true,textContent:''};
  let touches=0,labels=0;
  class Input {
    constructor(field){this.dataset={field};this.value='';this.validity={badInput:false};this.attrs=new Map();this.focused=false;}
    setAttribute(k,v){this.attrs.set(k,v);}
    getAttribute(k){return this.attrs.get(k)??null;}
    removeAttribute(k){this.attrs.delete(k);}
    closest(){return row;}
    focus(){this.focused=true;}
  }
  const date=new Input('date'),zone=new Input('timeZone'),title=new Input('title');
  const row={dataset:{ceremony:entry.id},querySelector(selector){
    return {'[data-field="date"]':date,'[data-field="timeZone"]':zone,'[data-ceremony-issue]':notice}[selector]??null;
  }};
  const $=id=>({'owner-ceremony-error':box,'owner-ceremony-list':{children:[row]}}[id]);
  const start="$('owner-ceremony-list')?.addEventListener('keyup',event=>{",hasKeyup=source.includes(start);
  const keyup=hasKeyup?between(source,start,'\n});').slice(start.length):'';
  const funcs=new Function('plain','$','show','ownerCeremonies','formalCandidate','formalAvailable','state','touch','refreshFormalFunctionLabel','HTMLInputElement',
    issueCode+readyCode+changeCode+'return {issue:ownerCeremonyIssue,ready:ownerCeremonyReady,change:ownerCeremonyChange,keyup:'+
    (hasKeyup?'event=>{'+keyup+'\n}':'null')+'};')(
    plain,$,(e,yes)=>{e.hidden=!yes;},()=>[entry],()=>formal,()=>true,state,()=>{touches++;state.dirty=true;},()=>{labels++;},Input);
  return {...funcs,entry,date,zone,title,box,notice,state,touches:()=>touches,labels:()=>labels};
}

test('ordinary ceremony date validation matches canonical date-only acceptance and preserves existing time/zone rules',()=>{
  const f=makeFixture();
  for(const invalid of ['10000-01-01','0000-01-01','2027-02-29','2028-04-31']){
    assert.throws(()=>canonical(invalid));assert.deepEqual(f.issue(ceremony(invalid)),['date',warning]);
  }
  for(const valid of ['', '0001-01-01','2028-02-29','9999-12-31']){
    assert.equal(canonical(valid),valid);assert.equal(f.issue(ceremony(valid)),null);
  }
  assert.deepEqual(f.issue(ceremony('','10:00','Asia/Kolkata')),['date','Choose a date before saving this time.']);
  assert.deepEqual(f.issue(ceremony('2028-02-29','10:00','')),['timeZone','Choose a time zone for this time, such as Asia/Kolkata or UTC.']);
  assert.deepEqual(f.issue(ceremony('2028-02-29','10:00','IST')),['timeZone','Enter a named time zone, such as Asia/Kolkata or UTC.']);
  assert.equal(f.issue(ceremony('2028-02-29','10:00','Asia/Kolkata')),null);
  // Existing formal path untouched: do not infer authorization or activate it.
  assert.equal(makeFixture({formal:true}).issue(ceremony('10000-01-01')),null);
});

test('native-equivalent blank badInput blocks ordinary readiness with associated focus, without changing stored date',()=>{
  const f=makeFixture();f.date.validity.badInput=true;
  assert.equal(f.ready({focus:true}),false);assert.equal(f.entry.date,'');
  assert.equal(f.date.getAttribute('aria-invalid'),'true');assert.equal(f.date.getAttribute('aria-describedby'),f.notice.id);
  assert.equal(f.notice.textContent,warning);assert.equal(f.notice.hidden,false);assert.equal(f.box.hidden,false);assert.equal(f.date.focused,true);
  assert.equal(f.touches(),0);
});

test('ordinary native-equivalent partial keyup and same-blank recovery resume pending save once, without unrelated edits',()=>{
  const f=makeFixture({dirty:true});assert.equal(typeof f.keyup,'function');
  f.date.validity.badInput=true;f.keyup({target:f.date});assert.equal(f.ready(),false);assert.equal(f.touches(),0);
  f.date.validity.badInput=false;f.keyup({target:f.date});assert.equal(f.ready(),true);
  assert.equal(f.date.getAttribute('aria-invalid'),null);assert.equal(f.notice.hidden,true);assert.equal(f.touches(),1);assert.equal(f.entry.date,'');
  f.keyup({target:f.date});assert.equal(f.touches(),1);
  f.title.value='Changed title';f.keyup({target:f.title});assert.equal(f.touches(),1);assert.equal(f.labels(),0);
  f.change({target:f.title});assert.equal(f.touches(),2);assert.equal(f.labels(),1);assert.equal(f.entry.title,'Changed title');
  // A clean unchanged blank does not fabricate a save; no unrelated keyup change.
  const clean=makeFixture();clean.date.validity.badInput=true;clean.keyup({target:clean.date});clean.date.validity.badInput=false;
  clean.keyup({target:clean.date});assert.equal(clean.ready(),true);assert.equal(clean.touches(),0);
  const held=makeFixture({formal:true,dirty:true});held.date.validity.badInput=true;held.keyup({target:held.date});assert.equal(held.touches(),0);
});

test('ordinary changed invalid date marks issue, then valid leap and clear preserve normal dirty/touch behavior',()=>{
  const f=makeFixture();
  f.date.value='10000-01-01';f.change({target:f.date});
  assert.equal(f.entry.date,'10000-01-01');assert.equal(f.ready(),false);assert.equal(f.notice.textContent,warning);assert.equal(f.touches(),1);
  f.date.value='2028-02-29';f.change({target:f.date});assert.equal(f.entry.date,'2028-02-29');assert.equal(f.ready(),true);assert.equal(f.touches(),2);
  f.date.value='';f.change({target:f.date});assert.equal(f.entry.date,'');assert.equal(f.ready(),true);assert.equal(f.touches(),3);
  assert.equal(f.labels(),0);
});

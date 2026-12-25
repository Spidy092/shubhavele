import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {test} from 'node:test';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const naadu=read('src/templates/naadu/Invitation.astro');
const source=read('src/templates/shared/invitation-client.ts');
const start=source.indexOf('  function applyForm(');
const end=source.indexOf('  if (editor && editPanel)',start);
assert.ok(start>=0&&end>start);
const handler=stripTypeScriptTypes(source.slice(start,end));
const original='Saturday, 23 January 2027 · 10:30 am IST';
const next='Tuesday, 29 February 2028 · 2:30 pm IST';
const day='Tuesday, 29 February 2028';
function scene({mainDate=false}={}){
  const texts=new Map([['[data-preview-date]',original],['[data-preview-title]','Original names']]);
  const dateNode=mainDate?{dateTime:'2027-01-23T10:30:00+05:30',textContent:original}:null;
  const fields={title:'Mira & Arun',venue:'Fictional Hall',description:'Join us',date:'2028-02-29T14:30'};
  const refreshes=[],status=[];
  const root={hasAttribute:()=>false};
  // Isolate the ordinary form display branch: calendar and direction controls
  // are intentionally absent from this fixture. No network, account, or media.
  const apply=Function('root','dateNode','setText','editStatus','refreshCountdown','refreshDayOfBanner','FormData',
    'let date="";const calendar=null,directions=null;'+handler+';return applyForm;')(
    root,dateNode,(_root,key,value)=>texts.set(key,value),value=>status.push(value),
    ()=>refreshes.push('countdown'),value=>refreshes.push(value),
    class {get(key){return fields[key]}}
  );
  return {texts,dateNode,fields,refreshes,status,apply:()=>apply({})};
}
test('Naadu current sample has a date input and preview date but no main date node; changed date is shown',()=>{
  assert.match(naadu,/name="date"/);
  assert.match(naadu,/data-preview-date/);
  assert.doesNotMatch(naadu,/data-event-date/);
  const s=scene();assert.equal(s.apply(),true);
  assert.equal(s.texts.get('[data-preview-date]'),next);
  assert.equal(s.texts.get('[data-preview-title]'),'Mira & Arun');
  assert.equal(s.texts.get('[data-preview-venue]'),'Fictional Hall');
  assert.deepEqual(s.refreshes,['countdown','2028-02-29T14:30:00+05:30']);
});
test('existing main date and scratch date updates are preserved',()=>{
  const s=scene({mainDate:true});assert.equal(s.apply(),true);
  assert.equal(s.dateNode.dateTime,'2028-02-29T14:30:00+05:30');
  assert.equal(s.dateNode.textContent,next);
  assert.equal(s.texts.get('[data-preview-date]'),next);
  assert.equal(s.texts.get('[data-scratch-date]'),day);
});
test('invalid date leaves the previous preview and both date displays unchanged',()=>{
  for(const mainDate of [false,true]){
    const s=scene({mainDate});s.fields.date='';
    assert.equal(s.apply(),false);assert.equal(s.texts.get('[data-preview-date]'),original);
    assert.equal(s.texts.get('[data-preview-title]'),'Original names');
    if(mainDate)assert.equal(s.dateNode.textContent,original);
    assert.equal(s.refreshes.length,0);assert.match(s.status[0],/valid date/);
  }
});

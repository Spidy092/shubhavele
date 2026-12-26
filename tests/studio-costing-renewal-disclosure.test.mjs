import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../studio-source/service/costing-pilot.mjs',import.meta.url),'utf8');
const declaration=source.match(/  function retentionValidity\(event,validUntil\)\{[\s\S]*?\n  \}/)?.[0];
const evaluate=(event,validUntil)=>{
 assert.ok(declaration,'existing client must define the planning retention validity check');
 return Function(declaration+'\nreturn retentionValidity;')()(event,validUntil);
};
const end=Date.UTC(2026,11,26),day=86400000;
test('seven days and exactly thirty-day month horizon; equality requires recheck',()=>{
 const event={end,retentionDays:7};
 assert.equal(evaluate(event,end+8*day),'covered');
 assert.equal(evaluate(event,end+7*day),'recheck');
 assert.equal(evaluate(event,end+6*day),'recheck');
 assert.equal(evaluate({end,months:1},end+30*day),'recheck');
 assert.equal(evaluate({end,months:1},end+31*day),'covered');
 assert.equal(evaluate({end,retentionDays:30},end+30*day),'recheck');
});
test('validity after event but before a later retained booking is exposed',()=>{
 const until=end+10*day;
 const events=[{end,retentionDays:2},{end:end+day,months:1}];
 assert.deepEqual(events.map(e=>evaluate(e,until)),['covered','recheck']);
 assert.equal(evaluate({end:end+11*day,retentionDays:1},until),'recheck');
});
test('ambiguous, noninteger, missing and overflow horizon are unknown rather than covered',()=>{
 for(const event of [{end,months:1,retentionDays:30},{end},{end,months:0},{end,retentionDays:1.5},
  {end:NaN,months:1},{end,months:Number.MAX_SAFE_INTEGER},{end:8640000000000000,retentionDays:1}]){
  assert.equal(evaluate(event,end+31*day),'unknown');
 }
 assert.equal(evaluate({end,months:1},NaN),'unknown');
});
test('actual existing renderer consumes each parsed event and separately explains renewal validity',()=>{
 assert.match(source,/const retentionChecks=\[\.\.\.events\.children\]\.map\(block=>retentionValidity\(read\(block\),result\.validUntil\)\);/);
 assert.match(source,/retentionChecks\.includes\("recheck"\)/);
 assert.match(source,/retentionChecks\.includes\("unknown"\)/);
 assert.match(source,/Illustrative post-event planning retention horizon/);
 assert.match(source,/not an actual storage start, renewal or charge date/);
 assert.match(source,/One or more event windows extend beyond rate validity/);
 assert.match(source,/No spend authorized/);
});
test('actual existing result renderer displays retention notice but keeps total and no spend boundary',()=>{
 const renderDeclaration=source.match(/  function render\(result\)\{[\s\S]*?\n  \}/)?.[0];
 assert.ok(declaration&&renderDeclaration);
 const at=Date.now(),finish=at+day;
 const run=(eventsData,until)=>{
  const output={children:[],replaceChildren(){this.children=[]}};
  const events={children:eventsData,querySelectorAll(){return eventsData.map(e=>({value:new Date(e.end).toISOString().slice(0,-1)}))}};
  const el=(parent,tag,text,klass)=>{
   const item={tag,text,klass,children:[],setAttribute(){},focus(){}};
   parent.children.push(item);return item;
  };
  const result={validFrom:at-day,validUntil:until,source:'Fictional dated quote',overage:'No additional charge authorized',
   spendAuthorized:false,totalMicros:123,currency:'INR',units:{gatewaySlots:2},costs:{gatewaySlots:123}};
  Function('output','events','el','read','rateFields','decimal','empty','setTimeout','result',
   declaration+'\n'+renderDeclaration+'\nlet expiryTimer; render(result);')(
   output,events,el,x=>x,{gatewaySlots:'Gateway slots'},String,()=>{},()=>0,result);
  return output.children;
 };
 const crossing=run([{end:finish,retentionDays:7},{end:finish,months:1}],finish+8*day);
 assert.ok(crossing.some(x=>x.klass==='notice'&&x.text.includes('reaches or extends')));
 assert.ok(crossing.some(x=>x.text==='Estimated total INR 123'));
 assert.equal(crossing.filter(x=>x.klass==='notice').length,1);
 assert.equal(run([{end:finish,retentionDays:7}],finish+8*day).filter(x=>x.klass==='notice').length,0);
 const unknown=run([{end:finish,months:Number.MAX_SAFE_INTEGER}],finish+8*day);
 assert.ok(unknown.some(x=>x.klass==='notice'&&x.text.includes('could not be represented')));
});

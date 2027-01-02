import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Only exercise the existing ordinary display catch, never the preparation handler.
const source=readFileSync(new URL('./print-panel.mjs',import.meta.url),'utf8');
const body=source.match(/}catch\(error\)\{(if\(mine===generation\)[^\n]+)\}\n\s*finally\{prepare.disabled=false;\}/)?.[1];
assert.ok(body,'existing preparation error presentation');
function fixture(mine,generation){
 const note={textContent:'Current fictional status'},findings={items:['Prior fictional warning'],replaceChildren(){this.items=[];}};
 Function('mine','generation','note','findings','error',body)(mine,generation,note,findings,{message:'Synthetic preparation failure'});
 return {note:note.textContent,findings:findings.items};
}
test('current preparation failure clears stale findings and keeps the error status',()=>{
 assert.deepEqual(fixture(1,1),{note:'Synthetic preparation failure',findings:[]});
});
test('older preparation failure cannot clear newer findings or change current status',()=>{
 assert.deepEqual(fixture(1,2),{note:'Current fictional status',findings:['Prior fictional warning']});
});
test('ordinary no-candidate findings remain displayed with correction guidance',()=>{
 assert.ok(source.includes("for(const err of result.errors)add(findings,'li',err);\n   for(const warning of result.warnings)add(findings,'li',warning);\n   if(!result.pdf){note.textContent='Candidate not created. Correct the approved layout or lab specification and try again.';return;}"));
});

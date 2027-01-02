import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Evaluate only the existing ready-status expression and static placement of its
// passive notice flag. Never invoke archive recovery, storage, read or editor.
const source=readFileSync(new URL('./desk-entry.mjs',import.meta.url),'utf8');
const ready=source.match(/status\.textContent =\n\s+hosted \? "Originals matched[\s\S]*?device-local draft\.";/)?.[0];
assert.ok(ready,'existing ready-status expression');
const notice='An earlier local draft was preserved on this device. The Studio version is open.';
const hostedMessage='Originals matched. Studio layout will save to your account. Frozen proof files stay on this device until shared.';
const localMessage='Originals matched. Hosted layout saving is unavailable; this is a device-local draft.';
function fixture(hosted,preserved){
 const status={textContent:preserved?notice:''};
 Function('status','hosted','earlierLocalDraftPreserved',ready)(status,hosted,preserved);
 return status.textContent;
}
test('hosted ready status retains the existing successful preservation notice',()=>{
 assert.equal(fixture(true,true),hostedMessage+' '+notice);
});
test('unrecovered hosted and device-local ready status remain unchanged',()=>{
 assert.equal(fixture(true,false),hostedMessage);
 assert.equal(fixture(false,false),localMessage);
 assert.equal(fixture(false,true),localMessage);
});
test('passive notice is scoped to this attempt and follows the existing successful preservation',()=>{
 assert.ok(/let earlierLocalDraftPreserved=false;/.test(source),'initial notice state');
 assert.ok(/form\.onsubmit = async \(event\) => \{\n  event\.preventDefault\(\);\n  earlierLocalDraftPreserved=false;/.test(source),'reset notice for each attempt');
 assert.ok(source.includes("localStorage.setItem(localKey+':recovered:'+crypto.randomUUID(),previous.raw);\n     earlierLocalDraftPreserved=true;\n     status.textContent='"+notice+"';"));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Inspect only the ordinary Studio trial receipt markup; do not load the app or scripts.
const app=readFileSync(new URL('../src/pages/app/index.astro',import.meta.url),'utf8');
const start=app.indexOf('<section id="trial-receipt-lookup"');
const end=app.indexOf('<section id="locked-local-entry"',start);
assert.ok(start>=0&&end>start,'existing local Studio trial receipt section');
const source=app.slice(start,end);
const input=source.match(/<input id="trial-lookup-id"[^>]*\/>/)?.[0]??'';
test('existing trial receipt recovery semantics and local hidden defaults remain unchanged',()=>{
 assert.match(source,/<section id="trial-receipt-lookup"[^>]*hidden>/);
 assert.match(source,/<p id="trial-lookup-help"[^>]*>/);
 assert.match(source,/<p id="trial-lookup-error" role="alert"[^>]*hidden><\/p>/);
 assert.match(input,/required maxlength="128"/);
});
test('request ID keeps the existing retry message associated with the field',()=>{
 const refs=input.match(/aria-describedby="([^"]+)"/)?.[1].split(/\s+/)??[];
 assert.deepEqual(refs,['trial-lookup-help','trial-lookup-error']);
 for(const id of refs) assert.ok(source.includes('id="'+id+'"'),'existing description target');
});

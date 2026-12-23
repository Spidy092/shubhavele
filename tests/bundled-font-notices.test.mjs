import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const root=new URL('../',import.meta.url);
const packages=['@fontsource-variable/cormorant-garamond','@fontsource-variable/dm-sans','@fontsource/noto-sans-kannada','@fontsource/barlow-condensed'];
const direct=['src/templates/bengaluru-in-bloom/assets/pinyon-OFL.txt','src/templates/midnight-groove/assets/Fraunces-OFL.txt'];
const retained=['fonts/deepa/jost-OFL.txt','fonts/deepa/marcellus-OFL.txt','fonts/mallige/fraunces-OFL.txt','fonts/mallige/karla-OFL.txt'];
test('built public font notice preserves every bundled upstream licence and copyright text without altering the fonts',async()=>{
 const dist=resolve(process.env.SHUBHAVELE_QA_STATIC_DIST||'dist');
 const printed=await readFile(resolve(dist,'fonts/notices.txt'));
 for(const path of [...packages.map(p=>'node_modules/'+p+'/LICENSE'),...direct]){
   const text=await readFile(new URL(path,root));
   assert.ok(text.includes('SIL OPEN FONT LICENSE')&&/copyright/i.test(text.toString()),path);
   assert.ok(printed.includes(text),'Full unchanged notice is missing: '+path);
 }
 for(const path of retained){
   assert.deepEqual(await readFile(resolve(dist,path)),await readFile(new URL('public/'+path,root)));
   assert.ok(printed.includes('/'+path));
 }
 assert.ok(printed.includes('not to invitation artwork'));
});

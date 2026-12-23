import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
// Run after a build with the same explicit target selector. No hosted credentials or services.
test('studio and availability describe the selected host without enabling account, checkout or publishing',async()=>{
 const target=process.env.SHUBHAVELE_PAGES_SITE_TARGET;assert.ok([undefined,'apex','live'].includes(target));
 const load=path=>readFile(new URL('../dist/'+path+'/index.html',import.meta.url),'utf8');
 const [app,availability]=await Promise.all([load('app'),load('product-readiness')]);
 if(target==='live'){
   assert.match(app,/Preview mode\. Use sample details and images only/);
   assert.match(availability,/Account sign-in, shared preview links, payments and publishing are unavailable/);
   assert.match(availability,/No payment is collected and no hosted invitation link is created/);
   for(const doc of [app,availability])assert.doesNotMatch(doc,/test (?:release|site|version)|sandbox checkout/i);
 }else{
   assert.match(app,/Test version\. Use fictional guest details/);
   assert.match(availability,/This is a test release\./);
 }
 for(const doc of [app,availability])assert.match(doc,/noindex,nofollow/);
});

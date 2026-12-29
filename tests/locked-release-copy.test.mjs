import {test} from 'node:test';
import {resolvePublicBuild} from '../src/lib/public-site-target.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
// Run after a build with the same explicit target selector. No hosted credentials or services.
test('studio and availability describe the selected host without enabling account, checkout or publishing',async()=>{
 const {target}=resolvePublicBuild(process.env);
 const load=path=>readFile(new URL('../dist/'+path+'/index.html',import.meta.url),'utf8');
 const [app,availability]=await Promise.all([load('app'),load('product-readiness')]);
 if(target==='live'||target==='apex-primary'){
   assert.match(app,/Preview mode\. Use sample details and images only/);
   if(target==='apex-primary'){
     assert.ok(availability.includes('Browse the sample designs using sample details and images only. Sign-in with an existing account, draft saving, reopening and private previews have been verified in a limited preview. New-account setup and broader sign-in availability are not yet confirmed. Shared preview links, payments and publishing are unavailable.'));
     assert.doesNotMatch(availability,/Account sign-in, shared preview links, payments and publishing are unavailable/);
   }else{
     assert.match(availability,/Account sign-in, shared preview links, payments and publishing are unavailable/);
     assert.doesNotMatch(availability,/have been verified in a limited preview/);
   }
   assert.ok(availability.includes('Browse the sample designs or try Naadu without an account. Its editor shows a text preview on this device, not a shared guest page.'));
   assert.match(availability,/No payment is collected and no hosted invitation link is created/);
   for(const doc of [app,availability])assert.doesNotMatch(doc,/test (?:release|site|version)|sandbox checkout/i);
 }else{
   assert.match(app,/Test version\. Use fictional guest details/);
   assert.match(availability,/This is a test release\./);
   assert.doesNotMatch(availability,/have been verified in a limited preview/);
 }
 for(const doc of [app,availability])assert.match(doc,/noindex,nofollow/);
});

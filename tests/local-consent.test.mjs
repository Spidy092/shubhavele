import {test} from 'node:test';
import assert from 'node:assert/strict';
import {activeSurface,CHOICE_KEY,createLocalConsent,classifyArrival} from '../public/privacy/local-consent.mjs';
const mock=()=>{const m=new Map(),writes=[];return {m,writes,getItem:k=>m.get(k)??null,setItem:(k,v)=>{writes.push([k,v]);m.set(k,v);}};};
const landing={hostname:'localhost',pathname:'/',search:'',hash:''};
test('closed allowlist excludes protected paths, token callbacks, live origins, unfamiliar queries and fragments',()=>{
 for(const pathname of ['/i/x/','/preview/x/','/review/','/desk/','/share-preview/x/','/studio/','/admin/','/app/other/','/invitations/x/'])assert.equal(activeSurface({...landing,pathname},'catalogue'),null);
 for(const search of ['?token=anything','?code=test','?utm_source=x&private=1','?%75tm_source=anything'])assert.equal(activeSurface({...landing,search},'catalogue'),null);
 for(const search of ['?order_id=1','?template=naadu&token=x','?invitation=id','?email=synthetic'])assert.equal(activeSurface({...landing,pathname:'/app/',search},'customer-editor'),null);
 for(const hostname of ['live.shubhavele.life','localhost.invalid','shubhavele.life'])assert.equal(activeSurface({...landing,hostname},'catalogue'),null);
 assert.equal(activeSurface({...landing,hash:'#secret'},'catalogue'),null);
 assert.equal(activeSurface({...landing,search:'?utm_source=ig&fbclid=fake'},'catalogue'),'catalogue');
 assert.equal(activeSurface({...landing,pathname:'/app/',search:'?template=naadu'},'customer-editor'),'customer-editor');
});
test('only bounded source, medium and known campaign enums survive; no click IDs, URL paths or user strings',()=>{
 const fixture='fictional-name@example.invalid', cls=(s,r)=>classifyArrival(s,r);
 assert.deepEqual(cls('?utm_source=IG&utm_medium=Paid_Social&utm_campaign=shv-local-demo&fbclid=fake','https://bad.invalid'),{channel:'instagram',medium:'paid-social',campaign:'local-demo'});
 assert.deepEqual(cls('?utm_source=google&utm_medium=cpc&utm_campaign='+fixture,''),{channel:'google',medium:'paid-unspecified',campaign:'unlisted'});
 for(const host of ['m.facebook.com','lm.facebook.com'])assert.equal(cls('','https://'+host+'/'+fixture+'?q=private').channel,'facebook');
 for(const ref of ['http://google.com','https://google.com:444/','https://google.com.bad.invalid','https://fixture@instagram.com/','data:not-a-provider','badref'])assert.equal(cls('',ref).channel,'other');
 assert.equal(cls('','').channel,'direct-or-unavailable');assert.equal(cls('','https://www.google.co.in/search?q=fiction').medium,'referral');
 assert.equal(cls('?utm_source=fb&utm_source=ig','https://google.com').channel,'other');
 assert.equal(cls('?utm_source=ig&utm_medium=cpc','').medium,'paid-unspecified');
 assert.ok(!JSON.stringify(cls('?utm_source='+fixture+'&utm_campaign='+fixture,'https://instagram.com/'+fixture)).includes(fixture));
 assert.equal(cls('x'.repeat(2100),'https://google.com').channel,'other');
});
test('analytics and marketing are independent, never replay pre-opt-in actions, and revocation purges each purpose',()=>{
 let reads=0;const storage=mock(),ctrl=createLocalConsent({surface:'catalogue',storage,arrival:()=>{reads++;return {search:'?utm_source=ig',referrer:''};}});
 assert.equal(ctrl.record('catalogue_filter'),false);assert.equal(reads,0);assert.equal(storage.writes.length,0);
 ctrl.choose({analytics:true,marketing:false});assert.equal(ctrl.record('catalogue_filter'),true);assert.equal(reads,0);
 assert.deepEqual(ctrl.snapshot().counts,{catalogue_view:1,catalogue_filter:1});assert.equal(ctrl.snapshot().attribution,null);
 ctrl.choose({analytics:false,marketing:true});assert.deepEqual(ctrl.snapshot().counts,{});assert.equal(ctrl.snapshot().attribution.channel,'instagram');assert.equal(reads,1);
 assert.equal(ctrl.record('private-payload'),false);ctrl.choose({analytics:false,marketing:false});assert.equal(ctrl.snapshot().attribution,null);
 assert.deepEqual([...storage.m.entries()],[[CHOICE_KEY,'1:00']]);
 storage.m.set(CHOICE_KEY,'corrupt:fixture');assert.equal(ctrl.snapshot().chosen,false);assert.equal(ctrl.record('catalogue_browse'),false);
 const editor=createLocalConsent({surface:'customer-editor',storage,arrival:()=>{throw new Error('must never sample editor referral');}});
 editor.choose({analytics:true,marketing:true});assert.equal(editor.record('catalogue_filter'),false);assert.equal(editor.record('purchase_confirmed'),false);
 assert.equal(editor.record('customer_editor_section_add'),true);assert.equal(editor.snapshot().attribution,null);
});
test('storage denial and failed withdrawal fail closed rather than restoring an earlier opt-in in this tab',()=>{
 const s=mock(),c=createLocalConsent({surface:'catalogue',storage:s});c.choose({analytics:true,marketing:true});c.record('catalogue_filter');
 s.setItem=()=>{throw new Error('write denied');};assert.equal(c.choose({analytics:false,marketing:false}),false);assert.equal(c.record('catalogue_filter'),false);assert.equal(c.snapshot().available,false);assert.deepEqual(c.snapshot().counts,{});
 const d=createLocalConsent({surface:'catalogue',storage:{getItem(){throw new Error('blocked');},setItem(){throw new Error('blocked');}},arrival(){throw new Error('cannot sample');}});assert.equal(d.snapshot().chosen,false);assert.equal(d.choose({analytics:true,marketing:true}),false);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createPriceAdminPreflight} from '../tools/rehearsal/price-admin-preflight.mjs';
const product='fixture-web-invitation',reason='fixture-reviewed-pricing';
const pa='fixture-admin-a',pb='fixture-admin-b',pc='fixture-customer-a';
const inv='fixture-invitation',base=10000;
const fictional=[1234,2768,4290]; // Test sentinels only; not product recommendations.
const policy={product,policyId:'fixture-policy-a',currency:'INR',minimumPaisa:100,maximumPaisa:100000,
 quoteLifetimeMs:200,requireDistinctReviewer:true,enabled:true,validFrom:1,validUntil:999999};
function fixture(db=new DatabaseSync(':memory:')){
 let time=base,p={...policy},seq=0,onAuthorization=null;
 const forbidden=new Set(), grants=new Map();
 const identify=session=>{
  if([pa,pb,'fixture-admin-c'].includes(session))return {kind:'platform-operator',id:session,mfaVerified:true,mfaUntil:999999};
  if([pc,'fixture-other-customer'].includes(session))return {kind:'fixture-customer',id:session,verified:true};
  if(session==='fixture-no-mfa')return {kind:'platform-operator',id:session,mfaVerified:false,mfaUntil:999999};
  return null;
 };
 const authorize=args=>{
  onAuthorization?.(args);const {actor,product,action,reason,invitation}=args;
  const k=actor+'|'+action;
  if(forbidden.has(k)||product!==policy.product||!(actor.startsWith('fixture-admin')?!invitation&& !['quote','order','read-order'].includes(action):
     ['quote','order','read-order'].includes(action)&&[inv,'fixture-second-invitation'].includes(invitation)))return null;
  return {actor,product,action,reason,invitation,grantId:grants.get(k)??('fixture-grant-'+actor.slice(8)+'-'+action),validFrom:1,validUntil:999999};
 };
 const ctor={verifySession:identify,authorize,readPolicy:()=>p,now:()=>time};
 const book=createPriceAdminPreflight(db,ctor),req=(extra={})=>({product,reason,operation:'fixture-op-'+(++seq),...extra});
 const draft=(version,amount=fictional[0])=>book.draft(pa,req({version,amountPaisa:amount}));
 const review=(version,expectedRevision=1,expectedAmountPaisa=fictional[0])=>book.review(pb,req({version,expectedRevision,expectedAmountPaisa}));
 const activate=(d,expectedActive=null,expectedGeneration=0)=>book.activate(pa,req({version:d.version,expectedRevision:d.revision,reviewDigest:d.reviewDigest,expectedActive,expectedGeneration}));
 const activateNew=(v,amount,old=null,generation=0)=>{draft(v,amount);return activate(review(v,1,amount).draft,old,generation);};
 const issue=(q,invitation=inv,actor=pc)=>book.quote(actor,req({quoteRef:q,invitation})).quote;
 const order=(q,o,invitation=inv,actor=pc)=>book.order(actor,req({quoteRef:q,orderRef:o,invitation}));
 return {db,book,req,draft,review,activate,activateNew,issue,order,ctor,forbidden,grants,
  advance:n=>time+=n,replacePolicy:v=>p=v,setHook:v=>onAuthorization=v};
}
const denied=c=>e=>e?.code===c;
const first='fixture-price-a',second='fixture-price-b',third='fixture-price-c';
test('default-off, MFA, explicit action grant, strict amount and fixture-only DB',()=>{
 const bad=new DatabaseSync(':memory:');bad.exec('CREATE TABLE private_application_data(x); INSERT INTO private_application_data VALUES(9)');
 assert.throws(()=>createPriceAdminPreflight(bad),denied('not_synthetic_price_db'));assert.equal(bad.prepare('SELECT x FROM private_application_data').get().x,9);bad.close();
 const blank=new DatabaseSync(':memory:'),closed=createPriceAdminPreflight(blank);assert.throws(()=>closed.list(pa,{product,reason,operation:'fixture-read'}),denied('unavailable'));blank.close();
 const f=fixture();try{
 for(const actor of [pc,'fixture-no-mfa','unknown'])assert.throws(()=>f.book.draft(actor,f.req({version:first,amountPaisa:fictional[0]})),denied('unavailable'));
 for(const value of [0,-1,12.25,'1234',Infinity,100001])assert.throws(()=>f.draft(first,value),denied('invalid_amount'));
 f.forbidden.add(pa+'|create');assert.throws(()=>f.draft(first),denied('unavailable'));
 f.forbidden.clear();f.replacePolicy({...policy,enabled:false});assert.throws(()=>f.draft(first),denied('unavailable'));
 f.replacePolicy(policy);assert.equal(f.book.list(pa,f.req()).versions.length,0);
 }finally{f.db.close();}
});
test('admin edits amount, preview/review exact revision, independent approver and activation; no draft amount or stale review can be purchased',()=>{
 const f=fixture();try{
 assert.equal(f.draft(first).draft.state,'draft');assert.throws(()=>f.issue('fixture-quote-a'),denied('price_unavailable'));
 assert.throws(()=>f.book.review(pa,f.req({version:first,expectedRevision:1,expectedAmountPaisa:fictional[0]})),denied('distinct_reviewer_required'));
 const earlier=f.review(first).draft;
 const changed=f.book.edit(pa,f.req({version:first,expectedRevision:1,amountPaisa:fictional[1]})).draft;
 assert.deepEqual([changed.revision,changed.state,changed.reviewDigest],[2,'draft',null]);
 assert.throws(()=>f.activate(earlier),denied('version_changed'));assert.throws(()=>f.review(first,2,fictional[0]),denied('review_price_changed'));
 const ready=f.review(first,2,fictional[1]).draft;
 assert.throws(()=>f.activate(ready,null,1),denied('active_price_changed'));
 f.forbidden.add(pb+'|review');assert.throws(()=>f.activate(ready),denied('unavailable'));f.forbidden.clear();
 f.grants.set(pb+'|review','fixture-renewed-review-grant');assert.throws(()=>f.activate(ready),denied('review_authority_changed'));
 const latest=f.book.edit(pa,f.req({version:first,expectedRevision:2,amountPaisa:fictional[1]})).draft;
 assert.equal(f.activate(f.review(first,latest.revision,fictional[1]).draft).active.amountPaisa,fictional[1]);
 assert.equal(f.issue('fixture-quote-active').amountPaisa,fictional[1]);
 }finally{f.db.close();}
});
test('stale and expired explicit quotes never create or reprice an order; historical order remains original after new activation and retirement',()=>{
 const f=fixture();try{
 f.activateNew(first,fictional[0]);const original=f.issue('fixture-quote-first');
 const req=f.req({invitation:inv,quoteRef:original.quoteRef,orderRef:'fixture-order-first'});
 const placed=f.book.order(pc,req);assert.equal(placed.order.amountPaisa,fictional[0]);
 const stale=f.issue('fixture-stale','fixture-second-invitation');f.activateNew(second,fictional[1],first,1);
 assert.throws(()=>f.order(stale.quoteRef,'fixture-order-stale','fixture-second-invitation'),denied('quote_refresh_required'));
 const fresh=f.issue('fixture-fresh','fixture-second-invitation');assert.equal(fresh.amountPaisa,fictional[1]);
 assert.throws(()=>f.order(fresh.quoteRef,'fixture-order-foreign','fixture-second-invitation','fixture-other-customer'),denied('unavailable'));
 f.advance(201);assert.throws(()=>f.order(fresh.quoteRef,'fixture-order-expired','fixture-second-invitation'),denied('quote_refresh_required'));
 assert.deepEqual(f.book.order(pc,req),{order:placed.order,replayed:true});
 const renewed=f.issue('fixture-renewed');assert.throws(()=>f.order(renewed.quoteRef,'fixture-second-charge'),denied('original_order_exists'));
 f.book.retire(pa,f.req({expectedActive:second,expectedGeneration:2}));assert.throws(()=>f.issue('fixture-quote-after-retire'),denied('price_unavailable'));
 f.replacePolicy(null);const reader=f.req({invitation:inv,orderRef:req.orderRef});
 assert.deepEqual(f.book.readOrder(pc,reader),placed.order);assert.throws(()=>f.book.readOrder('fixture-other-customer',reader),denied('unavailable'));
 assert.throws(()=>f.db.exec('UPDATE fixture_price_order SET amount=1'),/immutable order/);assert.equal(f.db.prepare('SELECT count(*) n FROM fixture_price_order').get().n,1);
 }finally{f.db.close();}
});
test('rollback is a newly reviewed version; old price/quote and historical grant are not resurrected',()=>{
 const f=fixture();try{
 f.activateNew(first,fictional[0]);const q=f.issue('fixture-quote-first');f.activateNew(second,fictional[1],first,1);
 const copy=f.book.restoreDraft(pa,f.req({version:third,sourceVersion:first})).draft;
 assert.deepEqual([copy.sourceVersion,copy.amountPaisa,copy.state],[first,fictional[0],'draft']);
 assert.equal(f.book.list(pa,f.req()).active,second);
 f.activate(f.review(third).draft,second,2);
 assert.throws(()=>f.order(q.quoteRef,'fixture-old-quote-order'),denied('quote_refresh_required'));
 const fresh=f.issue('fixture-new-quote');assert.deepEqual([fresh.version,fresh.generation,fresh.amountPaisa],[third,3,fictional[0]]);
 assert.equal(f.order(fresh.quoteRef,'fixture-new-order').order.version,third);
 }finally{f.db.close();}
});
test('policy revisions and same-ID policy edits invalidate old reviews and quote; actor revocation or audit failure rolls back',()=>{
 const f=fixture();try{
 f.draft(first);const reviewed=f.review(first).draft;f.replacePolicy({...policy,quoteLifetimeMs:201});
 assert.throws(()=>f.activate(reviewed),denied('review_price_changed'));
 f.replacePolicy(policy);f.activate(reviewed);
 const q=f.issue('fixture-policy-quote');f.replacePolicy({...policy,policyId:'fixture-policy-new'});
 assert.throws(()=>f.order(q.quoteRef,'fixture-order'),denied('quote_refresh_required'));
 f.replacePolicy(policy);
 let seen=0;f.setHook(({action})=>{if(action==='create'&&++seen===2)f.forbidden.add(pa+'|create');});
 assert.throws(()=>f.draft(second),denied('unavailable'));f.setHook(null);f.forbidden.clear();
 assert.equal(f.book.list(pa,f.req()).versions.length,1);
 // Deliberately abort the append-only audit; draft update must not survive.
 f.db.exec("CREATE TEMP TRIGGER break_audit BEFORE INSERT ON fixture_price_audit WHEN new.action='edit' BEGIN SELECT RAISE(ABORT,'fixture audit unavailable');END");
 f.draft(second);assert.throws(()=>f.book.edit(pa,f.req({version:second,expectedRevision:1,amountPaisa:fictional[2]})),/fixture audit unavailable/);
 assert.equal(f.book.list(pa,f.req()).versions.find(v=>v.version===second).revision,1);
 }finally{f.db.close();}
});
test('real independent SQLite writers cannot activate competing reviewed prices at the same generation',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'fixture-price-race-')),file=join(dir,'fixture.sqlite');
 const db=new DatabaseSync(file),f=fixture(db);
 try{
  f.draft(first);const a=f.review(first).draft;f.draft(second,fictional[1]);const b=f.review(second,1,fictional[1]).draft;
  const child=(d,op)=>new Promise((resolve,reject)=>{
   const script=`import{DatabaseSync}from'node:sqlite';import{createPriceAdminPreflight}from ${JSON.stringify(new URL('../tools/rehearsal/price-admin-preflight.mjs',import.meta.url).href)};
   const db=new DatabaseSync(process.argv[1]);const payload=JSON.parse(process.argv[2]),policy=JSON.parse(process.argv[3]);
   const book=createPriceAdminPreflight(db,{verifySession:()=>({kind:'platform-operator',id:'fixture-admin-a',mfaVerified:true,mfaUntil:999999}),
    readPolicy:()=>policy,now:()=>10000,authorize:args=>({actor:args.actor,product:args.product,action:args.action,reason:args.reason,invitation:args.invitation,
    grantId:'fixture-grant-'+args.actor.slice(8)+'-'+args.action,validFrom:1,validUntil:999999})});
   try{book.activate('fixture-admin-a',payload);console.log('activated');}catch(e){console.log(e.code);}finally{db.close();}`;
   const c=spawn(process.execPath,['--input-type=module','-e',script,file,JSON.stringify({product,reason,operation:op,version:d.version,expectedRevision:d.revision,reviewDigest:d.reviewDigest,expectedActive:null,expectedGeneration:0}),JSON.stringify(policy)]);
   let s='';c.stdout.on('data',x=>s+=x);c.once('error',reject);c.once('close',code=>code===0?resolve(s.trim()):reject(Error('child exit '+code)));
  });
  assert.deepEqual((await Promise.all([child(a,'fixture-race-a'),child(b,'fixture-race-b')])).sort(),['activated','active_price_changed']);
  assert.equal(f.book.list(pa,f.req()).generation,1);assert.equal(db.prepare("SELECT count(*) n FROM fixture_price_version WHERE state='active'").get().n,1);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('late review revocation cannot activate a draft and damaged historic amount cannot be treated as rollback',()=>{
 const f=fixture();try{
  f.activateNew(first,fictional[0]);f.draft(second,fictional[1]);const d=f.review(second,1,fictional[1]).draft;
  let n=0;f.setHook(({action})=>{if(action==='activate'&&++n===2)f.forbidden.add(pb+'|review');});
  assert.throws(()=>f.activate(d,first,1),denied('unavailable'));f.setHook(null);f.forbidden.clear();
  assert.equal(f.book.list(pa,f.req()).active,first);assert.equal(f.book.list(pa,f.req()).generation,1);
  f.activate(d,first,1);
  f.db.prepare('UPDATE fixture_price_version SET amount=amount+1 WHERE version=?').run(first);
  assert.throws(()=>f.book.restoreDraft(pa,f.req({version:third,sourceVersion:first})),denied('restore_source_not_historical'));
  assert.equal(f.book.list(pa,f.req()).active,second);
 }finally{f.db.close();}
});

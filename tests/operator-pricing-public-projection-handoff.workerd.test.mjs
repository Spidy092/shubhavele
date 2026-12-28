import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {executeNativePricing} from '../workers/application/pricing/index.mjs';
import {projectPublicInvitationOffer as project} from '../tools/rehearsal/public-invitation-offer-projection.mjs';
import {formatPublicOfferAmountPaisa as format} from '../tools/rehearsal/public-invitation-offer-minor-units.mjs';
const owner='fixture-owner';
async function ddl(db,file){
 let buf='',trigger=false;
 for(const line of (await fs.readFile(file,'utf8')).split(/\r?\n/)){
   if(/^\s*--/.test(line)||!line.trim())continue;
   buf+=line+'\n';
   if(/CREATE TRIGGER/i.test(line))trigger=true;
   if((trigger&&/\bEND;\s*$/i.test(line))||(!trigger&&/;\s*$/.test(line))){await db.prepare(buf.trim()).run();buf='';trigger=false}
 }
 assert.equal(buf.trim(),'');
}

// Test-only explicit fixture publisher, not an implementation, route, grant or
// authority. It copies only public-safe fields from an independently selected
// fictional private row. Public version is supplied separately, never inferred
// from private revision. Actual publisher identity/atomic pointer/cache/withdrawal
// semantics must be approved independently.
function fixtureExplicitPublisherSelection(selected,publicVersion){
 if(selected.state!=='private-draft'||selected.publicDisplay!==false||selected.liveCheckout!==false||
  selected.family!=='invitation'||selected.advertisedPriceDraftRecorded!==true)return null;
 const reference=selected.referenceAmountPaisa===selected.amountPaisa?null:selected.referenceAmountPaisa;
 return Object.freeze({contract:'public-invitation-offer/v1',state:'published',offerId:selected.id,version:publicVersion,
  currency:selected.currency,sellingAmountPaisa:selected.amountPaisa,referenceAmountPaisa:reference,
  hostingCalendarMonths:selected.initialHostingMonths,hostingStartBasis:selected.initialHostingStartBasis,
  advertisedTotalTaxInclusive:selected.advertisedTotalTaxInclusive});
}
const unavailable={state:'unavailable'};
const safeKeys=['state','offerId','version','currency','sellingAmountPaisa','referenceAmountPaisa','hostingCalendarMonths','hostingStartBasis','advertisedTotalTaxInclusive'].sort();
const held=o=>{assert.equal(o.state,'private-draft');assert.equal(o.publicDisplay,false);assert.equal(o.liveCheckout,false);assert.equal(o.taxTreatment,null);assert.equal(o.taxRateBasisPoints,null);};
test('actual private pricing revisions stay isolated from separately supplied fictional public pointer and snapshot',async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'pricing',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));
 t.after(()=>mf.dispose());const DB=await mf.getD1Database('DB','pricing');
 for(const filename of ['migrations/0001_auth.sql','optional-migrations/operator-native-totp/0001.sql','optional-migrations/native-pricing/0001.sql'])await ddl(DB,'workers/application/'+filename);
 const now=Date.now()-2000;
 await DB.prepare("INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt,twoFactorEnabled) VALUES(?,'Fixture','owner@example.test',1,?,?,1)").bind(owner,now,now).run();
 await DB.prepare("INSERT INTO session(id,expiresAt,token,createdAt,updatedAt,userId) VALUES('fixture-session',?,'fixture-cookie',?,?,?)").bind(new Date(now+300000).toISOString(),now,now,owner).run();
 await DB.prepare("INSERT INTO operator_native_subject(user_id,active) VALUES(?,1)").bind(owner).run();
 await DB.prepare("INSERT INTO twoFactor(id,secret,backupCodes,userId,verified) VALUES('fixture-factor','fixture-secret','[]',?,1)").bind(owner).run();
 const proof={subject:owner,sessionId:'fixture-session',issuedAt:Date.now()-1000,expiresAt:Date.now()+60_000};
 await DB.prepare("INSERT INTO operator_native_proof(session_id,user_id,epoch,challenge_digest,issued_ms,expires_ms) VALUES('fixture-session',?,1,?,?,?)").bind(owner,'f'.repeat(64),proof.issuedAt,proof.expiresAt).run();
 const env={DB,OPERATOR_PRICING_UI_ENABLED:'true',OPERATOR_TOTP_ENABLED:'true',OPERATOR_MFA_MODE:'native-owner',OPERATOR_TOTP_OWNER_ID:owner};
 const call=(body={},override={},proofOverride={})=>executeNativePricing({...env,...override},{...proof,...proofOverride},{action:'catalogue',...body});
 const grant=action=>DB.prepare("INSERT INTO operator_native_pricing_scopes(subject,action,granted_by,granted_at) VALUES(?,?,'fixture',?)").bind(owner,action,now).run();
 const revise=(body={})=>({action:'revise',offerId:'studio-pro',expectedRevision:1,operation:crypto.randomUUID(),reason:'market-review',amountPaisa:89900,storageBytes:100e9,photoCount:null,trialDays:null,...body});
 const count=async(table)=>Number((await DB.prepare('SELECT COUNT(*) AS n FROM '+table).first()).n);


 const v2={APP_ENV:'development',AUTH_LOCAL_DEV:'true',OPERATOR_PRICING_TERMS_DRAFT_ENABLED:'true',OPERATOR_PRICING_ADVERTISED_PRICE_DRAFT_ENABLED:'true'};
 const offerId='standard-invitation';
 const command=(extra={})=>revise({offerId,expectedRevision:1,amountPaisa:17239,storageBytes:null,photoCount:null,
  taxTreatment:null,taxRateBasisPoints:null,initialHostingMonths:12,renewalAmountPaisa:null,renewalMonths:null,
  referenceAmountPaisa:28613,advertisedTotalTaxInclusive:true,...extra});
 const history=async()=>{
  const r=await call({action:'history',offerId,beforeRevision:null},v2);assert.equal(r.status,200);
  const data=await r.json();assert.equal(data.checkoutEnabled,false);assert.equal(data.advertisedPriceDraftEnabled,true);return data.offers;
 };
 await ddl(DB,'workers/application/optional-migrations/native-pricing/0002_private_draft_terms.sql');
 await ddl(DB,'workers/application/optional-migrations/native-pricing/0003_private_draft_advertised_price.sql');
 await grant('pricing.read');await grant('pricing.edit');
 const baseline=await count('operator_native_price_versions');
 const seed=(await history())[0];held(seed);assert.equal(seed.revision,1);assert.equal(seed.advertisedPriceDraftRecorded,false);
 assert.deepEqual(project(seed,null),unavailable);
 assert.equal(fixtureExplicitPublisherSelection(seed,11),null);
 const first=command();const saved1=await call(first,v2);assert.equal(saved1.status,201);
 const private1=(await saved1.json()).offer;held(private1);assert.equal(private1.revision,2);
 assert.deepEqual((await history()),[private1,seed]);assert.equal(private1.amountPaisa,17239);assert.equal(private1.referenceAmountPaisa,28613);
 assert.equal(private1.advertisedTotalTaxInclusive,true);assert.equal(private1.initialHostingStartBasis,'first-successful-publication');
 // No publication is created by Save. Explicit separate fictional publisher
 // selection and independently supplied pointer are introduced by this fixture only.
 assert.deepEqual(project(private1,null),unavailable);
 let publicSnapshot=fixtureExplicitPublisherSelection(private1,11);
 let pointer=Object.freeze({state:'published',offerId,version:11});
 const frozen1=publicSnapshot,public1=project(publicSnapshot,pointer);assert.deepEqual(Object.keys(public1).sort(),safeKeys);
 assert.deepEqual(public1,{state:'available',offerId,version:11,currency:'INR',sellingAmountPaisa:17239,referenceAmountPaisa:28613,
  hostingCalendarMonths:12,hostingStartBasis:'first-successful-publication',advertisedTotalTaxInclusive:true});
 assert.equal(format(public1.sellingAmountPaisa),'₹172.39');assert.equal(format(public1.referenceAmountPaisa),'₹286.13');
 assert.notEqual(private1.revision,public1.version);assert.equal(Object.hasOwn(public1,'taxRateBasisPoints'),false);assert.equal(Object.hasOwn(public1,'liveCheckout'),false);
 const second=command({expectedRevision:2,amountPaisa:18347,referenceAmountPaisa:18347});
 const saved2=await call(second,v2);assert.equal(saved2.status,201);const private2=(await saved2.json()).offer;
 held(private2);assert.equal(private2.revision,3);assert.equal(private2.referenceAmountPaisa,private2.amountPaisa);
 const afterSave=await history();assert.deepEqual(afterSave,[private2,private1,seed]);
 assert.equal(publicSnapshot,frozen1);assert.equal(pointer.version,11);assert.deepEqual(project(publicSnapshot,pointer),public1);
 assert.deepEqual(project(private2,pointer),unavailable);
 // Merely constructing another snapshot cannot change the current pointer.
 const nextFixtureSnapshot=fixtureExplicitPublisherSelection(private2,12);
 assert.equal(nextFixtureSnapshot.referenceAmountPaisa,null);assert.deepEqual(project(nextFixtureSnapshot,pointer),unavailable);
 // Only explicit fixture swap, not any product publication.
 publicSnapshot=nextFixtureSnapshot;
 pointer=Object.freeze({state:'published',offerId,version:12});
 const public2=project(publicSnapshot,pointer);assert.deepEqual(Object.keys(public2).sort(),safeKeys);
 assert.deepEqual(public2,{...public1,version:12,sellingAmountPaisa:18347,referenceAmountPaisa:null});
 assert.equal(format(public2.sellingAmountPaisa),'₹183.47');assert.equal(format(public2.referenceAmountPaisa),null);
 assert.deepEqual(project(frozen1,pointer),unavailable);
 // Both actual private tax terms still unknown, no tax data or checkout claim
 // leaves projection. Invalid explicit fixture fragments never infer anything.
 for(const s of [{...publicSnapshot,referenceAmountPaisa:18347},{...publicSnapshot,sellingAmountPaisa:'18347'},
  {...publicSnapshot,advertisedTotalTaxInclusive:null},{...publicSnapshot,advertisedTotalTaxInclusive:false},
  {...publicSnapshot,taxRateBasisPoints:private2.taxRateBasisPoints},{...publicSnapshot,taxAmountPaisa:0},
  {...publicSnapshot,actorSubject:'fixture-private'},{...publicSnapshot,checkoutEnabled:true},
  {...publicSnapshot,hostingStartBasis:'purchase-date'}, {...publicSnapshot,version:private2.revision}])
  assert.deepEqual(project(s,pointer),unavailable);
 assert.deepEqual(project(publicSnapshot,{...pointer,offerId:'other-fixture'}),unavailable);
 assert.deepEqual(project(publicSnapshot,null),unavailable);
 assert.equal((await call(command({expectedRevision:3,referenceAmountPaisa:1}),v2)).status,400);
 assert.equal((await call(command({expectedRevision:2}),v2)).status,409);
 assert.equal(await count('operator_native_price_versions'),baseline+2);
 const replay=await call(second,v2);assert.equal(replay.status,200);assert.deepEqual(await replay.json(),{offer:private2,replayed:true});
 assert.deepEqual(project(publicSnapshot,pointer),public2);
 // Withdrawal even with same version denies the formerly current snapshot.
 pointer=Object.freeze({state:'withdrawn',offerId,version:12});
 assert.deepEqual(project(publicSnapshot,pointer),unavailable);assert.deepEqual(project(frozen1,pointer),unavailable);
 assert.deepEqual(await history(),afterSave);assert.equal(await count('operator_native_price_versions'),baseline+2);
 t.diagnostic('Actual native private D1 version producer and pure public projection; separate explicit fixture-only publisher, no real publisher or public route.');
});

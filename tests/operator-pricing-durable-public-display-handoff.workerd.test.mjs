import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {executeNativePricing} from '../workers/application/pricing/index.mjs';
import {formatPublicOfferAmountPaisa as format} from '../tools/rehearsal/public-invitation-offer-minor-units.mjs';
import {createLocalPublicOfferJournalStore as createPublicStore} from '../tools/rehearsal/public-invitation-offer-d1-journal.mjs';
import {renderCustomerInvitationOffer as render} from '../tools/rehearsal/customer-invitation-offer-display.mjs';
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


// Fixture-only explicit selection of a private revision into minimal scalar
// command terms. No actual publisher, authority, automatic handoff or route.
function explicitTerms(selected){
 assert.equal(selected.state,'private-draft');assert.equal(selected.publicDisplay,false);assert.equal(selected.liveCheckout,false);
 assert.equal(selected.family,'invitation');assert.equal(selected.advertisedPriceDraftRecorded,true);
 return {currency:selected.currency,sellingAmountPaisa:selected.amountPaisa,referenceAmountPaisa:selected.referenceAmountPaisa,
  hostingCalendarMonths:selected.initialHostingMonths,hostingStartBasis:selected.initialHostingStartBasis,advertisedTotalTaxInclusive:selected.advertisedTotalTaxInclusive};
}
// Existing display expects a pair; adapt ONLY the freshly read, already-safe
// same-row store projection in this fixture. Never use a cached pair/private row.
function pairFromCurrent(current){
 if(current.state!=='available')return [null,null];
 const {offerId,version,currency,sellingAmountPaisa,referenceAmountPaisa,hostingCalendarMonths,hostingStartBasis,advertisedTotalTaxInclusive}=current;
 const pointer={state:'published',offerId,version};
 return [{contract:'public-invitation-offer/v1',...pointer,currency,sellingAmountPaisa,referenceAmountPaisa,hostingCalendarMonths,hostingStartBasis,advertisedTotalTaxInclusive},pointer];
}
const display=current=>render(...pairFromCurrent(current));
const unavailable={state:'unavailable'};
const disabled=html=>{
 assert.match(html,/<p>Checkout isn’t enabled here yet\.<\/p><button type="button" disabled>Continue to checkout<\/button><\/section>$/);
 assert.equal((html.match(/<button\b/g)||[]).length,1);
 assert.doesNotMatch(html,/<(?:form|a|input|script)\b|\b(?:href|action|onclick)=/i);
};
const hidden=html=>{
 disabled(html);assert.match(html,/Invitation offer unavailable/);
 assert.doesNotMatch(html,/₹|<dl>|Reference price|Selling price|Hosting term|Tax included/);
};
const held=o=>{assert.equal(o.state,'private-draft');assert.equal(o.publicDisplay,false);assert.equal(o.liveCheckout,false);assert.equal(o.taxTreatment,null);assert.equal(o.taxRateBasisPoints,null);};
test('actual separate local D1 private draft and durable public journal handoff, current-only Customer display',async t=>{
 const worker=(name,database)=>({name,modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:database}});
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[worker('pricing','fictional-private-pricing'),worker('publicWriter','fictional-public-journal'),worker('publicReader','fictional-public-journal')]}));
 t.after(()=>mf.dispose());const DB=await mf.getD1Database('DB','pricing');
 const writerDB=await mf.getD1Database('DB','publicWriter'),readerDB=await mf.getD1Database('DB','publicReader');assert.notEqual(writerDB,readerDB);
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
 const publicGate={APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_PUBLIC_OFFER_JOURNAL_D1:'enabled'};
 const writer=createPublicStore({...publicGate,DB:writerDB}),reader=createPublicStore({...publicGate,DB:readerDB});
 assert.ok(writer&&reader);assert.notEqual(writer,reader);
 const offerId='standard-invitation';
 const command=(extra={})=>revise({offerId,expectedRevision:1,amountPaisa:17239,storageBytes:null,photoCount:null,
  taxTreatment:null,taxRateBasisPoints:null,initialHostingMonths:12,renewalAmountPaisa:null,renewalMonths:null,
  referenceAmountPaisa:28613,advertisedTotalTaxInclusive:true,...extra});
 const history=async()=>{
  const r=await call({action:'history',offerId,beforeRevision:null},v2);assert.equal(r.status,200);
  const data=await r.json();assert.equal(data.checkoutEnabled,false);return data.offers;
 };
 await ddl(DB,'workers/application/optional-migrations/native-pricing/0002_private_draft_terms.sql');
 await ddl(DB,'workers/application/optional-migrations/native-pricing/0003_private_draft_advertised_price.sql');
 await ddl(writerDB,'tools/rehearsal/migrations/public-invitation-offer-journal.local.sql');
 await grant('pricing.read');await grant('pricing.edit');
 const baseline=await count('operator_native_price_versions');
 const rows=async()=>((await readerDB.prepare('SELECT * FROM local_public_offer_journal WHERE offer_id=? ORDER BY version').bind(offerId).all()).results);
 // Private and public structures are separate actual disposable D1 databases.
 assert.equal((await DB.prepare("SELECT count(*) n FROM sqlite_master WHERE name='local_public_offer_journal'").first()).n,0);
 assert.equal((await readerDB.prepare("SELECT count(*) n FROM sqlite_master WHERE name='operator_native_price_versions'").first()).n,0);
 const seed=(await history())[0];held(seed);assert.equal(seed.advertisedPriceDraftRecorded,false);
 assert.deepEqual(await reader.readCurrent(offerId),unavailable);hidden(display(await reader.readCurrent(offerId)));
 const first=command(),saved1=await call(first,v2);assert.equal(saved1.status,201);const private1=(await saved1.json()).offer;held(private1);
 assert.equal(private1.revision,2);assert.deepEqual((await history()),[private1,seed]);assert.deepEqual(await rows(),[]);
 assert.deepEqual(await reader.readCurrent(offerId),unavailable);
 // Only this explicit test-only store command writes a durable public version.
 const publish1={action:'publish',expectedVersion:0,operationId:crypto.randomUUID(),terms:explicitTerms(private1)};
 assert.deepEqual(await writer.apply(offerId,publish1),{ok:true,receipt:{version:1,state:'published',replayed:false}});
 const public1=await reader.readCurrent(offerId),html1=display(public1),oldPair=pairFromCurrent(public1);
 assert.deepEqual(public1,{state:'available',offerId,version:1,...explicitTerms(private1)});assert.notEqual(public1.version,private1.revision);
 assert.equal(format(public1.sellingAmountPaisa),'₹172.39');assert.equal(format(public1.referenceAmountPaisa),'₹286.13');
 disabled(html1);assert.match(html1,/<dt>Reference price<\/dt><dd><s>₹286\.13<\/s><\/dd>/);assert.match(html1,/<dt>Selling price<\/dt><dd>₹172\.39<\/dd>/);
 assert.match(html1,/12 calendar months from first successful publication/);assert.match(html1,/<p>Tax included\.<\/p>/);
 const originalRows=await rows();assert.equal(originalRows.length,1);
 const second=command({expectedRevision:2,amountPaisa:18347,referenceAmountPaisa:18347}),saved2=await call(second,v2);
 assert.equal(saved2.status,201);const private2=(await saved2.json()).offer;held(private2);assert.equal(private2.revision,3);
 assert.equal(private2.referenceAmountPaisa,private2.amountPaisa);
 const privateHistory=[private2,private1,seed];assert.deepEqual(await history(),privateHistory);
 assert.deepEqual(await rows(),originalRows);
 assert.deepEqual(await reader.readCurrent(offerId),public1);assert.equal(display(await reader.readCurrent(offerId)),html1);
 const publish2={action:'publish',expectedVersion:1,operationId:crypto.randomUUID(),terms:explicitTerms(private2)};
 assert.equal(publish2.terms.referenceAmountPaisa,publish2.terms.sellingAmountPaisa);
 assert.deepEqual(await writer.apply(offerId,publish2),{ok:true,receipt:{version:2,state:'published',replayed:false}});
 const public2=await reader.readCurrent(offerId),html2=display(public2);
 assert.deepEqual(public2,{...public1,version:2,sellingAmountPaisa:18347,referenceAmountPaisa:null});
 assert.equal(format(public2.sellingAmountPaisa),'₹183.47');assert.equal(format(public2.referenceAmountPaisa),null);
 disabled(html2);assert.match(html2,/<dt>Selling price<\/dt><dd>₹183\.47<\/dd>/);assert.doesNotMatch(html2,/Reference price|<s>|₹172\.39|₹286\.13/);
 assert.deepEqual((await rows()).slice(0,1),originalRows);assert.equal((await rows()).length,2);
 assert.equal(render(oldPair[0],pairFromCurrent(public2)[1]),render(null,null));
 // Old exact receipt is not the current offer. No private or checkout fields leak.
 assert.deepEqual(await writer.apply(offerId,publish1),{ok:true,receipt:{version:1,state:'published',replayed:true}});
 assert.deepEqual(await reader.readCurrent(offerId),public2);assert.equal(display(await reader.readCurrent(offerId)),html2);
 assert.deepEqual(await writer.apply(offerId,{...publish2,operationId:crypto.randomUUID()}),{ok:false,error:'version_conflict'});
 assert.deepEqual(await writer.apply(offerId,{...publish2,terms:{...publish2.terms,referenceAmountPaisa:null}}),{ok:false,error:'operation_conflict'});
 for(const k of ['privateRevision','actor','operationId','fingerprint','taxRateBasisPoints','checkoutEnabled','liveCheckout'])assert.equal(Object.hasOwn(public2,k),false);
 assert.doesNotMatch(html2,/discount|saving|tax (?:rate|amount)|GST|%|provider|merchant|standard-invitation/i);
 const beforeWithdrawal=await rows(),withdraw={action:'withdraw',expectedVersion:2,operationId:crypto.randomUUID()};
 assert.deepEqual(await writer.apply(offerId,withdraw),{ok:true,receipt:{version:3,state:'withdrawn',replayed:false}});
 const tombstone=(await rows())[2];assert.equal(tombstone.state,'withdrawn');assert.equal(tombstone.version,3);
 assert.deepEqual((await rows()).slice(0,2),beforeWithdrawal);
 const cleared=await reader.readCurrent(offerId);assert.deepEqual(cleared,unavailable);hidden(display(cleared));
 const reOpenedReader=createPublicStore({...publicGate,DB:readerDB});hidden(display(await reOpenedReader.readCurrent(offerId)));
 assert.deepEqual(await writer.apply(offerId,publish2),{ok:true,receipt:{version:2,state:'published',replayed:true}});
 assert.deepEqual(await writer.apply(offerId,withdraw),{ok:true,receipt:{version:3,state:'withdrawn',replayed:true}});
 assert.deepEqual(await writer.apply(offerId,{...publish2,operationId:crypto.randomUUID()}),{ok:false,error:'version_conflict'});
 hidden(display(await reader.readCurrent(offerId)));
 assert.deepEqual(await history(),privateHistory);assert.equal(await count('operator_native_price_versions'),baseline+2);assert.equal((await rows()).length,3);
 t.diagnostic('Actual private and separate durable public local D1 fixtures; test-only explicit scalar publisher selection and display pair adapter, no actual authority or route.');
});

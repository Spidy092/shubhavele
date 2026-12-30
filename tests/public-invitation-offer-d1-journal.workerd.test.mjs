import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {createLocalPublicOfferJournalStore as create} from '../tools/rehearsal/public-invitation-offer-d1-journal.mjs';
import {formatPublicOfferAmountPaisa as format} from '../tools/rehearsal/public-invitation-offer-minor-units.mjs';

const offer='fixture-invitation',other='other-fixture';
const gate={APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_PUBLIC_OFFER_JOURNAL_D1:'enabled'};
const unavailable={state:'unavailable'};
const op=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const terms=()=>({currency:'INR',sellingAmountPaisa:17239,referenceAmountPaisa:28613,hostingCalendarMonths:12,
 hostingStartBasis:'first-successful-publication',advertisedTotalTaxInclusive:true});
const publish=(expectedVersion,n,patch={})=>({action:'publish',expectedVersion,operationId:op(n),terms:{...terms(),...patch}});
const withdraw=(expectedVersion,n)=>({action:'withdraw',expectedVersion,operationId:op(n)});
async function ddl(db){
 let buf='',trigger=false;
 for(const line of (await fs.readFile('tools/rehearsal/migrations/public-invitation-offer-journal.local.sql','utf8')).split(/\r?\n/)){
  if(!line.trim()||line.trim().startsWith('--'))continue;buf+=line+'\n';
  if(/CREATE TRIGGER/i.test(line))trigger=true;
  if((trigger&&/\bEND;\s*$/i.test(line))||(!trigger&&/;\s*$/.test(line))){await db.prepare(buf.trim()).run();buf='';trigger=false;}
 }
 assert.equal(buf.trim(),'');
}
test('actual disposable D1 public journal: independent bindings, atomic race, exact replay, withdrawal and immutable current read',async t=>{
 const worker=name=>({name,modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:'fictional-shared-public-journal'}});
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[worker('first'),worker('second')]}));t.after(()=>mf.dispose());
 const A=await mf.getD1Database('DB','first'),B=await mf.getD1Database('DB','second');
 assert.notEqual(A,B);
 for(const flags of [{},{...gate,APP_ENV:'production'},{...gate,AUTH_LOCAL_DEV:'false'},{...gate,TEST_PUBLIC_OFFER_JOURNAL_D1:'off'}])assert.equal(create({...flags,DB:A}),null);
 assert.equal(create({...gate,DB:null}),null);
 const envA={...gate,DB:A},envB={...gate,DB:B};
 const a=create(envA),b=create(envB);assert.ok(a&&b);assert.notEqual(a,b);
 assert.deepEqual(await a.apply(offer,publish(0,1)),{ok:false,error:'unavailable'});
 assert.deepEqual(await b.readCurrent(offer),unavailable);
 await ddl(A);
 const rows=async(db=A)=>(await db.prepare('SELECT * FROM local_public_offer_journal WHERE offer_id=? ORDER BY version').bind(offer).all()).results;
 const expectError=async(store,id,command,error)=>assert.deepEqual(await store.apply(id,command),{ok:false,error});
 assert.deepEqual(await a.readCurrent(offer),unavailable);assert.deepEqual(await b.readCurrent(offer),unavailable);assert.deepEqual(await rows(),[]);
 await expectError(a,offer,withdraw(0,1),'not_published');
 await expectError(a,'Bad offer',publish(0,1),'invalid_offer');
 const invalid=[{sellingAmountPaisa:0},{sellingAmountPaisa:'17239'},{referenceAmountPaisa:1},{referenceAmountPaisa:-1},
  {currency:'USD'},{hostingCalendarMonths:365},{hostingStartBasis:'payment-confirmation'},{advertisedTotalTaxInclusive:null},
  {taxRateBasisPoints:null},{privateRevision:1},{actor:'private'},{checkoutEnabled:true}];
 for(const patch of invalid)await expectError(a,offer,publish(0,1,patch),'invalid_terms');
 await expectError(a,offer,{...publish(0,1),approved:true},'invalid_command');
 let trapCount=0;const trap=()=>{trapCount++;throw Error('unexpected evaluation');};const handler={get:trap,getPrototypeOf:trap,ownKeys:trap,getOwnPropertyDescriptor:trap};
 await expectError(a,offer,new Proxy(publish(0,1),handler),'invalid_command');
 await expectError(a,offer,{...publish(0,1),terms:new Proxy(terms(),handler)},'invalid_terms');
 assert.equal(trapCount,0);assert.deepEqual(await rows(),[]);
 const first=publish(0,2),firstResult=await a.apply(offer,first);
 assert.deepEqual(firstResult,{ok:true,receipt:{version:1,state:'published',replayed:false}});
 const v1=await b.readCurrent(offer);assert.deepEqual(v1,{state:'available',offerId:offer,version:1,...terms()});
 assert.equal(format(v1.sellingAmountPaisa),'₹172.39');assert.equal(format(v1.referenceAmountPaisa),'₹286.13');
 assert.deepEqual(await b.apply(offer,first),{ok:true,receipt:{version:1,state:'published',replayed:true}});
 assert.deepEqual(await a.apply(other,first),{ok:true,receipt:{version:1,state:'published',replayed:false}});
 assert.equal((await b.readCurrent(other)).offerId,other);assert.deepEqual(await rows(),await rows(B));assert.equal((await rows()).length,1);
 await expectError(b,offer,publish(0,2,{referenceAmountPaisa:28614}),'operation_conflict');
 await expectError(a,offer,publish(0,3),'version_conflict');
 // Same expected current version, separate bindings. One durable successor.
 const candidates=[publish(1,4,{sellingAmountPaisa:18347,referenceAmountPaisa:18347}),publish(1,5,{sellingAmountPaisa:19579,referenceAmountPaisa:19579})];
 const race=await Promise.all([a.apply(offer,candidates[0]),b.apply(offer,candidates[1])]);
 assert.equal(race.filter(x=>x.ok).length,1);assert.deepEqual(race.find(x=>!x.ok),{ok:false,error:'version_conflict'});
 const winner=candidates[race.findIndex(x=>x.ok)],v2=await a.readCurrent(offer);
 assert.deepEqual(v2,await b.readCurrent(offer));assert.equal(v2.version,2);assert.equal(v2.referenceAmountPaisa,null);
 assert.equal(v2.sellingAmountPaisa,winner.terms.sellingAmountPaisa);assert.equal(format(v2.sellingAmountPaisa),winner.terms.sellingAmountPaisa===18347?'₹183.47':'₹195.79');assert.equal(format(v2.referenceAmountPaisa),null);
 assert.deepEqual(await b.apply(offer,winner),{ok:true,receipt:{version:2,state:'published',replayed:true}});
 await expectError(b,offer,{...winner,terms:{...winner.terms,referenceAmountPaisa:null}},'operation_conflict');
 assert.deepEqual(await a.apply(offer,first),{ok:true,receipt:{version:1,state:'published',replayed:true}});
 assert.deepEqual(await b.readCurrent(offer),v2);assert.equal((await rows()).length,2);
 // Re-open independently and read primary latest; no cached matching old pair.
 const reopened=create({...gate,DB:B});assert.deepEqual(await reopened.readCurrent(offer),v2);
 const removal=withdraw(2,6);assert.deepEqual(await reopened.apply(offer,removal),{ok:true,receipt:{version:3,state:'withdrawn',replayed:false}});
 assert.deepEqual(await a.readCurrent(offer),unavailable);assert.deepEqual(await b.readCurrent(offer),unavailable);
 const tombstone=(await rows())[2];assert.equal(tombstone.version,3);assert.equal(tombstone.state,'withdrawn');
 for(const k of ['currency','selling_amount_paisa','reference_amount_paisa','hosting_calendar_months','hosting_start_basis','advertised_total_tax_inclusive'])assert.equal(tombstone[k],null);
 assert.deepEqual(await a.apply(offer,removal),{ok:true,receipt:{version:3,state:'withdrawn',replayed:true}});
 assert.deepEqual(await b.apply(offer,first),{ok:true,receipt:{version:1,state:'published',replayed:true}});
 assert.deepEqual(await a.readCurrent(offer),unavailable);
 await expectError(a,offer,withdraw(3,7),'not_published');await expectError(b,offer,publish(2,7),'version_conflict');
 await assert.rejects(A.prepare("INSERT INTO local_public_offer_journal(offer_id,version,state,operation_id,fingerprint) VALUES(?,4,'withdrawn',?,?)").bind(offer,op(7),JSON.stringify(['withdraw',3])).run(),/successor/i);
 const beforeRepublish=await rows();
 assert.deepEqual(await a.apply(offer,publish(3,8,{sellingAmountPaisa:20591,referenceAmountPaisa:null})),{ok:true,receipt:{version:4,state:'published',replayed:false}});
 const current=await reopened.readCurrent(offer);assert.equal(current.version,4);assert.equal(current.referenceAmountPaisa,null);assert.equal(format(current.sellingAmountPaisa),'₹205.91');
 assert.deepEqual((await rows()).slice(0,3),beforeRepublish);assert.deepEqual(await rows(),await rows(B));
 await assert.rejects(A.prepare('UPDATE local_public_offer_journal SET selling_amount_paisa=1 WHERE offer_id=? AND version=1').bind(offer).run(),/immutable/i);
 await assert.rejects(B.prepare('DELETE FROM local_public_offer_journal WHERE offer_id=? AND version=1').bind(offer).run(),/immutable/i);
 await assert.rejects(A.prepare("INSERT INTO local_public_offer_journal(offer_id,version,state,operation_id,fingerprint) VALUES(?,6,'withdrawn',?,'[]')").bind(offer,op(9)).run(),/successor/i);
 const direct="INSERT INTO local_public_offer_journal(offer_id,version,state,operation_id,fingerprint,currency,selling_amount_paisa,reference_amount_paisa,hosting_calendar_months,hosting_start_basis,advertised_total_tax_inclusive) VALUES(?,5,'published',?,?,'INR',100,?,12,'first-successful-publication',1)";
 await assert.rejects(A.prepare(direct).bind(offer,op(9),JSON.stringify(['publish',4,'INR',100,99,12,'first-successful-publication',true]),99).run(),/CHECK/i);
 // Valid-looking scalar columns cannot disagree with the durable raw fingerprint.
 await assert.rejects(A.prepare(direct).bind(offer,op(9),JSON.stringify(['publish',4,'INR',100,102,12,'first-successful-publication',true]),101).run(),/CHECK/i);
 const immutablePrevious=await rows();
 const validFingerprint=JSON.stringify(['publish',4,'INR',100,101,12,'first-successful-publication',true]);
 // Conflict policies must not replace or ignore an already recorded operation.
 for(const conflict of ['OR REPLACE','OR IGNORE']){
  const duplicate=direct.replace('INSERT INTO','INSERT '+conflict+' INTO');
  await assert.rejects(A.prepare(duplicate).bind(offer,op(2),validFingerprint,101).run(),/successor/i);
  assert.deepEqual(await rows(),immutablePrevious);
 }
 for(const bad of ['00000000-0000-5000-8000-000000000009','00000000-0000-4000-7000-000000000009','00000000-0000-4000-8000-00000000000A'])
  await assert.rejects(A.prepare(direct).bind(offer,bad,validFingerprint,101).run(),/CHECK/i);
 assert.deepEqual(await rows(),immutablePrevious);
 assert.equal((await rows()).length,4);
 for(const k of ['operation_id','fingerprint','actor','privateRevision','taxRateBasisPoints','checkoutEnabled'])assert.equal(Object.hasOwn(current,k),false);
 envA.TEST_PUBLIC_OFFER_JOURNAL_D1='off';assert.deepEqual(await a.apply(offer,publish(4,9)),{ok:false,error:'unavailable'});assert.deepEqual(await a.readCurrent(offer),unavailable);
 assert.equal((await rows()).length,4);assert.deepEqual(await b.readCurrent(offer),current);
 t.diagnostic('Actual shared disposable D1 through two independent bindings; no real publisher, route, configuration, provider or checkout.');
});

test('read-only native reconciliation of unknown ACK distinguishes exact current and historical operations without retry writes',async t=>{
 const worker=name=>({name,modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response(null,{status:404})}}',d1Databases:{DB:'fictional-reconciliation-public'}});
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[worker('writer'),worker('reader')]}));t.after(()=>mf.dispose());
 const A=await mf.getD1Database('DB','writer'),B=await mf.getD1Database('DB','reader');assert.notEqual(A,B);
 const writer=create({...gate,DB:A}),reader=create({...gate,DB:B});assert.ok(writer&&reader);
 const noResult={status:'unavailable'},absent={status:'not-recorded'},conflict=reason=>({status:'conflict',reason});
 const recorded=(version,state,current)=>({status:'recorded',receipt:{version,state,replayed:true},current});
 const rows=async()=>(await B.prepare('SELECT * FROM local_public_offer_journal ORDER BY offer_id,version').all()).results;
 const check=async(store,id,command,expected)=>{
  const before=await rows();assert.deepEqual(await store.reconcile(id,command),expected);assert.deepEqual(await rows(),before);
 };
 const first=publish(0,101,{sellingAmountPaisa:18037,referenceAmountPaisa:18037});
 assert.deepEqual(await reader.reconcile(offer,first),noResult); // no schema
 await ddl(A);
 // The actual native batch can fail before any mutation, or commit before
 // its caller loses the ACK. Deliberately distinguish those observations.
 let beforeAttempts=0,afterAttempts=0;
 const beforeFault=create({...gate,DB:{prepare:A.prepare.bind(A),withSession:A.withSession.bind(A),async batch(){
  beforeAttempts++;throw Error('fictional transport failed before native write');
 }}});
 const afterFault=create({...gate,DB:{prepare:A.prepare.bind(A),withSession:A.withSession.bind(A),async batch(statements){
  afterAttempts++;const result=await A.batch(statements);assert.equal(result[0].results.length,1);
  throw Error('fictional native write committed but its acknowledgement was lost');
 }}});
 const uncertain={ok:false,error:'unavailable'};
 assert.deepEqual(await beforeFault.apply(offer,first),uncertain);assert.equal(beforeAttempts,1);assert.deepEqual(await rows(),[]);
 await check(reader,offer,first,absent);
 await check(reader,offer,withdraw(0,102),conflict('not_published'));
 assert.deepEqual(await afterFault.apply(offer,first),uncertain);assert.equal(afterAttempts,1);assert.equal((await rows()).length,1);
 await check(reader,offer,first,recorded(1,'published',true));
 // Reopened independent primary reader; require first-primary and exactly two
 // SELECT statements inside one actual native batch, never a write/fallback.
 const calls=[],fallback=()=>{calls.push('fallback');throw Error('unexpected fallback')};
 const primaryReader=create({...gate,DB:{prepare:fallback,batch:fallback,withSession(mode){
  calls.push(mode);const session=B.withSession(mode);return {prepare(sql){assert.match(sql,/^SELECT /);calls.push('select');return session.prepare(sql)},batch(statements){assert.equal(statements.length,2);calls.push('batch');return session.batch(statements)}};
 }}});
 await check(primaryReader,offer,first,recorded(1,'published',true));
 assert.deepEqual(calls,['first-primary','select','select','batch']);
 const brokenPrimary=create({...gate,DB:{prepare:fallback,batch:fallback,withSession(mode){calls.push(mode);throw Error('fictional primary unreadable')}}});
 await check(brokenPrimary,offer,first,noResult);assert.equal(calls.at(-1),'first-primary');assert.ok(!calls.includes('fallback'));
 const noPrimary=create({...gate,DB:{prepare:fallback,batch:fallback}});
 await check(noPrimary,offer,first,noResult);assert.ok(!calls.includes('fallback'));
 const changedGate={...gate,DB:B};const gated=create(changedGate);changedGate.TEST_PUBLIC_OFFER_JOURNAL_D1='off';
 await check(gated,offer,first,noResult);
 const inconsistentRow=(await rows())[0];
 const inconsistent=create({...gate,DB:{prepare:fallback,batch:fallback,withSession(){
  const statement={bind(){return statement}};
  return {prepare(){return statement},async batch(){return [{success:true,results:[inconsistentRow]},{success:true,results:[]}]}};
 }}});
 await check(inconsistent,offer,first,noResult);assert.ok(!calls.includes('fallback'));
 await check(reader,'bad offer',first,noResult);
 await check(reader,offer,{...first,approved:true},noResult);
 await check(reader,offer,publish(0,101,{sellingAmountPaisa:18037,referenceAmountPaisa:null}),conflict('operation_conflict'));
 await check(reader,other,first,absent); // scope is exact offer, not global operation
 const beforeSecond=publish(1,103,{sellingAmountPaisa:19001});
 assert.deepEqual(await beforeFault.apply(offer,beforeSecond),uncertain);assert.equal(beforeAttempts,2);
 await check(reader,offer,beforeSecond,absent);
 const second=publish(1,104,{sellingAmountPaisa:19002});
 assert.deepEqual(await writer.apply(offer,second),{ok:true,receipt:{version:2,state:'published',replayed:false}});
 await check(reader,offer,beforeSecond,conflict('version_conflict'));
 await check(reader,offer,first,recorded(1,'published',false));
 await check(reader,offer,second,recorded(2,'published',true));
 const removal=withdraw(2,105);
 assert.deepEqual(await afterFault.apply(offer,removal),uncertain);assert.equal(afterAttempts,2);
 await check(reader,offer,removal,recorded(3,'withdrawn',true));
 await check(reader,offer,second,recorded(2,'published',false));
 assert.deepEqual(await reader.readCurrent(offer),unavailable);
 await check(reader,offer,withdraw(3,106),conflict('not_published'));
 const fourth=publish(3,107,{sellingAmountPaisa:20592,referenceAmountPaisa:null});
 await check(reader,offer,fourth,absent);
 assert.deepEqual(await writer.apply(offer,fourth),{ok:true,receipt:{version:4,state:'published',replayed:false}});
 await check(reader,offer,removal,recorded(3,'withdrawn',false));
 await check(reader,offer,first,recorded(1,'published',false));
 await check(reader,offer,fourth,recorded(4,'published',true));
 assert.equal((await reader.readCurrent(offer)).version,4);
 assert.equal((await rows()).length,4);
 t.diagnostic('Actual native public D1 before/after lost ACK; exact current/historical receipt, raw fingerprint conflict, absent current CAS, stale and withdrawal reconciliation. Every read leaves immutable rows unchanged; no fallback, private authority or real publication.');
});

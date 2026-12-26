import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readEventRegistrationQuote,reserveEventRegistration} from '../workers/application/event-registration.mjs';

// Disposable fictional D1 data boundary only. No real attendee identity,
// owner grant, registration checkout, payment, admission, provider or egress.
const migrations=['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql'];
const simple=s=>s.replace(/^\s*--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean);
const annotated=s=>s.split(/^-- @statement\s*$/m).slice(1).map(x=>x.replace(/^\s*--.*$/gm,'').trim()).filter(Boolean);
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const owner='fictional-organizer',site=id(1),event='fictional-event';
const scope=(attendee='fictional-attendee',eventKey=event)=>({ownerId:owner,invitationId:site,eventKey,attendeeScope:attendee});
const policy=(overrides={})=>({enabled:true,revision:1,recordedAt:1,observedAt:Date.now(),currency:'INR',precision:2,minTicketMinor:1,maxTicketMinor:100000,maxFeeMinor:10000,maxCapacity:10,maxQuantity:5,maxReservationTtlMs:120000,...overrides});
const run=(db,q,...a)=>db.prepare(q).bind(...a).run();
const first=(db,q,...a)=>db.prepare(q).bind(...a).first();
const all=async(db,q,...a)=>(await db.prepare(q).bind(...a).all()).results;
const count=async(db,table)=>(await first(db,'SELECT count(*) n FROM '+table)).n;
const withLocal={localEnabled:true};
const err=(status,code)=>e=>e?.status===status&&e?.code===code;
const input=(s=scope(),q=1,p=policy())=>({scope:s,policy:p,quantity:q});
const request=(s,q,p,quote,key)=>({...input(s,q,p),offerRevision:quote.offerRevision,quoteRef:quote.quoteRef,intentId:key});
const quoteFor=(db,s=scope(),q=1,p=policy())=>readEventRegistrationQuote(db,input(s,q,p),withLocal);
async function offer(db,{eventKey=event,revision=1,enabled=1,ticket=1234,fee=11,payer='attendee',basis='per_ticket',capacity=2,limit=2,ttl=60000}={}){
 await run(db,`INSERT INTO event_registration_offer_versions VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,site,owner,eventKey,revision,enabled,'INR',2,ticket,fee,payer,basis,capacity,limit,ttl);
}
test('fictional separate event registration quote, atomic seat hold, exact replay, expiry and no admission',{timeout:120000},async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'reg-fixture',modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',compatibilityDate:'2026-12-10',d1Databases:{DB:'registration'},outboundService:'denied'},{name:'denied',modules:true,script:'export default {fetch(){throw new Error("fixture egress denied")}}',compatibilityDate:'2026-12-10'}]}));t.after(()=>mf.dispose());
 const db=await mf.getD1Database('DB','reg-fixture');
 for(const path of migrations)await db.batch(simple(await fs.readFile('workers/application/migrations/'+path,'utf8')).map(x=>db.prepare(x)));
 await db.batch(annotated(await fs.readFile('workers/application/optional-migrations/event-registration/0001.sql','utf8')).map(x=>db.prepare(x)));
 const at=Date.now();await run(db,'INSERT INTO invitations(id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',site,owner,'fictional-public-id','naadu','{}',at,at);
 await assert.rejects(readEventRegistrationQuote(db,input()),err(503,'registration_unavailable'));
 await assert.rejects(quoteFor(db),err(503,'registration_unavailable'));
 await offer(db);
 for(const p of [policy({enabled:false}),policy({currency:null}),policy({precision:0}),policy({maxCapacity:1}),policy({maxReservationTtlMs:10}),policy({maxFeeMinor:0}),policy({recordedAt:Date.now()+100000})])
  await assert.rejects(quoteFor(db,scope(),1,p),err(503,'registration_unavailable'));
 await assert.rejects(quoteFor(db,{...scope(),ownerId:'fictional-foreign'}),err(404,'registration_not_found'));
 await assert.rejects(quoteFor(db,scope(),3),err(400,'registration_quantity_unavailable'));
 const p=policy(),a=scope(),b=scope('fictional-other'),q=await quoteFor(db,a,2,p);
 assert.deepEqual({...q,quoteRef:''},{offerRevision:1,quoteRef:'',quantity:2,currency:'INR',precision:2,ticketSubtotalMinor:2468,feeTotalMinor:22,feePayer:'attendee',feeBasis:'per_ticket',guestPayableMinor:2490,reservationTtlMs:60000,admission:false});
 assert.equal((await quoteFor(db,a,2,policy())).quoteRef,q.quoteRef);
 await assert.rejects(reserveEventRegistration(db,{...request(a,2,p,q,id(10)),amountMinor:1},withLocal),err(400,'invalid_registration_request'));
 await assert.rejects(reserveEventRegistration(db,{...request(a,2,p,q,id(10)),quoteRef:'0'.repeat(64)},withLocal),err(409,'registration_quote_changed'));
 assert.equal(await count(db,'event_registration_reservations'),0);
 const qa=await quoteFor(db,a,2,p),qb=await quoteFor(db,b,2,p);
 const claims=[request(a,2,p,qa,id(11)),request(b,2,p,qb,id(12))];
 const results=await Promise.allSettled(claims.map(c=>reserveEventRegistration(db,c,withLocal)));
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 const win=results.findIndex(r=>r.status==='fulfilled'),lost=results[1-win];
 assert.ok(err(409,'registration_capacity_unavailable')(lost.reason));
 const r=results[win].value;assert.equal(r.state,'held');assert.equal(r.admission,false);assert.equal(r.replayed,false);assert.equal(r.expiresAt-r.createdAt,60000);
 assert.deepEqual(await reserveEventRegistration(db,claims[win],withLocal),{...r,replayed:true});
 await assert.rejects(reserveEventRegistration(db,{...claims[win],quantity:1},withLocal),err(409,'registration_intent_conflict'));
 assert.equal(await count(db,'event_registration_reservations'),1);
 await offer(db,{revision:2,fee:17,payer:'organizer',basis:'per_registration',capacity:3,limit:2});
 const newQuote=await quoteFor(db,scope('fictional-next'),2,p);
 assert.equal(newQuote.feeTotalMinor,17);assert.equal(newQuote.guestPayableMinor,2468);assert.equal(newQuote.admission,false);
 await assert.rejects(reserveEventRegistration(db,claims[1-win],withLocal),err(409,'registration_quote_changed'));
 await assert.rejects(reserveEventRegistration(db,request(scope('fictional-next'),2,p,newQuote,id(13)),withLocal),err(409,'registration_capacity_unavailable'));
 const next=scope('fictional-next'),single=await quoteFor(db,next,1,p);
 assert.equal((await reserveEventRegistration(db,request(next,1,p,single,id(14)),withLocal)).guestPayableMinor,1234);
 assert.equal(await count(db,'event_registration_reservations'),2);
 // Pre-record one expired synthetic hold rather than wait on a wall-clock boundary.
 const expiredScope=scope('fictional-expired','fictional-expiry');await offer(db,{eventKey:expiredScope.eventKey,capacity:1,limit:1});
 const eq=await quoteFor(db,expiredScope,1,p);
 await run(db,'INSERT INTO event_registration_reservations VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',id(99),site,owner,expiredScope.eventKey,expiredScope.attendeeScope,id(20),1,eq.quoteRef,1,'INR',2,1234,11,'attendee','per_ticket',1245,at-10000,at-1);
 const historical=await reserveEventRegistration(db,request(expiredScope,1,p,eq,id(20)),withLocal);
 assert.equal(historical.state,'expired');assert.equal(historical.replayed,true);assert.equal(historical.admission,false);
 const fresh=scope('fictional-new-hold',expiredScope.eventKey),freshQ=await quoteFor(db,fresh,1,p);
 assert.equal((await reserveEventRegistration(db,request(fresh,1,p,freshQ,id(21)),withLocal)).state,'held');
 // No cross-domain write: baseline free RSVP is a separately optional schema.
 for(const table of ['revisions','payment_orders','payment_captures','entitlements','publication_jobs','publication_live','preview_grants','media'])assert.equal(await count(db,table),0,table);
 assert.equal(await count(db,'invitations'),1);
 assert.equal(await count(db,'event_registration_reservations'),4);
 assert.deepEqual(await all(db,'PRAGMA foreign_key_check'),[]);
 assert.equal(await first(db,"SELECT name FROM sqlite_schema WHERE name LIKE 'rsvp_%' LIMIT 1"),null);
 await assert.rejects(run(db,'UPDATE event_registration_reservations SET quantity=1 WHERE reservation_id=?',r.reservationId),/immutable registration reservation/);
});

// REQ-104: isolated synthetic accounting *read* projection.
// All attribution, verification and viewer objects come from trusted fixture
// adapters, NOT a checkout POST body, client role, provider signature or cookie.
// No real invoice, transaction, entitlement, custody, reversal or tax calculation.
const keys=(o,k)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const fixtureId=v=>typeof v==='string'&&v.length<=96&&/^fixture-[a-z0-9][a-z0-9-]*$/.test(v)&&!/[\s]/.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0;
const amount=v=>Number.isSafeInteger(v)&&v>0;
const quoteKeys=['kind','purchase','payer','offer','amountPaisa','currency'];
const captureKeys=['kind','receipt','capture','purchase','amountPaisa','currency','verifiedAt','verified'];
const viewerKeys=['kind','payer','permission','active','validUntil'];
const invisible=()=>({status:'unavailable'});
const omitted=()=>({status:'not-recorded'});
const recorded=()=>({status:'recorded'});
const quoteOK=q=>keys(q,quoteKeys)&&q.kind==='synthetic-verified-purchase-attribution'&&[q.purchase,q.payer,q.offer].every(fixtureId)&&amount(q.amountPaisa)&&q.currency==='INR';
const captureOK=c=>keys(c,captureKeys)&&c.kind==='synthetic-verified-capture'&&[c.receipt,c.capture,c.purchase].every(fixtureId)&&amount(c.amountPaisa)&&c.currency==='INR'&&time(c.verifiedAt)&&c.verified===true;
const viewerOK=(a,n)=>time(n)&&keys(a,viewerKeys)&&a.kind==='synthetic-authoritative-billing-session'&&fixtureId(a.payer)&&a.permission==='own-receipts:read'&&a.active===true&&time(a.validUntil)&&a.validUntil>n;

const ddl=`
CREATE TABLE payer_fixture_purchase(
 purchase TEXT PRIMARY KEY NOT NULL, payer TEXT NOT NULL, offer TEXT NOT NULL,
 amount_paisa INTEGER NOT NULL CHECK(amount_paisa>0), currency TEXT NOT NULL CHECK(currency='INR')
) STRICT;
CREATE TABLE payer_fixture_receipt(
 receipt TEXT PRIMARY KEY NOT NULL, capture TEXT UNIQUE NOT NULL,
 purchase TEXT NOT NULL REFERENCES payer_fixture_purchase(purchase),
 amount_paisa INTEGER NOT NULL CHECK(amount_paisa>0), currency TEXT NOT NULL CHECK(currency='INR'),
 verified_at INTEGER NOT NULL CHECK(verified_at>=0)
) STRICT;
CREATE INDEX payer_fixture_receipt_by_purchase ON payer_fixture_receipt(purchase,receipt);`;
const projection=`SELECT r.receipt,r.purchase,p.offer,r.amount_paisa,r.currency,r.verified_at
 FROM payer_fixture_receipt r JOIN payer_fixture_purchase p ON p.purchase=r.purchase`;
// A strict, explicit allowlist used for both read surfaces. Internal capture IDs,
// payer/workspace ids, margin, costs, metadata, raw payment response, access URLs
// and session information cannot pass through a spread or generic serialization.
const facts=r=>({kind:'synthetic-confirmed-receipt-facts',receipt:r.receipt,purchase:r.purchase,offer:r.offer,amountPaisa:r.amount_paisa,currency:r.currency,verifiedAt:r.verified_at});

export function createPayerReceiptPreflight(db){
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
 db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000');
 tx(()=>{
  const marker=0x53485052; // SHPR, private synthetic payer receipts
  const appId=db.prepare('PRAGMA application_id').get().application_id;
  const objects=db.prepare("SELECT type,name FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all();
  if(appId===0&&objects.length===0){db.exec('PRAGMA application_id='+marker);db.exec(ddl);}
  else if(appId!==marker||objects.length!==3||objects.some((r,i)=>r.type!==(i===2?'index':'table')||r.name!==['payer_fixture_purchase','payer_fixture_receipt','payer_fixture_receipt_by_purchase'][i]))throw new Error('not-an-isolated-payer-rehearsal');
 });
 return Object.freeze({
  // The verified attribution adapter pins the billing principal *before* any
  // corresponding capture. The same purchase cannot change its payer or quote.
  pin(q){
   if(!quoteOK(q))return omitted();
   return tx(()=>{
    const row=db.prepare('SELECT payer,offer,amount_paisa,currency FROM payer_fixture_purchase WHERE purchase=?').get(q.purchase);
    if(row)return row.payer===q.payer&&row.offer===q.offer&&row.amount_paisa===q.amountPaisa&&row.currency===q.currency?recorded():omitted();
    db.prepare('INSERT INTO payer_fixture_purchase VALUES(?,?,?,?,?)').run(q.purchase,q.payer,q.offer,q.amountPaisa,q.currency);
    return recorded();
   });
  },
  // Stored facts acknowledge a verified fixture capture, not that an invoice
  // was issued or that the payment grants the site. A *distinct* capture always
  // has its own receipt; no reconciliation or entitlement action is implicit.
  confirm(c,now){
   if(!captureOK(c)||!time(now)||c.verifiedAt>now)return omitted();
   return tx(()=>{
    const pin=db.prepare('SELECT amount_paisa,currency FROM payer_fixture_purchase WHERE purchase=?').get(c.purchase);
    if(!pin||pin.amount_paisa!==c.amountPaisa||pin.currency!==c.currency)return omitted();
    const prior=db.prepare('SELECT * FROM payer_fixture_receipt WHERE receipt=? OR capture=?').all(c.receipt,c.capture);
    if(prior.length){
     const r=prior[0];return prior.length===1&&r.receipt===c.receipt&&r.capture===c.capture&&r.purchase===c.purchase&&r.amount_paisa===c.amountPaisa&&r.currency===c.currency&&r.verified_at===c.verifiedAt?recorded():omitted();
    }
    db.prepare('INSERT INTO payer_fixture_receipt VALUES(?,?,?,?,?,?)').run(c.receipt,c.capture,c.purchase,c.amountPaisa,c.currency,c.verifiedAt);
    return recorded();
   });
  },
  read(a,receipt,now){
   if(!viewerOK(a,now)||!fixtureId(receipt))return invisible();
   const row=db.prepare(projection+' WHERE r.receipt=? AND p.payer=? AND r.verified_at<=?').get(receipt,a.payer,now);
   return row?{status:'available',facts:facts(row)}:invisible();
  },
  // Explicitly scoped to a known purchase by its original payer. Bound page
  // size (technical adapter limit only) and strict keyset cursor; no full scan,
  // invoice aggregate, platform wholesale cost or cross-tenant count is exposed.
  list(a,purchase,now,options){
   if(!options||typeof options!=='object'||Array.isArray(options)||
    !Object.keys(options).every(k=>k==='limit'||k==='after'))return invisible();
   const {limit,after}=options;
   if(!viewerOK(a,now)||!fixtureId(purchase)||!Number.isSafeInteger(limit)||limit<1||limit>100||
     (after!==undefined&&!fixtureId(after)))return invisible();
   // Check the immutable purchase payer even for zero captures. The receipt
   // query also enforces it directly. Unknown and unauthorized look identical.
   const owns=db.prepare('SELECT 1 FROM payer_fixture_purchase WHERE purchase=? AND payer=?').get(purchase,a.payer);
   if(!owns)return invisible();
   const rows=db.prepare(projection+' WHERE r.purchase=? AND p.payer=? AND r.receipt>? AND r.verified_at<=? ORDER BY r.receipt LIMIT ?').all(purchase,a.payer,after??'',now,limit+1);
   const visible=rows.slice(0,limit).map(facts);
   return {status:'available',facts:visible,next:rows.length>limit?visible.at(-1).receipt:null};
  },
 });
}

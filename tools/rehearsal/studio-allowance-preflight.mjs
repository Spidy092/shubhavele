// DEV-15 / REQ-123: isolated synthetic plan and allowance rehearsal.
// Never import into checkout, provider, product authorization or publication.
// Inputs tagged "synthetic" must come from trusted test adapters, not HTTP bodies.
const shape=(o,ks)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
const id=v=>typeof v==='string'&&v.length<=96&&/^fixture-[a-z0-9][a-z0-9-]*$/.test(v)&&!/\s/.test(v);
const nonnegative=v=>Number.isSafeInteger(v)&&v>=0,positive=v=>nonnegative(v)&&v>0;
const no=()=>({status:'not-applied'}),hidden=()=>({status:'unavailable'}),ok=()=>({status:'recorded'});
const policyFields=['kind','version','enabled','cadence','units','expiry','renewal','release','retry','reversal'];
const quoteFields=['kind','quote','policy','studio','payer','amountPaisa','currency','startsAt','endsAt','validUntil','allowances'];
const confirmationFields=['kind','receipt','quote','payer','amountPaisa','currency','verifiedAt','verified'];
const actorFields=['kind','studio','principal','permission','active','validUntil'];
const operationFields=['verb','request','quote','reservation','unit','target','quantity','expectedRevision'];
const approvalFields=['kind','request','quote','studio','reservation','unit','target','quantity','approved','validUntil'];
const policyOK=p=>shape(p,policyFields)&&p.kind==='synthetic-reviewed-studio-policy'&&id(p.version)&&typeof p.enabled==='boolean'&&
 ['per-event','monthly','annual'].includes(p.cadence)&&Array.isArray(p.units)&&p.units.length>0&&p.units.length<=64&&p.units.every(id)&&new Set(p.units).size===p.units.length&&
 p.expiry==='deny-new-and-consume-at-term-end'&&p.renewal==='separate-explicit-grant'&&p.release==='reserved-only-including-expired'&&p.retry==='one-live-debit-per-logical-operation'&&['deny','restore-active-term'].includes(p.reversal);
const quoteOK=q=>shape(q,quoteFields)&&q.kind==='synthetic-reviewed-studio-quote'&&[q.quote,q.policy,q.studio,q.payer].every(id)&&positive(q.amountPaisa)&&q.currency==='INR'&&
 [q.startsAt,q.endsAt,q.validUntil].every(nonnegative)&&q.endsAt>q.startsAt&&Array.isArray(q.allowances)&&q.allowances.length>0&&q.allowances.length<=64&&
 q.allowances.every(x=>shape(x,['unit','quantity'])&&id(x.unit)&&positive(x.quantity))&&new Set(q.allowances.map(x=>x.unit)).size===q.allowances.length;
const confirmed=(q,c,n)=>shape(c,confirmationFields)&&c.kind==='synthetic-confirmed-platform-payment'&&c.verified===true&&id(c.receipt)&&c.quote===q.quote&&c.payer===q.payer&&
 c.amountPaisa===q.amountPaisa&&c.currency===q.currency&&nonnegative(c.verifiedAt)&&c.verifiedAt<=n;
const actorOK=(a,n)=>nonnegative(n)&&shape(a,actorFields)&&a.kind==='synthetic-authoritative-studio-allowance-session'&&[a.studio,a.principal].every(id)&&a.permission==='allowance:manage'&&a.active===true&&nonnegative(a.validUntil)&&a.validUntil>n;
const approved=(a,q,n,p)=>shape(p,approvalFields)&&p.kind===(q.verb==='reverse'?'synthetic-reviewed-allowance-reversal':'synthetic-approved-target-operation')&&p.approved===true&&
 p.request===q.request&&p.quote===q.quote&&p.studio===a.studio&&p.reservation===q.reservation&&p.unit===q.unit&&p.target===q.target&&p.quantity===q.quantity&&nonnegative(p.validUntil)&&p.validUntil>n;
const receipt=(verb,revision)=>({status:'recorded',verb,revision});
const canonical=(obj,fields)=>Object.fromEntries(fields.map(f=>[f,obj[f]]));
const active=(g,n)=>n>=g.starts_at&&n<g.ends_at;
const schema=`
CREATE TABLE allowance_fixture_policy(version TEXT PRIMARY KEY NOT NULL, policy_json TEXT NOT NULL CHECK(json_valid(policy_json))) STRICT;
CREATE TABLE allowance_fixture_grant(
 quote TEXT PRIMARY KEY NOT NULL, policy TEXT NOT NULL REFERENCES allowance_fixture_policy(version),
 studio TEXT NOT NULL, payer TEXT NOT NULL, starts_at INTEGER NOT NULL, ends_at INTEGER NOT NULL,
 receipt TEXT UNIQUE NOT NULL, fingerprint TEXT NOT NULL, activated_at INTEGER NOT NULL, CHECK(ends_at>starts_at)
) STRICT;
CREATE TABLE allowance_fixture_limit(
 quote TEXT NOT NULL REFERENCES allowance_fixture_grant(quote), unit TEXT NOT NULL, quantity INTEGER NOT NULL CHECK(quantity>0),
 PRIMARY KEY(quote,unit)
) STRICT;
CREATE TABLE allowance_fixture_reservation(
 quote TEXT NOT NULL, id TEXT NOT NULL, unit TEXT NOT NULL, target TEXT NOT NULL, quantity INTEGER NOT NULL CHECK(quantity>0),
 state TEXT NOT NULL CHECK(state IN ('reserved','consumed','released','reversed')),
 revision INTEGER NOT NULL CHECK(revision>0), changed_at INTEGER NOT NULL,
 PRIMARY KEY(quote,id), FOREIGN KEY(quote,unit) REFERENCES allowance_fixture_limit(quote,unit)
) STRICT;
CREATE UNIQUE INDEX allowance_fixture_live_operation ON allowance_fixture_reservation(quote,unit,target) WHERE state IN ('reserved','consumed');
CREATE INDEX allowance_fixture_reservation_unit ON allowance_fixture_reservation(quote,unit,state);
CREATE TABLE allowance_fixture_journal(
 request TEXT PRIMARY KEY NOT NULL, quote TEXT NOT NULL REFERENCES allowance_fixture_grant(quote),
 actor TEXT NOT NULL, verb TEXT NOT NULL, payload TEXT NOT NULL, revision INTEGER NOT NULL, changed_at INTEGER NOT NULL
) STRICT;`;

export function createStudioAllowancePreflight(db){
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
 db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000');
 tx(()=>{
  const marker=0x5348414c, app=db.prepare('PRAGMA application_id').get().application_id;
  const objects=db.prepare("SELECT type,name FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all();
  const names=['allowance_fixture_grant','allowance_fixture_journal','allowance_fixture_limit','allowance_fixture_live_operation','allowance_fixture_policy','allowance_fixture_reservation','allowance_fixture_reservation_unit'];
  if(app===0&&objects.length===0){db.exec('PRAGMA application_id='+marker);db.exec(schema);}
  else if(app!==marker||objects.length!==names.length||objects.some((x,i)=>x.name!==names[i]||x.type!==([3,6].includes(i)?'index':'table')))throw new Error('not-an-isolated-allowance-rehearsal');
 });
 const loadPolicy=id=>{const row=db.prepare('SELECT policy_json FROM allowance_fixture_policy WHERE version=?').get(id);return row?JSON.parse(row.policy_json):null;};
 const loadGrant=q=>db.prepare('SELECT * FROM allowance_fixture_grant WHERE quote=?').get(q);
 const chronologyOK=(g,n)=>n>=g.activated_at&&n>=db.prepare('SELECT coalesce(max(changed_at),?) AS last FROM allowance_fixture_reservation WHERE quote=?').get(g.activated_at,g.quote).last;
 const usage=(q,u)=>{
  const row=db.prepare("SELECT coalesce(sum(CASE WHEN state='reserved' THEN quantity ELSE 0 END),0) AS reserved,coalesce(sum(CASE WHEN state='consumed' THEN quantity ELSE 0 END),0) AS consumed FROM allowance_fixture_reservation WHERE quote=? AND unit=?").get(q,u);
  if(!nonnegative(row.reserved)||!nonnegative(row.consumed)||!nonnegative(row.reserved+row.consumed))throw new Error('invalid-fixture-balance');
  return row;
 };
 return Object.freeze({
  // No bundled plans. Disabled profiles are valid but cannot activate anything.
  // Owner review is a trusted fixture assertion, not a product settings grant.
  configure(p){
   if(!policyOK(p))return no();
   const serialized=JSON.stringify({...canonical(p,policyFields),units:[...p.units].sort()});
   return tx(()=>{
    const old=db.prepare('SELECT policy_json FROM allowance_fixture_policy WHERE version=?').get(p.version);
    if(old)return old.policy_json===serialized?ok():no();
    db.prepare('INSERT INTO allowance_fixture_policy VALUES(?,?)').run(p.version,serialized);
    return ok();
   });
  },
  grant(q,c,n){
   if(!nonnegative(n)||!quoteOK(q)||!confirmed(q,c,n))return no();
   const normalized={...canonical(q,quoteFields),allowances:q.allowances.map(x=>canonical(x,['unit','quantity'])).sort((l,r)=>l.unit<r.unit?-1:l.unit>r.unit?1:0)};
   const fingerprint=JSON.stringify({quote:normalized,confirmation:canonical(c,confirmationFields)});
   return tx(()=>{
    const existing=loadGrant(q.quote);if(existing)return existing.fingerprint===fingerprint?ok():no();
    const policy=loadPolicy(q.policy);
    if(!policyOK(policy)||policy.enabled!==true||q.validUntil<=n||q.endsAt<=n||q.allowances.some(a=>!policy.units.includes(a.unit))||
      db.prepare('SELECT 1 FROM allowance_fixture_grant WHERE receipt=?').get(c.receipt))return no();
    db.prepare('INSERT INTO allowance_fixture_grant VALUES(?,?,?,?,?,?,?,?,?)').run(q.quote,q.policy,q.studio,q.payer,q.startsAt,q.endsAt,c.receipt,fingerprint,n);
    const insert=db.prepare('INSERT INTO allowance_fixture_limit VALUES(?,?,?)');
    for(const x of normalized.allowances)insert.run(q.quote,x.unit,x.quantity);
    return ok();
   });
  },
  change(a,q,n,p){
   if(!actorOK(a,n)||!shape(q,operationFields)||!['reserve','consume','release','reverse'].includes(q.verb)||
      ![q.request,q.quote,q.reservation,q.unit,q.target].every(id)||!positive(q.quantity)||!nonnegative(q.expectedRevision)||
      q.expectedRevision>=Number.MAX_SAFE_INTEGER||(q.expectedRevision===0)!==(q.verb==='reserve'))return no();
   const payload=JSON.stringify(canonical(q,operationFields));
   return tx(()=>{
    const grant=loadGrant(q.quote);if(!grant||grant.studio!==a.studio||!chronologyOK(grant,n))return no();
    const policy=loadPolicy(grant.policy);if(!policyOK(policy)||!policy.enabled)return no();
    const old=db.prepare('SELECT actor,payload,verb,revision FROM allowance_fixture_journal WHERE request=?').get(q.request);
    // Historical acknowledgment only. Caller must separately read remaining
    // allowance/reservation state; replay does not authorize a second effect.
    if(old)return old.actor===a.principal&&old.payload===payload?receipt(old.verb,old.revision):no();
    const limit=db.prepare('SELECT quantity FROM allowance_fixture_limit WHERE quote=? AND unit=?').get(q.quote,q.unit);
    if(!limit)return no();
    const row=db.prepare('SELECT * FROM allowance_fixture_reservation WHERE quote=? AND id=?').get(q.quote,q.reservation);
    let state;
    if(q.verb==='reserve'){
     if(row||!active(grant,n)||db.prepare("SELECT 1 FROM allowance_fixture_reservation WHERE quote=? AND unit=? AND target=? AND state IN ('reserved','consumed')").get(q.quote,q.unit,q.target))return no();
     const used=usage(q.quote,q.unit);
     if(q.quantity>limit.quantity-used.reserved-used.consumed)return no();
     state='reserved';
    }else{
     if(!row||row.revision!==q.expectedRevision||row.changed_at>n||row.unit!==q.unit||row.target!==q.target||row.quantity!==q.quantity)return no();
     if(q.verb==='consume'){
      // Credit alone is not approval. No publication/hosting is performed.
      if(row.state!=='reserved'||!active(grant,n)||!approved(a,q,n,p))return no();state='consumed';
     }else if(q.verb==='release'){
      if(row.state!=='reserved')return no();state='released';
     }else{
      if(row.state!=='consumed'||policy.reversal!=='restore-active-term'||!active(grant,n)||!approved(a,q,n,p))return no();
      state='reversed'; // restores fixture units only, never money or a site.
     }
    }
    const revision=q.expectedRevision+1;
    if(row)db.prepare('UPDATE allowance_fixture_reservation SET state=?,revision=?,changed_at=? WHERE quote=? AND id=?').run(state,revision,n,q.quote,q.reservation);
    else db.prepare('INSERT INTO allowance_fixture_reservation VALUES(?,?,?,?,?,?,?,?)').run(q.quote,q.reservation,q.unit,q.target,q.quantity,state,revision,n);
    db.prepare('INSERT INTO allowance_fixture_journal VALUES(?,?,?,?,?,?,?)').run(q.request,q.quote,a.principal,q.verb,payload,revision,n);
    return receipt(q.verb,revision);
   });
  },
  inspect(a,q,n){
   if(!actorOK(a,n)||!id(q))return hidden();
   // One SQLite read transaction gives a coherent view of all dimensional totals.
   db.exec('BEGIN');try{
    const grant=loadGrant(q);
    if(!grant||grant.studio!==a.studio||!chronologyOK(grant,n)){db.exec('COMMIT');return hidden();}
    const policy=loadPolicy(grant.policy);if(!policyOK(policy)||!policy.enabled){db.exec('COMMIT');return hidden();}
    const units=db.prepare('SELECT unit,quantity FROM allowance_fixture_limit WHERE quote=? ORDER BY unit').all(q).map(({unit,quantity})=>{
     const {reserved,consumed}=usage(q,unit);
     if(reserved+consumed>quantity)throw new Error('invalid-fixture-balance');
     return {unit,limit:quantity,reserved,consumed,available:active(grant,n)?quantity-reserved-consumed:0};
    });
    const status=n<grant.starts_at?'not-started':n>=grant.ends_at?'expired':'active';
    db.exec('COMMIT');return {status,units};
   }catch(e){db.exec('ROLLBACK');throw e;}
  },
 });
}

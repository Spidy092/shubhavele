// Private, synthetic pricing administration contract. Never bundled or routed.
import {createHash} from 'node:crypto';
const MARK=0x53565052;
const id=x=>typeof x==='string'&&/^fixture-[a-z0-9-]{1,80}$/.test(x);
const int=x=>Number.isSafeInteger(x)&&x>=0;
const positive=x=>int(x)&&x>0;
const plain=x=>!!x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const shape=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const h=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const fail=code=>{throw Object.assign(new Error(code),{code});};
const schema=`
CREATE TABLE fixture_price_product(product TEXT PRIMARY KEY, generation INTEGER NOT NULL, active TEXT, changed_at INTEGER NOT NULL) STRICT;
CREATE TABLE fixture_price_version(product TEXT NOT NULL REFERENCES fixture_price_product(product), version TEXT NOT NULL,
 revision INTEGER NOT NULL, amount INTEGER NOT NULL, currency TEXT NOT NULL, policy TEXT NOT NULL, policy_hash TEXT NOT NULL, state TEXT NOT NULL,
 created_by TEXT NOT NULL, edited_by TEXT NOT NULL, source_version TEXT, digest TEXT,
 reviewer TEXT,review_grant TEXT,review_reason TEXT, PRIMARY KEY(product,version)) STRICT;
CREATE TABLE fixture_price_quote(quote TEXT PRIMARY KEY,product TEXT NOT NULL,version TEXT NOT NULL,generation INTEGER NOT NULL,
 buyer TEXT NOT NULL,invitation TEXT NOT NULL,amount INTEGER NOT NULL,currency TEXT NOT NULL,policy TEXT NOT NULL,policy_hash TEXT NOT NULL,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL) STRICT;
CREATE TABLE fixture_price_order(order_ref TEXT PRIMARY KEY,quote TEXT NOT NULL UNIQUE REFERENCES fixture_price_quote(quote),
 buyer TEXT NOT NULL,invitation TEXT NOT NULL,product TEXT NOT NULL,version TEXT NOT NULL,generation INTEGER NOT NULL,
 amount INTEGER NOT NULL,currency TEXT NOT NULL,created_at INTEGER NOT NULL,UNIQUE(buyer,invitation,product)) STRICT;
CREATE TABLE fixture_price_audit(operation TEXT PRIMARY KEY,product TEXT NOT NULL, actor TEXT NOT NULL, grant_ref TEXT NOT NULL,
 reason TEXT NOT NULL, action TEXT NOT NULL, request_json TEXT NOT NULL, result_json TEXT NOT NULL, changed_at INTEGER NOT NULL) STRICT;
CREATE TRIGGER fixture_price_audit_no_update BEFORE UPDATE ON fixture_price_audit BEGIN SELECT RAISE(ABORT,'immutable price audit');END;
CREATE TRIGGER fixture_price_audit_no_delete BEFORE DELETE ON fixture_price_audit BEGIN SELECT RAISE(ABORT,'immutable price audit');END;
CREATE TRIGGER fixture_price_order_no_update BEFORE UPDATE ON fixture_price_order BEGIN SELECT RAISE(ABORT,'immutable order');END;
CREATE TRIGGER fixture_price_order_no_delete BEFORE DELETE ON fixture_price_order BEGIN SELECT RAISE(ABORT,'immutable order');END;
CREATE TRIGGER fixture_price_quote_no_update BEFORE UPDATE ON fixture_price_quote BEGIN SELECT RAISE(ABORT,'immutable quote');END;
CREATE TRIGGER fixture_price_quote_no_delete BEFORE DELETE ON fixture_price_quote BEGIN SELECT RAISE(ABORT,'immutable quote');END;`;
const names=['fixture_price_audit','fixture_price_audit_no_delete','fixture_price_audit_no_update','fixture_price_order','fixture_price_order_no_delete','fixture_price_order_no_update','fixture_price_product','fixture_price_quote','fixture_price_quote_no_delete','fixture_price_quote_no_update','fixture_price_version'];
const actions=new Set(['read','create','edit','review','activate','retire','restore','quote','order','read-order']);
const policyFields=['product','policyId','currency','minimumPaisa','maximumPaisa','quoteLifetimeMs','requireDistinctReviewer','enabled','validFrom','validUntil'];
const policyHash=p=>h(policyFields.map(k=>p[k]));
const validPolicy=(p,product,t)=>shape(p,policyFields)&&p.product===product&&id(p.policyId)&&p.currency==='INR'&&positive(p.minimumPaisa)&&
 positive(p.maximumPaisa)&&p.maximumPaisa>=p.minimumPaisa&&positive(p.quoteLifetimeMs)&&typeof p.requireDistinctReviewer==='boolean'&&
 p.enabled===true&&int(p.validFrom)&&int(p.validUntil)&&p.validFrom<=t&&p.validUntil>t&&int(t+p.quoteLifetimeMs);
const validAmount=(n,p)=>positive(n)&&n>=p.minimumPaisa&&n<=p.maximumPaisa;
const digest=row=>h([row.product,row.version,row.revision,row.amount,row.currency,row.policy,row.policy_hash,row.source_version]);
const dto=row=>row?{version:row.version,revision:row.revision,amountPaisa:row.amount,currency:row.currency,policyId:row.policy,state:row.state,
 sourceVersion:row.source_version,reviewDigest:row.state==='draft'?null:row.digest}:null;
const safeOrder=row=>({orderRef:row.order_ref,quoteRef:row.quote,version:row.version,generation:row.generation,amountPaisa:row.amount,currency:row.currency});
const safeQuote=row=>({quoteRef:row.quote,product:row.product,version:row.version,generation:row.generation,amountPaisa:row.amount,currency:row.currency,expiresAt:row.expires_at});
export function createPriceAdminPreflight(db,{verifySession,authorize,readPolicy,now}={}){
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');throw e;}};
 db.exec('PRAGMA foreign_keys=ON;PRAGMA busy_timeout=2000');
 tx(()=>{const mark=db.prepare('PRAGMA application_id').get().application_id;
  const list=db.prepare("SELECT name,type FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all();
  if(mark===0&&!list.length){db.exec('PRAGMA application_id='+MARK);db.exec(schema);}
  else if(mark!==MARK||list.length!==names.length||list.some((x,i)=>x.name!==names[i]||x.type!==(x.name.includes('_no_')?'trigger':'table')))fail('not_synthetic_price_db');});
 const getProduct=key=>db.prepare('SELECT * FROM fixture_price_product WHERE product=?').get(key);
 const getVersion=(key,v)=>db.prepare('SELECT * FROM fixture_price_version WHERE product=? AND version=?').get(key,v);
 const getOrder=key=>db.prepare('SELECT * FROM fixture_price_order WHERE order_ref=?').get(key);
 const getQuote=key=>db.prepare('SELECT * FROM fixture_price_quote WHERE quote=?').get(key);
 function allowed(actor,product,action,reason,t,invitation=null){
  let g;try{g=authorize({actor,product,action,reason,now:t,invitation});}catch{fail('unavailable');}
  if(!shape(g,['grantId','actor','product','action','reason','invitation','validFrom','validUntil'])||!id(g.grantId)||g.actor!==actor||
   g.product!==product||g.action!==action||g.reason!==reason||g.invitation!==invitation||!int(g.validFrom)||!int(g.validUntil)||g.validFrom>t||g.validUntil<=t)fail('unavailable');
  return g;
 }
 function guard(session,req,action,buyer){
  if(!actions.has(action)||!id(req.product)||!id(req.reason)||!id(req.operation)||typeof verifySession!=='function'||typeof authorize!=='function'||typeof readPolicy!=='function'||typeof now!=='function')fail('unavailable');
  const t=now();if(!int(t))fail('unavailable');
  let a,p;try{a=verifySession(session);p=action==='read-order'?null:readPolicy(req.product);}catch{fail('unavailable');}
  if(!plain(a)||!id(a.id)||(!buyer&&(a.kind!=='platform-operator'||a.mfaVerified!==true||!int(a.mfaUntil)||a.mfaUntil<=t))||
    (buyer&&(a.kind!=='fixture-customer'||a.verified!==true||!id(req.invitation))))fail('unavailable');
  if(action!=='read-order'&&!validPolicy(p,req.product,t))fail('unavailable');
  const grant=allowed(a.id,req.product,action,req.reason,t,buyer?req.invitation:null);
  return {a,p,t,grant};
 }
 function command(session,req,fields,action,buyer,work){
  if(!shape(req,['product','reason','operation',...fields]))fail('unavailable');
  return tx(()=>{const c=guard(session,req,action,buyer),
   old=db.prepare('SELECT * FROM fixture_price_audit WHERE operation=?').get(req.operation),
   serialized=JSON.stringify(Object.fromEntries(['product','reason','operation',...fields].map(k=>[k,req[k]])));
   if(old){if(old.product!==req.product||old.actor!==c.a.id||old.action!==action||old.request_json!==serialized)fail('operation_conflict');return {...JSON.parse(old.result_json),replayed:true};}
   const product=getProduct(req.product);
   const last=db.prepare('SELECT max(changed_at) AS at FROM fixture_price_audit WHERE product=?').get(req.product).at;
   if((product&&product.changed_at>c.t)||(last!==null&&last>c.t))fail('clock_regressed');
   const result=work(c,product);
   // Authorities and policy can change while a trusted adapter is evaluating data.
   const end=guard(session,req,action,buyer);
   if(end.a.id!==c.a.id||end.grant.grantId!==c.grant.grantId||end.t<c.t||policyHash(end.p)!==policyHash(c.p))fail('unavailable');
   if(action==='activate'){
    const row=getVersion(req.product,req.version);
    if(!row||row.state!=='active'||row.digest!==digest(row)||allowed(row.reviewer,req.product,'review',row.review_reason,end.t).grantId!==row.review_grant)fail('review_authority_changed');
   }
   db.prepare('INSERT INTO fixture_price_audit VALUES(?,?,?,?,?,?,?,?,?)').run(req.operation,req.product,c.a.id,c.grant.grantId,req.reason,action,serialized,JSON.stringify(result),c.t);
   return {...result,replayed:false};
  });
 }
 function needVersion(product,v,rev,state){
  if(!id(v)||!positive(rev))fail('invalid_revision');
  const row=getVersion(product,v);if(!row||row.revision!==rev||!state.includes(row.state))fail('version_changed');return row;
 }
 function expectActive(product,req){if(!product||product.active!==req.expectedActive||!int(req.expectedGeneration)||product.generation!==req.expectedGeneration)fail('active_price_changed');}
 function newVersion(req,c,source){
  if(!id(req.version)||getVersion(req.product,req.version))fail('version_conflict');
  const amount=source?source.amount:req.amountPaisa;if(!validAmount(amount,c.p))fail('invalid_amount');
  db.prepare('INSERT OR IGNORE INTO fixture_price_product VALUES(?,0,NULL,?)').run(req.product,c.t);
  db.prepare("INSERT INTO fixture_price_version VALUES(?,?,1,?,?,?,?,'draft',?,?,?,NULL,NULL,NULL,NULL)").run(req.product,req.version,amount,c.p.currency,c.p.policyId,policyHash(c.p),c.a.id,c.a.id,source?.version??null);
  return {draft:dto(getVersion(req.product,req.version))};
 }
 return Object.freeze({
  list(session,req){
   if(!shape(req,['product','reason','operation']))fail('unavailable');return tx(()=>{guard(session,req,'read',false);
    const p=getProduct(req.product);return {generation:p?.generation??0,active:p?.active??null,versions:db.prepare('SELECT * FROM fixture_price_version WHERE product=? ORDER BY version').all(req.product).map(dto)};});
  },
  draft:(s,r)=>command(s,r,['version','amountPaisa'],'create',false,c=>newVersion(r,c,null)),
  restoreDraft:(s,r)=>command(s,r,['version','sourceVersion'],'restore',false,c=>{
   const old=id(r.sourceVersion)&&getVersion(r.product,r.sourceVersion);
   if(!old||old.state!=='historical'||old.digest!==digest(old)||old.currency!==c.p.currency)fail('restore_source_not_historical');return newVersion(r,c,old);
  }),
  edit:(s,r)=>command(s,r,['version','expectedRevision','amountPaisa'],'edit',false,c=>{
   const old=needVersion(r.product,r.version,r.expectedRevision,['draft','reviewed']);
   if(!validAmount(r.amountPaisa,c.p)||!positive(old.revision+1))fail('invalid_amount');
   db.prepare("UPDATE fixture_price_version SET revision=revision+1,amount=?,policy=?,policy_hash=?,state='draft',edited_by=?,digest=NULL,reviewer=NULL,review_grant=NULL,review_reason=NULL WHERE product=? AND version=?")
    .run(r.amountPaisa,c.p.policyId,policyHash(c.p),c.a.id,r.product,r.version);
   return {draft:dto(getVersion(r.product,r.version))};
  }),
  review:(s,r)=>command(s,r,['version','expectedRevision','expectedAmountPaisa'],'review',false,c=>{
   const row=needVersion(r.product,r.version,r.expectedRevision,['draft']);
   if(row.amount!==r.expectedAmountPaisa||row.policy!==c.p.policyId||row.policy_hash!==policyHash(c.p)||!validAmount(row.amount,c.p))fail('review_price_changed');
   if(c.p.requireDistinctReviewer&&[row.created_by,row.edited_by].includes(c.a.id))fail('distinct_reviewer_required');
   const sig=digest(row);
   db.prepare("UPDATE fixture_price_version SET state='reviewed',digest=?,reviewer=?,review_grant=?,review_reason=? WHERE product=? AND version=?").run(sig,c.a.id,c.grant.grantId,r.reason,r.product,r.version);
   return {draft:dto(getVersion(r.product,r.version))};
  }),
  activate:(s,r)=>command(s,r,['version','expectedRevision','reviewDigest','expectedActive','expectedGeneration'],'activate',false,(c,p)=>{
   expectActive(p,r);const row=needVersion(r.product,r.version,r.expectedRevision,['reviewed']);
   if(row.digest!==r.reviewDigest||digest(row)!==r.reviewDigest||row.policy!==c.p.policyId||row.policy_hash!==policyHash(c.p)||!validAmount(row.amount,c.p)||
    (c.p.requireDistinctReviewer&&[row.created_by,row.edited_by].includes(row.reviewer)))fail('review_price_changed');
   if(allowed(row.reviewer,r.product,'review',row.review_reason,c.t).grantId!==row.review_grant)fail('review_authority_changed');
   if(!positive(p.generation+1))fail('generation_exhausted');
   if(p.active){const n=db.prepare("UPDATE fixture_price_version SET state='historical' WHERE product=? AND version=? AND state='active'").run(r.product,p.active);if(n.changes!==1)fail('active_price_changed');}
   db.prepare("UPDATE fixture_price_version SET state='active' WHERE product=? AND version=?").run(r.product,r.version);
   db.prepare('UPDATE fixture_price_product SET active=?,generation=generation+1,changed_at=? WHERE product=?').run(r.version,c.t,r.product);
   return {active:dto(getVersion(r.product,r.version)),generation:p.generation+1};
  }),
  retire:(s,r)=>command(s,r,['expectedActive','expectedGeneration'],'retire',false,(c,p)=>{
   expectActive(p,r);if(!p.active||!positive(p.generation+1))fail('active_price_changed');
   const old=getVersion(r.product,p.active);if(old?.state!=='active')fail('active_price_changed');
   db.prepare("UPDATE fixture_price_version SET state='historical' WHERE product=? AND version=?").run(r.product,p.active);
   db.prepare('UPDATE fixture_price_product SET active=NULL,generation=generation+1,changed_at=? WHERE product=?').run(c.t,r.product);
   return {active:null,generation:p.generation+1};
  }),
  quote:(s,r)=>command(s,r,['invitation','quoteRef'],'quote',true,(c,p)=>{
   if(!id(r.quoteRef)||getQuote(r.quoteRef))fail('quote_conflict');
   const row=p?.active&&getVersion(r.product,p.active);
   if(!row||row.state!=='active'||row.digest!==digest(row)||row.policy!==c.p.policyId||row.policy_hash!==policyHash(c.p)||!validAmount(row.amount,c.p))fail('price_unavailable');
   const expires=Math.min(c.t+c.p.quoteLifetimeMs,c.p.validUntil);
   db.prepare('INSERT INTO fixture_price_quote VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(r.quoteRef,r.product,row.version,p.generation,c.a.id,r.invitation,row.amount,row.currency,row.policy,row.policy_hash,c.t,expires);
   return {quote:safeQuote(getQuote(r.quoteRef))};
  }),
  order:(s,r)=>command(s,r,['invitation','quoteRef','orderRef'],'order',true,(c,p)=>{
   if(!id(r.orderRef)||!id(r.quoteRef))fail('unavailable');
   const q=getQuote(r.quoteRef);
   if(!q||q.buyer!==c.a.id||q.invitation!==r.invitation||q.product!==r.product)fail('unavailable');
   const prior=db.prepare('SELECT * FROM fixture_price_order WHERE buyer=? AND invitation=? AND product=?').get(c.a.id,r.invitation,r.product);
   // No replacement order or silently adjusted amount. Return an explicit original
   // order boundary; genuine billing lifecycle must handle any future cancellation.
   if(prior)fail('original_order_exists');
   if(getOrder(r.orderRef))fail('order_conflict');
   if(!p?.active||q.version!==p.active||q.generation!==p.generation||q.policy!==c.p.policyId||q.policy_hash!==policyHash(c.p)||q.expires_at<=c.t)fail('quote_refresh_required');
   const row=getVersion(r.product,q.version);
   if(row?.state!=='active'||row.policy_hash!==q.policy_hash||row.digest!==digest(row)||row.amount!==q.amount||row.currency!==q.currency||!validAmount(q.amount,c.p))fail('quote_refresh_required');
   db.prepare('INSERT INTO fixture_price_order VALUES(?,?,?,?,?,?,?,?,?,?)').run(r.orderRef,q.quote,c.a.id,r.invitation,r.product,q.version,q.generation,q.amount,q.currency,c.t);
   return {order:safeOrder(getOrder(r.orderRef))};
  }),
  readOrder(s,r){
   if(!shape(r,['product','reason','operation','invitation','orderRef'])||!id(r.orderRef))fail('unavailable');
   return tx(()=>{const c=guard(s,r,'read-order',true),o=getOrder(r.orderRef);
    if(!o||o.buyer!==c.a.id||o.product!==r.product||o.invitation!==r.invitation)fail('unavailable');return safeOrder(o);});
  }
 });
}

// Offline synthetic intake. Not an HTTP handler, not imported by any browser/Worker.
// Trusted synchronous fixture adapters only. No egress, billing, IPs, URLs, cookies, free text or real identities.
import {DatabaseSync} from 'node:sqlite';
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x);
const notice=v=>typeof v==='string'&&/^fixture-notice-[a-z0-9-]{1,40}$/.test(v);
const rev=x=>Number.isSafeInteger(x)&&x>0;
const exact=(o,k)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(f=>Object.hasOwn(o,f));
const flags=['analytics_storage','ad_storage','ad_user_data','ad_personalization'];
const fields=['eventKey','name','consentRef','noticeVersion','consentRevision'];
const scopeMap=new Map([
 ['catalogue_view',['public_landing','public_catalogue']],['template_view',['public_template']],
 ['checkout_started',['public_template']]
]);
const milestones=new Map([
 ['purchase_confirmed',['server_billing','captured','order','payment_confirmed']],
 ['signup_confirmed',['server_identity','account_created','account','signup']],
 ['publish_confirmed',['server_publication','invitation_published','site','published']]
]);
const all=[...scopeMap.keys(),...milestones.keys()];
export function openSyntheticIntake({file,authorizeContext,readConsent,readReceipt,noticeVersion,allowedTenants,now,readMetaChoiceAtCollection,readMetaChoiceAtMilestone}) {
 if(!Array.isArray(allowedTenants)||!allowedTenants.length||!Array.from(allowedTenants).every(uuid))throw TypeError('missing synthetic tenant allowlist');
 const tenants=new Set(allowedTenants);
 if(!notice(noticeVersion)||![authorizeContext,readConsent,readReceipt,now].every(x=>typeof x==='function'))throw TypeError('missing synthetic authorities');
 const db=new DatabaseSync(file);
 db.exec(`PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON; PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS fixture_mkt_consent(tenant TEXT NOT NULL,ref TEXT NOT NULL,revision INTEGER NOT NULL,
  notice TEXT NOT NULL,flags TEXT NOT NULL,withdrawn INTEGER NOT NULL,PRIMARY KEY(tenant,ref));
 CREATE TABLE IF NOT EXISTS fixture_mkt_event(tenant TEXT NOT NULL,eventKey TEXT NOT NULL,name TEXT NOT NULL,surface TEXT NOT NULL,
  consentRef TEXT NOT NULL,consentRevision INTEGER NOT NULL,notice TEXT NOT NULL,measure INTEGER NOT NULL,
  market INTEGER NOT NULL,conversionRef TEXT,eventTime INTEGER NOT NULL,PRIMARY KEY(tenant,eventKey),
  UNIQUE(tenant,name,conversionRef));
 CREATE TABLE IF NOT EXISTS fixture_mkt_choice_at_event(tenant TEXT NOT NULL,eventKey TEXT NOT NULL,
 analytics INTEGER NOT NULL,adStorage INTEGER NOT NULL,adUser INTEGER NOT NULL,personalize INTEGER NOT NULL,metaAt INTEGER NOT NULL,
 PRIMARY KEY(tenant,eventKey),FOREIGN KEY(tenant,eventKey) REFERENCES fixture_mkt_event(tenant,eventKey) ON DELETE CASCADE);
 CREATE INDEX IF NOT EXISTS fixture_mkt_owner_consent ON fixture_mkt_event(tenant,consentRef);
 CREATE TABLE IF NOT EXISTS fixture_mkt_reconcile_cursor(tenant TEXT PRIMARY KEY, ordinal INTEGER NOT NULL CHECK(ordinal>=0));`);
 const context=(ctx,op)=>exact(ctx,['tenant','surface'])&&tenants.has(ctx.tenant)&&typeof ctx.surface==='string'&&authorizeContext(ctx,op)===true;
 const auth=(tenant,c)=>{
  const a=readConsent(tenant,c);
  if(!exact(a,['tenant','consentRef','noticeVersion','consentRevision','withdrawn',...flags])||
    a.tenant!==tenant||a.consentRef!==c||!notice(a.noticeVersion)||!rev(a.consentRevision)||
    typeof a.withdrawn!=='boolean'||flags.some(k=>typeof a[k]!=='boolean'))return null;
  return a;
 };
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');throw e;}}
 // A preference-only change starts a fresh generation. We don't retain personal
 // histories or retroactively attribute pre-consent activity. An erased/refused
 // initial visit does not create an optional identifier or counted visit.
 function synchronize(tenant,ref,allowCreate){
  let a;try{a=auth(tenant,ref);}catch{return undefined;}
  const old=db.prepare('SELECT * FROM fixture_mkt_consent WHERE tenant=? AND ref=?').get(tenant,ref);
  if(!a)return undefined;
  if(old?.withdrawn)return null;
  if(old&&a.consentRevision<old.revision)return undefined;
  const bits=JSON.stringify(flags.map(f=>a[f]));
  // The authority must bump its revision whenever purposes or policy change.
  if(old&&a.consentRevision===old.revision&&(bits!==old.flags||a.noticeVersion!==old.notice||a.withdrawn!==!!old.withdrawn)){
   db.prepare('DELETE FROM fixture_mkt_event WHERE tenant=? AND consentRef=?').run(tenant,ref);
   db.prepare('UPDATE fixture_mkt_consent SET withdrawn=1 WHERE tenant=? AND ref=?').run(tenant,ref);
   return null;
  }
  if(old&&(a.consentRevision!==old.revision||a.withdrawn||a.noticeVersion!==noticeVersion))
    db.prepare('DELETE FROM fixture_mkt_event WHERE tenant=? AND consentRef=?').run(tenant,ref);
  const optional=a.analytics_storage||a.ad_storage&&a.ad_user_data;
  // A stale notice may never be used to attribute; existing metadata can only fence.
  if(old||(allowCreate===true&&optional&&!a.withdrawn&&a.noticeVersion===noticeVersion)||(allowCreate==='fence'&&a.withdrawn))
    db.prepare(`INSERT INTO fixture_mkt_consent VALUES(?,?,?,?,?,?) ON CONFLICT(tenant,ref)
      DO UPDATE SET revision=excluded.revision,notice=excluded.notice,flags=excluded.flags,withdrawn=excluded.withdrawn`)
      .run(tenant,ref,a.consentRevision,a.noticeVersion,bits,Number(a.withdrawn));
  if(!optional||a.withdrawn||a.noticeVersion!==noticeVersion)return null;
  return a;
 }
 function accept(ctx,b,confirmed) {
  if(!exact(b,confirmed?[...fields,'conversionRef']:fields)||!uuid(b.eventKey)||!uuid(b.consentRef)||
   !notice(b.noticeVersion)||!rev(b.consentRevision)||!context(ctx,confirmed?'confirm':'observe'))return 'held';
  const spec=milestones.get(b.name);
  if(confirmed?(!spec||!uuid(b.conversionRef)||spec[0]!==ctx.surface):!scopeMap.get(b.name)?.includes(ctx.surface))return 'held';
  return tx(()=>{
   const a=synchronize(ctx.tenant,b.consentRef,false);
   if(!a||a.consentRevision!==b.consentRevision||b.noticeVersion!==a.noticeVersion)return 'held';
   // The marketing permission is for private, nonpersonalized evaluation only.
   // Actual platform destinations and personalization have independent gates.
   const measurement=a.analytics_storage,marketing=a.ad_storage&&a.ad_user_data&&
     (!confirmed||b.name==='purchase_confirmed');
   if(!measurement&&!marketing)return 'held';
   if(confirmed){
    let r;try{r=readReceipt(ctx.tenant,b.conversionRef,b.name);}catch{return 'held';}
    if(!exact(r,['tenant','eventKey','conversionRef','consentRef','consentRevision','noticeVersion','name','state','independentlyVerified','channel','environment'])||
       r.tenant!==ctx.tenant||r.eventKey!==b.eventKey||r.conversionRef!==b.conversionRef||r.consentRef!==b.consentRef||
       r.consentRevision!==b.consentRevision||r.noticeVersion!==b.noticeVersion||
       r.name!==b.name||r.state!==spec[1]||r.independentlyVerified!==true||
       r.channel!=='direct'||r.environment!=='synthetic')return 'held';
   }
   const latest=synchronize(ctx.tenant,b.consentRef,true);
   if(!latest||latest.consentRevision!==a.consentRevision||latest.noticeVersion!==a.noticeVersion||flags.some(k=>latest[k]!==a[k]))return 'held';
   const prior=db.prepare('SELECT name,surface,consentRef,consentRevision,notice,conversionRef FROM fixture_mkt_event WHERE tenant=? AND eventKey=?')
     .get(ctx.tenant,b.eventKey);
   if(prior)return prior.name===b.name&&prior.surface===ctx.surface&&prior.consentRef===b.consentRef&&
     prior.consentRevision===b.consentRevision&&prior.notice===b.noticeVersion&&prior.conversionRef===(b.conversionRef??null)?'duplicate':'held';
   if(confirmed&&db.prepare('SELECT 1 FROM fixture_mkt_event WHERE tenant=? AND name=? AND conversionRef=?').get(ctx.tenant,b.name,b.conversionRef))
     return 'duplicate-conversion';
   const eventTime=now();if(!Number.isSafeInteger(eventTime)||eventTime<=0)return 'held';
   db.prepare('INSERT INTO fixture_mkt_event VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(ctx.tenant,b.eventKey,b.name,ctx.surface,b.consentRef,
     b.consentRevision,b.noticeVersion,Number(measurement),Number(marketing),b.conversionRef??null,eventTime);
   // Frozen purpose receipts. No automatic vendor opt-in and no reconstruction
   // from current flags for events recorded before this feature was available.
   let metaAt=false;
   if(marketing&&typeof readMetaChoiceAtCollection==='function') {
    let m;try{m=readMetaChoiceAtCollection(ctx.tenant,b.consentRef,b.consentRevision);}catch{}
    metaAt=exact(m,['tenant','consentRef','consentRevision','noticeVersion','meta_ads'])&&m.tenant===ctx.tenant&&
     m.consentRef===b.consentRef&&m.noticeVersion===a.noticeVersion&&m.consentRevision===a.consentRevision&&m.meta_ads===true;
    if(confirmed&&metaAt){
     // The original business transition may predate our first observation.
     // A vendor opt-in received between those two points cannot justify attribution.
     let h;try{h=readMetaChoiceAtMilestone?.(ctx.tenant,b.conversionRef,b.name,b.eventKey,b.consentRevision);}catch{}
     metaAt=exact(h,['tenant','conversionRef','name','eventKey','consentRef','consentRevision','noticeVersion','meta_ads'])&&
       h.tenant===ctx.tenant&&h.conversionRef===b.conversionRef&&h.name===b.name&&h.eventKey===b.eventKey&&
       h.consentRef===b.consentRef&&h.consentRevision===b.consentRevision&&h.noticeVersion===a.noticeVersion&&h.meta_ads===true;
    }
   }
   db.prepare('INSERT INTO fixture_mkt_choice_at_event VALUES(?,?,?,?,?,?,?)').run(ctx.tenant,b.eventKey,
     ...flags.map(k=>Number(a[k])),Number(metaAt));
   return 'recorded';
  });
 }
 // Explicitly synthetic scope-only report; no persisted customer/account IDs or raw data in outputs.
 function counts(ctx){
  if(!context(ctx,'report')||ctx.surface!=='internal_report')return null;
  return tx(()=>{
    const out=Object.fromEntries(all.map(k=>[k,0]));
    const grouped=db.prepare('SELECT DISTINCT consentRef FROM fixture_mkt_event WHERE tenant=? AND measure=1').all(ctx.tenant);
    for(const {consentRef} of grouped){
     const a=synchronize(ctx.tenant,consentRef,false);
     if(a===undefined)return null;
     if(!a?.analytics_storage)continue;
     for(const g of db.prepare('SELECT name,count(*) AS n FROM fixture_mkt_event WHERE tenant=? AND consentRef=? AND consentRevision=? AND measure=1 GROUP BY name').all(ctx.tenant,consentRef,a.consentRevision))
      out[g.name]+=g.n;
    }
    return out;
  });
 }
 function project(ctx,eventKey,purpose,historical){
   if(!context(ctx,'read-event')||ctx.surface!=='internal_destination'||!uuid(eventKey)||!['ads','analytics'].includes(purpose))return null;
   return tx(()=>{
    const r=db.prepare('SELECT * FROM fixture_mkt_event WHERE tenant=? AND eventKey=?').get(ctx.tenant,eventKey);
    if(!r)return null;
    const a=synchronize(ctx.tenant,r.consentRef,false);
    if(!a||r.notice!==a.noticeVersion||r.consentRevision!==a.consentRevision||
      (purpose==='ads' ? (!r.market||!a.ad_storage||!a.ad_user_data) : (!r.measure||!a.analytics_storage)))return null;
    if(historical){
     const h=db.prepare('SELECT * FROM fixture_mkt_choice_at_event WHERE tenant=? AND eventKey=?').get(ctx.tenant,eventKey);
     if(!h)return null; // items written before historical evidence exist fail closed
     return {tenant:r.tenant,consentRef:r.consentRef,noticeVersion:r.notice,consentRevision:r.consentRevision,withdrawn:false,
       analytics_storage:!!h.analytics,ad_storage:!!h.adStorage,ad_user_data:!!h.adUser,
       ad_personalization:!!h.personalize,meta_ads:!!h.metaAt};
    }
    // Retain the canonical observation time across retries; this is neither a
    // send operation nor an independent assertion of current entitlement/payment.
    return {tenant:r.tenant,eventKey:r.eventKey,consentRef:r.consentRef,noticeVersion:r.notice,
      consentRevision:r.consentRevision,name:r.name,surface:r.surface,eventTime:r.eventTime};
   });
 }
 return {
  observe:(ctx,b)=>accept(ctx,b,false),confirm:(ctx,b)=>accept(ctx,b,true),
  syncConsent(ctx,c){
   if(!context(ctx,'consent-change')||ctx.surface!=='consent_service'||!uuid(c))return 'held';
   return tx(()=>{const res=synchronize(ctx.tenant,c,'fence');return res===undefined?'unavailable':'checked';});
  },
  // Recover missed withdrawal callbacks without admitting events or contacting providers.
  // Save a local numeric position, not a last-seen consent identifier.
  reconcile(ctx,options){
   if(!context(ctx,'reconcile')||ctx.surface!=='internal_consent_recovery'||!exact(options,['limit'])||
     !Number.isInteger(options.limit)||options.limit<1||options.limit>64)return null;
   return tx(()=>{
    const cursor=db.prepare('SELECT ordinal FROM fixture_mkt_reconcile_cursor WHERE tenant=?').get(ctx.tenant)?.ordinal??0;
    const rows=db.prepare(`SELECT c.rowid AS position,c.ref FROM fixture_mkt_consent c
      WHERE c.tenant=? AND c.rowid>? AND EXISTS(SELECT 1 FROM fixture_mkt_event e WHERE e.tenant=c.tenant AND e.consentRef=c.ref)
      ORDER BY c.rowid LIMIT ?`).all(ctx.tenant,cursor,options.limit+1);
    const done=rows.length<=options.limit, batch=rows.slice(0,options.limit);
    const count=db.prepare('SELECT count(*) AS n FROM fixture_mkt_event WHERE tenant=? AND consentRef=?');
    let erased=0,unavailable=0;
    for(const {ref} of batch){
     const before=count.get(ctx.tenant,ref).n;
     if(synchronize(ctx.tenant,ref,false)===undefined)unavailable++;
     erased+=before-count.get(ctx.tenant,ref).n;
    }
    const next=done?0:batch.at(-1).position;
    db.prepare(`INSERT INTO fixture_mkt_reconcile_cursor VALUES(?,?) ON CONFLICT(tenant) DO UPDATE SET ordinal=excluded.ordinal`)
     .run(ctx.tenant,next);
    return {inspected:batch.length,unavailable,erased,cycleComplete:done};
   });
  },
  eventFor:(ctx,eventKey,purpose)=>project(ctx,eventKey,purpose,false),
  consentAtEvent:(ctx,eventKey,purpose)=>project(ctx,eventKey,purpose,true),
  report(ctx){const result=counts(ctx);return result?{counts:result,deniedVisits:null,uniquePeople:null}:null;},
  // This bridge is exclusively for scripts/qa/funnel-report.mjs's synthetic format.
  // Handles are new per call and cannot connect events to each other or to an individual.
  reportFixture(ctx){const result=counts(ctx);if(!result)return null;const subjects=[],facts=[];
   for(const [name,[,,kind,code]] of milestones){for(let n=0;n<result[name];n++){
    if(subjects.length>=4096)throw RangeError('synthetic report capacity exceeded');
    const handle=subjects.length+1;subjects.push({channel:'direct',kind,handles:[handle]});facts.push({handle,revision:1,code});
   }}return {format:'shv-synthetic-metrics-v1',subjects,facts};
  },close:()=>db.close()
 };
}

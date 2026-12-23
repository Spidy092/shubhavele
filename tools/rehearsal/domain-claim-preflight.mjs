// REQ-067 isolated dependency. Deliberately no fetch(), DNS, provider, request
// parser, customer session, production database binding or public route.
// Evidence objects and actor are TRUSTED inputs from synthetic fixture adapters;
// accepting them directly from a browser would be an authorization vulnerability.
const keys=(o,k)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const id=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,96}$/.test(s)&&!/\s/.test(s);
const site=s=>id(s)&&s.length>=16;
const time=n=>Number.isSafeInteger(n)&&n>=0;
const host=s=>typeof s==='string'&&s.length<=253&&s.endsWith('.test')&&s.split('.').every(l=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l)&&!l.startsWith('xn--'));
const overlap=(a,b)=>a===b||a.endsWith('.'+b)||b.endsWith('.'+a);
const configKeys=['kind','namespace','platformHost','edgeHost','retirement','maxProofAgeMs'];
const actorKeys=['kind','tenant','site','actor','authorizedUntil'];
const cmdKeys=['verb','host','request','expectedRevision','mapping'];
const proofKeys=['kind','host','tenant','site','request','verified','method','observedAt','validUntil'];
const providerKeys=['kind','hostname','mapping','hostnameStatus','sslStatus','dnsTarget','observedAt'];
const hidden=()=>({status:'unavailable'});
const configOK=c=>keys(c,configKeys)&&c.kind==='synthetic-domain-preflight-v1'&&id(c.namespace)&&host(c.platformHost)&&host(c.edgeHost)&&!overlap(c.platformHost,c.edgeHost)&&c.retirement==='hold-no-reuse'&&time(c.maxProofAgeMs)&&c.maxProofAgeMs>0;
const actorOK=(a,n)=>time(n)&&keys(a,actorKeys)&&a.kind==='synthetic-domain-manager'&&id(a.tenant)&&site(a.site)&&id(a.actor)&&time(a.authorizedUntil)&&a.authorizedUntil>n;
const record=(a,verb,revision)=>({status:'recorded',verb,revision,platformUrl:a});
function ownerOK(c,p,a,q,n){
 return keys(p,proofKeys)&&p.kind==='synthetic-authoritative-owner-proof'&&p.verified===true&&p.method==='txt-fixture'&&
  p.host===q.host&&p.tenant===a.tenant&&p.site===a.site&&p.request===q.request&&
  time(p.observedAt)&&time(p.validUntil)&&p.observedAt<=n&&p.validUntil>n&&n-p.observedAt<=c.maxProofAgeMs&&p.validUntil-p.observedAt<=c.maxProofAgeMs;
}
function edgeOK(c,p,h,m,n){
 return keys(p,providerKeys)&&p.kind==='synthetic-authoritative-provider-readback'&&p.hostname===h&&p.mapping===m&&
  p.hostnameStatus==='active'&&p.sslStatus==='active'&&p.dnsTarget===c.edgeHost&&p.observedAt===n;
}

export const isolatedDomainSchema=`
CREATE TABLE IF NOT EXISTS domain_preflight_settings(
 key INTEGER PRIMARY KEY CHECK(key=1), settings TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS domain_preflight_registry(
 host TEXT PRIMARY KEY NOT NULL, tenant TEXT NOT NULL, site TEXT NOT NULL,
 mapping TEXT UNIQUE NOT NULL, revision INTEGER NOT NULL CHECK(revision>0),
 state TEXT NOT NULL CHECK(state IN ('attached','detached')),
 proof_at INTEGER NOT NULL, proof_until INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 CHECK(proof_at<proof_until)
) STRICT;
CREATE TABLE IF NOT EXISTS domain_preflight_receipts(
 request TEXT PRIMARY KEY NOT NULL, host TEXT NOT NULL REFERENCES domain_preflight_registry(host),
 tenant TEXT NOT NULL, site TEXT NOT NULL, actor TEXT NOT NULL, verb TEXT NOT NULL,
 mapping TEXT NOT NULL, revision INTEGER NOT NULL
) STRICT;`;

// Create only with a disposable Node SQLite handle and explicit rehearsal
// policy. The namespace/target/retirement rules cannot silently change on reopen.
export function createDomainPreflight(db,config){
 if(!configOK(config))throw new Error('invalid-synthetic-domain-config');
 const c=Object.freeze(Object.fromEntries(configKeys.map(k=>[k,config[k]])));
 const safeHost=h=>host(h)&&!overlap(h,c.platformHost)&&!overlap(h,c.edgeHost);
 const url=a=>'https://'+c.platformHost+'/i/'+a.site+'/';
 const owns=(row,a)=>row?.tenant===a.tenant&&row?.site===a.site;
 const load=h=>db.prepare('SELECT * FROM domain_preflight_registry WHERE host=?').get(h);
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
 db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000');
 tx(()=>{
  // Refuse accidental use of an existing application database. This marker is
  // deliberately independent of the hosted migrations and other rehearsals.
  const marker=0x53484443; // SHDC, synthetic hosting domain claim
  const appId=db.prepare('PRAGMA application_id').get().application_id;
  const objects=db.prepare("SELECT type,name FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all();
  const expected=['domain_preflight_receipts','domain_preflight_registry','domain_preflight_settings'];
  if(appId===0&&objects.length===0){
   db.exec('PRAGMA application_id='+marker);
   db.exec(isolatedDomainSchema);
  }else if(appId!==marker||objects.length!==expected.length||objects.some((r,i)=>r.type!=='table'||r.name!==expected[i])){
   throw new Error('not-an-isolated-domain-database');
  }
  const text=JSON.stringify(c);
  db.prepare('INSERT INTO domain_preflight_settings(key,settings) VALUES(1,?) ON CONFLICT(key) DO NOTHING').run(text);
  if(db.prepare('SELECT settings FROM domain_preflight_settings WHERE key=1').get()?.settings!==text)throw new Error('synthetic-domain-config-conflict');
 });
 return Object.freeze({
  // A failed claim/renewal only reports the known, independent platform URL.
  // Receipt replay acknowledges the historic operation; it cannot serve a domain.
  change(a,q,n,evidence){
   if(!actorOK(a,n))return hidden();
   const fallback={status:'not-applied',platformUrl:url(a)};
   if(!keys(q,cmdKeys)||!['claim','refresh','detach'].includes(q.verb)||!safeHost(q.host)||!id(q.request)||!id(q.mapping)||
      !time(q.expectedRevision)||q.expectedRevision>=Number.MAX_SAFE_INTEGER||
      (q.expectedRevision===0)!==(q.verb==='claim'))return fallback;
   return tx(()=>{
    const previous=db.prepare('SELECT * FROM domain_preflight_receipts WHERE request=?').get(q.request);
    if(previous){
      return owns(previous,a)&&previous.actor===a.actor&&previous.host===q.host&&previous.mapping===q.mapping&&
       previous.verb===q.verb&&previous.revision===q.expectedRevision+1
        ?record(url(a),q.verb,previous.revision):fallback;
    }
    const current=load(q.host);
    if(q.verb==='claim'){
      if(current||db.prepare('SELECT 1 FROM domain_preflight_registry WHERE mapping=?').get(q.mapping))return fallback;
    }else if(!owns(current,a)||current.state!=='attached'||current.mapping!==q.mapping||
        current.revision!==q.expectedRevision||current.updated_at>n)return fallback;
    // Detach is a corrective action by an already-authorized domain manager;
    // it must work even during DNS/cert outage and owner-proof expiration.
    if(q.verb!=='detach'){
      if(!keys(evidence,['ownership','provider'])||!ownerOK(c,evidence.ownership,a,q,n)||!edgeOK(c,evidence.provider,q.host,q.mapping,n))return fallback;
      if(current&&evidence.ownership.observedAt<=current.proof_at)return fallback;
    }
    const revision=q.expectedRevision+1;
    if(q.verb==='claim'){
      db.prepare('INSERT INTO domain_preflight_registry VALUES(?,?,?,?,?,?,?,?,?)')
        .run(q.host,a.tenant,a.site,q.mapping,revision,'attached',evidence.ownership.observedAt,evidence.ownership.validUntil,n);
    }else if(q.verb==='refresh'){
      db.prepare('UPDATE domain_preflight_registry SET revision=?,proof_at=?,proof_until=?,updated_at=? WHERE host=?')
        .run(revision,evidence.ownership.observedAt,evidence.ownership.validUntil,n,q.host);
    }else{
      db.prepare("UPDATE domain_preflight_registry SET state='detached',revision=?,updated_at=? WHERE host=?")
        .run(revision,n,q.host);
    }
    db.prepare('INSERT INTO domain_preflight_receipts VALUES(?,?,?,?,?,?,?,?)')
      .run(q.request,q.host,a.tenant,a.site,a.actor,q.verb,q.mapping,revision);
    return record(url(a),q.verb,revision);
   });
  },
  // This is a readiness preflight for a manager, NOT a guest router. The
  // provider snapshot must represent the current simulated observation instant.
  // Never interpret an earlier successful claim, or stale 'active', as readiness.
  inspect(a,h,n,p){
   if(!actorOK(a,n))return hidden();
   const unavailable={status:'unavailable',platformUrl:url(a)};
   if(!safeHost(h))return unavailable;
   const row=load(h);
   if(!owns(row,a))return unavailable;
   if(row.state==='detached')return {status:'detached',platformUrl:url(a),revision:row.revision};
   if(n<row.updated_at||n<row.proof_at||n>=row.proof_until||!edgeOK(c,p,h,row.mapping,n))return {status:'not-ready',platformUrl:url(a),revision:row.revision};
   return {status:'synthetic-ready',platformUrl:url(a),revision:row.revision};
  },
 });
}

// Local-only, request-scoped projection. No source bytes, identity, URL, guest token or billing fields.
// Constructor requires a query-only SQLite connection. No commit/transfer operation exists.
const pos = n => Number.isSafeInteger(n) && n>0;
const gates = Object.freeze({
 'source-review':'Request a separate source review of this revision.',
 'destination-review':'Request a separate destination review of this revision.',
 'hosting-continuity':'Verify remaining hosting and paid terms separately without changing the current site.',
 'device-access':'Document the device freeze and replacement access plan.',
 'review-authority':'Review how current proof and approval authority will be frozen.',
 'private-links':'Verify how old private review links would be revoked.',
 'retention':'Review remaining obligations, withdrawn consent and deletion dates.',
 'custom-domain':'Revalidate domain control separately; do not transfer DNS.'
});
const categories = new Set(['invitation-content','ceremony-content','licensed-finished-art']);
const excluded = Object.freeze([
 'unrelated-clients','studio-only-notes','wholesale-invoices','payer-identity-and-financial-history',
 'unlicensed-assets','private-originals','facial-records-and-selfies','guest-identities','device-credentials',
 'review-links-and-authority','raw-approval-history','domain-ownership','unclassified-material'
]);
const ok = x=>({status:200,body:x});
const unavailable = ()=>({status:404,body:{error:'Not available'}});
const retry = ()=>({status:503,body:{error:'Preflight unavailable. Keep existing custody and try again.'}});
export function createCustodyPreflight({db,resolveScope,now=Date.now}={}) {
 if(!db||typeof resolveScope!=='function'||typeof now!=='function'||db.prepare('PRAGMA query_only').get().query_only!==1)
    throw new TypeError('A query-only connection and trusted scope resolver are required');
 return async function preview({session,project,destination,expectedRevision}={}) {
    // Exact destination is a part of the scope; a reviewer/payer/device identity alone is never accepted.
    if(!pos(project)||!pos(destination)||(expectedRevision!==undefined&&!pos(expectedRevision)))return unavailable();
    let grant;try { grant=await resolveScope(session); } catch {return retry();}
    if(!grant||grant.operation!=='custody.preflight.read'||grant.project!==project||grant.destination!==destination||
       !pos(grant.subject)||!pos(grant.source)||grant.source===destination)return unavailable();
    let tx=false;
    try {
      if(db.prepare('PRAGMA query_only').get().query_only!==1)return retry();
      db.exec('BEGIN');tx=true;const at=now();
      if(!Number.isSafeInteger(at))return retry();
      const p=db.prepare(`SELECT p.revision,p.domain_mode,p.inventory_complete FROM cp_project p
        JOIN cp_context c ON c.project=p.project WHERE p.source=? AND p.project=? AND c.destination=?
        AND c.subject=? AND c.start<=? AND c.end>? AND c.revoked=0`).get(grant.source,project,destination,grant.subject,at,at);
      if(!p)return unavailable();
      if(expectedRevision!==undefined&&expectedRevision!==p.revision)return {status:409,body:{error:'Source snapshot changed. Run a new preflight and review the new version.'}};
      const reviewed=new Set(db.prepare(`SELECT r.gate,r.attesting_workspace FROM cp_review r
        JOIN cp_attestor a ON a.project=r.project AND a.destination=r.destination
          AND a.gate=r.gate AND a.attestor=r.attesting_workspace
        WHERE r.project=? AND r.destination=? AND r.revision=? AND r.start<=? AND r.end>? AND r.revoked=0
          AND r.start>=a.start AND a.start<=? AND a.end>? AND a.revoked=0`).all(project,destination,p.revision,at,at,at,at)
        .filter(x=>x.gate==='source-review' ? x.attesting_workspace===grant.source :
          x.gate==='destination-review' ? x.attesting_workspace===destination : true).map(x=>x.gate));
      const issues=[];
      if(!p.inventory_complete)issues.push({code:'inventory-incomplete',remedy:'Complete the scoped inventory; do not infer a complete manifest from missing records.'});
      if(p.domain_mode==='unreviewed')issues.push({code:'domain-mode-undetermined',remedy:'Determine the project domain relationship separately.'});
      for(const [code,remedy] of Object.entries(gates))if((code!=='custom-domain'||p.domain_mode==='custom')&&!reviewed.has(code))issues.push({code,remedy});
      // Never select source names, photo keys, private category labels, financial details or guest contents.
      // Every candidate, even text, needs an active permission for *this* purpose, destination and asset revision.
      const known=[...categories],vari=known.map(()=>'?').join(',');
      const rows=db.prepare(`SELECT i.slot,i.version,i.category,i.required,
        EXISTS(SELECT 1 FROM cp_right r WHERE r.project=i.project AND r.slot=i.slot AND r.asset_version=i.version
          AND r.destination=? AND r.use_code='custody-candidate' AND r.start<=? AND r.end>? AND r.revoked=0) AS eligible
        FROM cp_inventory i WHERE i.project=? AND i.category IN (${vari}) ORDER BY i.slot`).all(destination,at,at,project,...known);
      const eligible=rows.filter(row=>row.eligible).map(row=>({slot:row.slot,version:row.version,category:row.category}));
      if(rows.some(row=>row.required&&!row.eligible))issues.push({code:'required-permission-missing',remedy:'Replace or clear required content for this destination/version, then rerun the preflight.'});
      if(!eligible.length)issues.push({code:'no-eligible-content',remedy:'Review scope and rights; no transferable candidate is identified.'});
      // A required unknown or private asset blocks the manifest without revealing its class or identifiers.
      if(db.prepare(`SELECT 1 AS held FROM cp_inventory WHERE project=? AND required=1 AND category NOT IN (${vari}) LIMIT 1`).get(project,...known))
        issues.push({code:'required-exclusion',remedy:'Prepare an allowed substitute for a required dependency or remove its requirement; no private material is included.'});
      return ok({action:'preview-only',revision:p.revision,state:issues.length?'on-hold':'ready-for-separate-review',candidates:eligible,
        excluded:[...excluded],issues,financialAttribution:'retained-at-source',currentSite:'unchanged',grantsTransferred:false,domainTransferred:false});
    } catch {return retry();} finally {if(tx)db.exec('ROLLBACK');}
 };
}

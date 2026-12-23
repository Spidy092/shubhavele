// Disposable service: exact synthetic mark recipe only; no arbitrary bytes, client
// file paths, free text, actual licensed media, network route or publication changes.
import {createHash} from 'node:crypto';
const positive=n=>Number.isSafeInteger(n)&&n>0;
const strict=(value,keys)=>value&&Object.getPrototypeOf(value)===Object.prototype&&
  Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const marks=new Set(['disc','line','diamond']),tones=new Set(['ink','gold','ivory']);
const error=(status,message)=>({status,body:{error:message}});
const denied=()=>error(404,'Not available');
const stale=()=>error(409,'The draft or library changed. Reload and explicitly retry.');
const held=()=>error(409,'This dependency requires current approval. Review or replace it; existing frozen work stays unchanged.');
const invalid=()=>error(422,'Invalid synthetic brand value');
const ok=(body,status=200)=>({status,body});
export function syntheticBrandToken(input) {
  if(!strict(input,['mark','tone','weight'])||!marks.has(input.mark)||!tones.has(input.tone)||
    !Number.isInteger(input.weight)||input.weight<1||input.weight>5)throw new TypeError('Invalid synthetic mark recipe');
  const recipe=JSON.stringify({mark:input.mark,tone:input.tone,weight:input.weight});
  return {recipe,digest:createHash('sha256').update('shubhavele.synthetic-brand.v1\n'+recipe).digest('hex')};
}
export function createBrandLibrary({db,resolveIdentity,now=Date.now}={}) {
  if(!db||typeof resolveIdentity!=='function'||db.prepare('PRAGMA foreign_keys').get().foreign_keys!==1)
    throw new TypeError('Isolated DB with foreign keys and trusted verified identity required');
  const sql=(s,...args)=>db.prepare(s).get(...args);
  const all=(s,...args)=>db.prepare(s).all(...args);
  const run=(s,...args)=>db.prepare(s).run(...args);
  function grant({studio,project,subject,operation,at}){
    return !!sql('SELECT 1 AS a FROM bl_authority WHERE studio=? AND project=? AND subject=? AND operation=? AND starts<=? AND ends>? AND revoked=0',
      studio,project,subject,operation,at,at);
  }
  function project({studio,project}){return sql('SELECT revision FROM bl_project WHERE studio=? AND project=?',studio,project);}
  function asset({studio,asset}){return sql('SELECT retired FROM bl_asset WHERE studio=? AND asset=?',studio,asset);}
  function permitted({studio,project,asset,version,at,purpose}){
    return !!sql('SELECT 1 FROM bl_right WHERE studio=? AND project=? AND asset=? AND version=? AND purpose=? AND starts<=? AND ends>? AND revoked=0',
      studio,project,asset,version,purpose,at,at);
  }
  const mutable=(ctx,row)=>{
    if(!row||asset({...ctx,asset:row.asset})?.retired!==0||!permitted({...ctx,asset:row.asset,version:row.version,purpose:'draft'}))return false;
    const pinned=sql('SELECT digest,recipe FROM bl_version WHERE studio=? AND asset=? AND version=?',ctx.studio,row.asset,row.version);
    if(!pinned)return false;
    integrity(pinned);
    return true;
  };
  const revisions=ctx=>all('SELECT slot,asset,version FROM bl_pin WHERE studio=? AND project=? ORDER BY slot',ctx.studio,ctx.project);
  function advance(ctx,expectedRevision){return run('UPDATE bl_project SET revision=revision+1 WHERE studio=? AND project=? AND revision=?',ctx.studio,ctx.project,expectedRevision).changes===1;}
  // Resolve session before entering synchronous transaction, but recheck grants and time
  // within the transaction. Request IDs never mint identity or operation authority.
  async function operate(request,operation,scoped,write,fn){
    if(!positive(request?.studio)||(scoped?!positive(request.project):request.project!==0))return denied();
    let who;try{who=await resolveIdentity(request.session);}catch{return error(503,'Identity unavailable');}
    if(who?.verified!==true||!positive(who.subject))return denied();
    let active=false;
    try{
      db.exec(write?'BEGIN IMMEDIATE':'BEGIN');active=true;
      const at=now();if(!Number.isSafeInteger(at))return error(503,'Clock unavailable');
      const ctx={studio:request.studio,project:request.project,subject:who.subject,at};
      if(!grant({...ctx,operation})||(scoped&&!project(ctx)))return denied();
      const response=fn(ctx);
      if(write&&(response.status===200||response.status===201)){db.exec('COMMIT');active=false;}
      return response;
    }catch{return error(503,'Library unavailable. The action was not confirmed; inspect before retry.');}
    finally{if(active)db.exec('ROLLBACK');}
  }
  const integrity=row=>{const raw=JSON.parse(row.recipe),value=syntheticBrandToken(raw);if(value.digest!==row.digest||value.recipe!==row.recipe)throw new Error('Digest mismatch');return raw};
  return {
    registerVersion(request){return operate(request,'brand.version.write',false,true,ctx=>{
      if(!positive(request.asset)||!Number.isSafeInteger(request.expectedVersion)||request.expectedVersion<0)return invalid();
      let token;try{token=syntheticBrandToken(request.recipe);}catch{return invalid();}
      const a={...ctx,asset:request.asset};if(asset(a)?.retired!==0)return denied();
      const allowed=sql('SELECT 1 FROM bl_intake WHERE studio=? AND asset=? AND digest=? AND starts<=? AND ends>? AND revoked=0',ctx.studio,request.asset,token.digest,ctx.at,ctx.at);
      if(!allowed)return held();
      const latest=sql('SELECT coalesce(max(version),0) AS version FROM bl_version WHERE studio=? AND asset=?',ctx.studio,request.asset).version;
      if(latest!==request.expectedVersion)return stale();
      run('INSERT INTO bl_version VALUES(?,?,?,?,?,?)',ctx.studio,request.asset,latest+1,token.digest,token.recipe,ctx.at);
      return ok({asset:request.asset,version:latest+1,digest:token.digest},201);
    })},
    listReusable(request){return operate(request,'brand.list',true,false,ctx=>{
      const rows=all(`SELECT v.asset,v.version,v.digest FROM bl_version v JOIN bl_asset a USING(studio,asset)
         JOIN bl_right r ON (r.studio,r.asset,r.version)=(v.studio,v.asset,v.version)
         WHERE v.studio=? AND r.project=? AND r.purpose='draft' AND r.starts<=? AND r.ends>? AND r.revoked=0 AND a.retired=0
         ORDER BY v.asset,v.version LIMIT 201`,ctx.studio,ctx.project,ctx.at,ctx.at);
      if(rows.length>200)return error(409,'Narrow the approved synthetic library before continuing.');
      return ok({versions:rows.map(({asset,version,digest})=>({asset,version,digest}))});
    })},
    setPin(request){return operate(request,'brand.pin.write',true,true,ctx=>{
      if(![request.asset,request.version,request.slot,request.expectedRevision].every(positive)||request.slot>64)return invalid();
      if(project(ctx).revision!==request.expectedRevision)return stale();
      if(!mutable(ctx,{asset:request.asset,version:request.version}))return held();
      if(!advance(ctx,request.expectedRevision))return stale();
      run(`INSERT INTO bl_pin VALUES(?,?,?,?,?) ON CONFLICT(studio,project,slot) DO UPDATE SET asset=excluded.asset,version=excluded.version`,
        ctx.studio,ctx.project,request.slot,request.asset,request.version);
      return ok({revision:request.expectedRevision+1});
    })},
    freezeDependencyReceipt(request){return operate(request,'brand.freeze',true,true,ctx=>{
      if(!positive(request.expectedRevision))return invalid();
      if(project(ctx).revision!==request.expectedRevision)return stale();
      const pins=revisions(ctx);if(!pins.length||pins.some(row=>!mutable(ctx,row)))return held();
      if(sql('SELECT 1 FROM bl_frozen WHERE studio=? AND project=? AND revision=?',ctx.studio,ctx.project,request.expectedRevision))
        return ok({receiptRevision:request.expectedRevision,state:'dependency-snapshot-only'});
      run('INSERT INTO bl_frozen VALUES(?,?,?)',ctx.studio,ctx.project,request.expectedRevision);
      for(const row of pins)run('INSERT INTO bl_frozen_pin VALUES(?,?,?,?,?,?)',ctx.studio,ctx.project,request.expectedRevision,row.slot,row.asset,row.version);
      return ok({receiptRevision:request.expectedRevision,state:'dependency-snapshot-only'},201);
    })},
    inspectReceipt(request){return operate(request,'brand.receipt.read',true,false,ctx=>{
      if(!positive(request.revision))return invalid();
      if(!sql('SELECT 1 FROM bl_frozen WHERE studio=? AND project=? AND revision=?',ctx.studio,ctx.project,request.revision))return denied();
      const pins=all(`SELECT p.slot,p.asset,p.version,v.digest,v.recipe FROM bl_frozen_pin p JOIN bl_version v USING(studio,asset,version)
         WHERE p.studio=? AND p.project=? AND p.revision=? ORDER BY p.slot`,ctx.studio,ctx.project,request.revision);
      return ok({receiptRevision:request.revision,pins:pins.map(row=>{integrity(row);return {
        slot:row.slot,asset:row.asset,version:row.version,digest:row.digest,eligibleForNewDraft:mutable(ctx,row)};})});
    })},
    retireAsset(request){return operate(request,'brand.retire',false,true,ctx=>{
      if(!positive(request.asset))return invalid();
      const a={...ctx,asset:request.asset};if(!asset(a))return denied();
      run('UPDATE bl_asset SET retired=1 WHERE studio=? AND asset=?',ctx.studio,request.asset);
      return ok({state:'retired-for-new-use',retainedVersions:true});
    })},
    cloneBrandPinsIntoEmptyProject(request){return operate(request,'brand.clone.into',true,true,ctx=>{
      if(![request.sourceProject,request.sourceRevision,request.expectedRevision].every(positive)||ctx.project===request.sourceProject)return invalid();
      if(!grant({...ctx,project:request.sourceProject,operation:'brand.clone.from'})||!project({...ctx,project:request.sourceProject}))return denied();
      // This is not a client/site clone API. It accepts an independently provisioned empty target;
      // an earlier populated (or previously used) target is never overwritten.
      if(project(ctx).revision!==request.expectedRevision||request.expectedRevision!==1||revisions(ctx).length)return stale();
      if(!sql('SELECT 1 FROM bl_frozen WHERE studio=? AND project=? AND revision=?',ctx.studio,request.sourceProject,request.sourceRevision))return denied();
      const pins=all('SELECT slot,asset,version FROM bl_frozen_pin WHERE studio=? AND project=? AND revision=? ORDER BY slot',
        ctx.studio,request.sourceProject,request.sourceRevision);
      if(!pins.length||pins.some(row=>!mutable(ctx,row)||!permitted({...ctx,project:request.sourceProject,asset:row.asset,version:row.version,purpose:'reuse-source'})))return held();
      if(!advance(ctx,request.expectedRevision))return stale();
      for(const row of pins)run('INSERT INTO bl_pin VALUES(?,?,?,?,?)',ctx.studio,ctx.project,row.slot,row.asset,row.version);
      return ok({revision:request.expectedRevision+1,state:'brand-only-draft',dependencyCount:pins.length});
    })},
    exportSyntheticToken(request){return operate(request,'brand.token.export',true,false,ctx=>{
      if(!positive(request.asset)||!positive(request.version))return invalid();
      if(!mutable(ctx,{asset:request.asset,version:request.version})||
         !permitted({...ctx,asset:request.asset,version:request.version,purpose:'export-synthetic-token'}))return held();
      const row=sql('SELECT digest,recipe FROM bl_version WHERE studio=? AND asset=? AND version=?',ctx.studio,request.asset,request.version);
      return row?ok({type:'synthetic-mark-v1',digest:row.digest,token:integrity(row)}):denied();
    })}
  };
}

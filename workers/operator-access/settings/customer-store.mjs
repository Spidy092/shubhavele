import {createSettingsPublisher} from './customer-publication.mjs';
import {CUSTOMER_PLANNING_SETTING_KEYS} from '../../application/customer-planning.mjs';
import {ASSISTED_SUGGESTION_KEYS} from '../../../src/studio/assisted-suggestion-review.mjs';

const lists=new Map([['planning',CUSTOMER_PLANNING_SETTING_KEYS],['suggestions',ASSISTED_SUGGESTION_KEYS]]);
const draft='registrationDraft';
const known=g=>lists.has(g)||g===draft;
const latest='SELECT revision,payload,recorded_at FROM customer_policy_publications WHERE kind=? ORDER BY revision DESC LIMIT 1';
const primary=db=>db.withSession ? db.withSession('first-primary') : db;
const object=v=>v!==null && typeof v==='object' && !Array.isArray(v);
const sameKeys=(a,b)=>Object.keys(a).length===b.length && b.every(k=>Object.hasOwn(a,k));

function publication(group, payload, observedAt) {
  if(group===draft) return {group,registrationDraft:{...payload,observedAt}};
  return {group,observedAt,settings:payload};
}

// Private read binding. Never return the original settings record or actor.
export function publishedCustomerSettings(env) {
  return createSettingsPublisher(async ({group})=>{
    if(env?.CUSTOMER_POLICY_PUBLICATION!=='enabled' ||
       env.OPERATOR_BUSINESS_SETTINGS_ENABLED!=='true' || !known(group))return null;
    const row=await primary(env.DB).prepare(latest).bind(group).first();
    if(!row)return null;
    const observedAt=Date.now();
    if(row.recorded_at>observedAt)return null;
    return publication(group,JSON.parse(row.payload),observedAt);
  });
}

async function validate(group,value,previous,revision,now) {
  if(!object(value))return null;
  let payload;
  if(group===draft){
    if(value.enabled===false && sameKeys(value,['enabled']))return {enabled:false,revision,recordedAt:now};
    payload={...value,revision,recordedAt:now};
  }else{
    const keys=lists.get(group);
    if(!sameKeys(value,keys))return null;
    payload=keys.map(key=>{
      const old=previous?.find(r=>r.key===key);
      return old && old.value===value[key] ? old : {key,value:value[key],revision,recordedAt:now};
    });
  }
  // Use the same allowlist, value types and limit checks as the consumer.
  const checked=await createSettingsPublisher(()=>publication(group,payload,now))
    .readPublished({group,requestReceivedAt:now});
  if(!checked)return null;
  if(group!==draft)return checked.rows;
  const {observedAt,recordedAt,revision:rev,...terms}=checked;
  return sameKeys(value,Object.keys(terms)) ? {...terms,revision:rev,recordedAt} : null;
}

// Called only after the existing private handler validates the owner envelope.
// Authorization is re-evaluated by SQLite at the actual insert, together
// with expected-revision comparison and the mandatory audit trigger.
export async function customerSettingsAction(env,b,grantSql,json) {
  const error=(code,status)=>json({error:code},status);
  const edit=b.action==='publishCustomerPolicy';
  const fields=['action','subject','issuedAt','expiresAt','group'];
  if(edit)fields.push('expectedRevision','operation','value');
  if(!sameKeys(b,fields)||!known(b.group)||edit&&(
    !Number.isSafeInteger(b.expectedRevision)||b.expectedRevision<0||
    b.expectedRevision>=Number.MAX_SAFE_INTEGER||typeof b.operation!=='string'||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(b.operation)))
    return error('invalid_settings_request',400);
  try{
    const db=env.DB;
    const scope=[b.subject,edit?'settings.edit':'settings.read',b.issuedAt,b.issuedAt,b.expiresAt];
    const now=Date.now();
    const [audit,read]=await db.batch([
      db.prepare(`INSERT INTO operator_audit_log(event_type,actor_subject,target_subject,action,reason,recorded_at)
        SELECT 'authorize_allow',?,?,'dashboard.read',?,? WHERE EXISTS (${grantSql})`)
        .bind(b.subject,b.subject,'customer_policy_'+b.action,now,...scope),
      db.prepare(latest.replace('WHERE kind=?',`WHERE kind=? AND EXISTS (${grantSql})`)).bind(b.group,...scope)
    ]);
    if(!audit.success||!read.success||audit.meta.changes!==1)return error('settings_scope_required',403);
    const prior=read.results[0];
    const revision=prior?.revision??0;
    const old=prior?JSON.parse(prior.payload):null;
    if(!edit)return json({group:b.group,revision,publication:old});
    if(revision!==b.expectedRevision)return error('setting_revision_conflict',409);
    const value=await validate(b.group,b.value,old,revision+1,now);
    if(!value)return error('invalid_setting_value',400);
    const result=await db.prepare(`INSERT INTO customer_policy_publications(kind,revision,payload,actor,operation,recorded_at)
      SELECT ?,?,?,?,?,? WHERE EXISTS (${grantSql})
      AND COALESCE((SELECT MAX(revision) FROM customer_policy_publications WHERE kind=?),0)=?
      AND NOT EXISTS(SELECT 1 FROM customer_policy_publications WHERE operation=?)
      RETURNING kind,revision`)
      .bind(b.group,revision+1,JSON.stringify(value),b.subject,b.operation,now,...scope,b.group,revision,b.operation).all();
    // D1 changes includes the audit trigger. Only the inserted row is the acknowledgement.
    if(!result.success)return error('settings_unavailable',503);
    if(result.results?.length!==1||result.results[0].kind!==b.group||
       result.results[0].revision!==revision+1)return error('publication_not_committed',409);
    return json({group:b.group,revision:revision+1},201);
  }catch{return error('settings_unavailable',503);}
}

// Customer planning is a private, optional, engineering-local manual tool.
// This consumes an explicitly trusted coherent public-value projection, not
// an operator settings route/database, and no browser-supplied config or role.
export const CUSTOMER_PLANNING_MODULES=Object.freeze(['tasks','seating','accommodation','budgets']);
const fail=(status,code)=>{throw Object.assign(new Error(code),{status,code});};
const record=x=>Boolean(x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x)));
const keys=(x,list)=>record(x)&&Object.keys(x).sort().join(',')===list.slice().sort().join(',');
const positive=n=>Number.isSafeInteger(n)&&n>0;
const nonnegative=n=>Number.isSafeInteger(n)&&n>=0;
const time=n=>nonnegative(n)&&n<=8640000000000000;
const nullablePositive=n=>n===null||positive(n);
const precision=n=>nonnegative(n)&&n<=9; // explicit technical representation bound; no default or chosen currency
const currency=x=>typeof x==='string'&&/^[A-Z]{3}$/.test(x);
const id=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
const itemId=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x);
const opaque=x=>typeof x==='string'&&x.length>0&&x.length<=256;
const configRef=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const hash=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
const known=m=>CUSTOMER_PLANNING_MODULES.includes(m);
const fields=m=>m==='budgets'?['enabled','entry_limit','label_limit','currency','minor_unit_precision','amount_limit_minor']:['enabled','entry_limit','label_limit'];
const setting=(m,f)=>'planning.'+m+'_'+f;
// Proposed names are not yet actual SYS settings keys/authorization. Every
// key must be present in one trusted current read, including explicit nulls.
export const CUSTOMER_PLANNING_SETTING_KEYS=Object.freeze(CUSTOMER_PLANNING_MODULES.flatMap(m=>fields(m).map(f=>setting(m,f))));
const invalid=()=>({ok:false,error:'planning_configuration_unavailable'});
function validValue(k,v){
 if(k.endsWith('_enabled'))return typeof v==='boolean';
 if(k.endsWith('_currency'))return v===null||currency(v);
 if(k.endsWith('_minor_unit_precision'))return v===null||precision(v);
 return nullablePositive(v);
}
// The trusted producer establishes coherent/latest rows; receipt shape alone
// does not. Require an actual fresh observation in the current server call,
// without inventing a TTL. Stable refs exclude the per-request observedAt.
export async function normalizeCustomerPlanningPolicy(input,{requestReceivedAt,now}={}){
 if(!time(requestReceivedAt)||!time(now)||requestReceivedAt>now||!keys(input,['observedAt','rows'])||
    !time(input.observedAt)||input.observedAt<requestReceivedAt||input.observedAt>now||!Array.isArray(input.rows)||input.rows.length!==CUSTOMER_PLANNING_SETTING_KEYS.length)return invalid();
 const current=new Map();
 for(const row of input.rows){
  if(!keys(row,['key','value','revision','recordedAt'])||!CUSTOMER_PLANNING_SETTING_KEYS.includes(row.key)||current.has(row.key)||!positive(row.revision)||!time(row.recordedAt)||row.recordedAt>input.observedAt||!validValue(row.key,row.value))return invalid();
  current.set(row.key,{key:row.key,revision:row.revision,value:row.value,recordedAt:row.recordedAt});
 }
 const modules={};
 for(const m of CUSTOMER_PLANNING_MODULES){
  const rows=fields(m).map(f=>current.get(setting(m,f)));
  if(rows.some(x=>!x))return invalid();
  const vals=Object.fromEntries(fields(m).map((f,i)=>[f,rows[i].value]));
  const configured=vals.enabled===true&&rows.slice(1).every(row=>row.value!==null);
  const state=!vals.enabled?'disabled':configured?'configured':'incomplete';
  modules[m]={state,...(configured?{configRef:await hash(JSON.stringify(['customer-planning-policy-v1',m,rows])),
   limits:{entryLimit:vals.entry_limit,labelLimit:vals.label_limit,...(m==='budgets'?{currency:vals.currency,minorUnitPrecision:vals.minor_unit_precision,amountLimitMinor:vals.amount_limit_minor}:{})}}:{})};
 }
 return {ok:true,observedAt:input.observedAt,modules};
}
export function customerPlanningLocalEnabled(env,request){
 if(env?.APP_ENV!=='development'||env.AUTH_LOCAL_DEV!=='true'||env.CUSTOMER_PLANNING_LOCAL!=='true'||!env.DB)return false;
 try{const o=new URL(env.APP_ORIGIN);return o.origin===env.APP_ORIGIN&&o.protocol==='https:'&&['localhost','127.0.0.1'].includes(o.hostname)&&new URL(request.url).origin===o.origin;}catch{return false;}
}
const stmt=(env,sql,...args)=>env.DB.prepare(sql).bind(...args);
// Existing ordinary native owner/session predicate, not a new role or proof
// of transferred/direct provenance. No invitation content or guest rows read.
const clock="CAST(unixepoch('subsec')*1000 AS INTEGER)";
const sessionFence=`EXISTS(SELECT 1 FROM session s JOIN user u ON u.id=s.userId WHERE s.id=? AND s.userId=? AND u.emailVerified=1 AND (CASE WHEN typeof(s.expiresAt) IN ('integer','real') THEN s.expiresAt ELSE CAST(unixepoch(s.expiresAt,'subsec')*1000 AS INTEGER) END)>${clock})`;
const invitationFence='EXISTS(SELECT 1 FROM invitations i WHERE i.id=? AND i.owner_id=?)';
const scopeArgs=o=>[o.invitationId,o.ownerId,o.sessionId,o.ownerId];
function requireInput(env,o,{module=true}={}){
 if(!customerPlanningLocalEnabled(env,o?.request))fail(404,'not_found');
 if(!opaque(o.ownerId)||!opaque(o.sessionId))fail(401,'verified_sign_in_required');
 if(!id(o.invitationId)||(module&&!known(o.module)))fail(400,'invalid_planning_request');
}
async function enforce(env,o){
 if(!(await stmt(env,'SELECT 1 AS ok WHERE '+sessionFence,o.sessionId,o.ownerId).first())?.ok)fail(401,'verified_sign_in_required');
 if(!(await stmt(env,'SELECT 1 AS ok WHERE '+invitationFence,o.invitationId,o.ownerId).first())?.ok)fail(404,'not_found');
}
async function scope(env,o,opts){requireInput(env,o,opts);await enforce(env,o);}
async function loadPolicy(o){
 if(typeof o.readPolicy!=='function')return invalid();
 // The SYS projection request requires no invitation, account, guest or
 // planning data. The trusted caller controls the injected server reader.
 const requestReceivedAt=Date.now();
 try{return await normalizeCustomerPlanningPolicy(await o.readPolicy({requestReceivedAt}),{requestReceivedAt,now:Date.now()});}catch{return invalid();}
}
const unavailable=state=>({available:false,state:state||'unavailable'});
const descriptor=(p,m)=>p.ok?p.modules[m]:null;
async function schemaReady(env){try{await stmt(env,'SELECT invitation_id,owner_id,module,selected,version,items_json,currency,minor_unit_precision,config_ref FROM customer_planning_modules LIMIT 0').all();return true;}catch{return false;}}
async function requireSchema(env){if(!await schemaReady(env))fail(503,'planning_storage_unavailable');}
export async function readCustomerPlanningCapabilities(env,o){
 await scope(env,o,{module:false});const p=await loadPolicy(o),ready=p.ok&&Object.values(p.modules).some(x=>x.state==='configured')&&await schemaReady(env),modules={};
 for(const m of CUSTOMER_PLANNING_MODULES){const d=descriptor(p,m);modules[m]=d?.state==='configured'&&ready?{available:true,state:'configured',configRef:d.configRef,limits:d.limits}:unavailable(d?.state==='configured'?'unavailable':d?.state);}
 await enforce(env,o);return {modules};
}
function shapeItems(m,items,limits=null){
 if(!Array.isArray(items)||limits&&items.length>limits.entryLimit)throw Error();
 const seen=new Set(),out=[];let total=0;
 const allowed=m==='tasks'?['id','label','done']:m==='budgets'?['id','label','amountMinor']:['id','label'];
 for(const x of items){
  if(!keys(x,allowed)||!itemId(x.id)||seen.has(x.id)||typeof x.label!=='string'||!x.label.trim()||/[\u0000-\u001F\u007F]/.test(x.label)||limits&&x.label.length>limits.labelLimit)throw Error();
  seen.add(x.id);
  if(m==='tasks'&&typeof x.done!=='boolean')throw Error();
  if(m==='budgets'){
   if(!nonnegative(x.amountMinor))throw Error();total+=x.amountMinor;
   if(!nonnegative(total)||limits&&total>limits.amountLimitMinor)throw Error();
  }
  out.push({id:x.id,label:x.label,...(m==='tasks'?{done:x.done}:m==='budgets'?{amountMinor:x.amountMinor}:{})});
 }
 return {items:out,total};
}
async function readRow(env,o){
 return stmt(env,`SELECT * FROM customer_planning_modules WHERE invitation_id=? AND owner_id=? AND module=? AND ${invitationFence} AND ${sessionFence}`,
  o.invitationId,o.ownerId,o.module,...scopeArgs(o)).first();
}
function rowData(row,o,d){
 if(!row)return {version:0,selected:false,items:[],total:0};
 try{
  if(row.invitation_id!==o.invitationId||row.owner_id!==o.ownerId||row.module!==o.module||!positive(row.version)||![0,1].includes(row.selected)||!configRef(row.config_ref))throw Error();
  if(o.module==='budgets'&&(row.currency!==d.limits.currency||row.minor_unit_precision!==d.limits.minorUnitPrecision))return null;
  if(o.module!=='budgets'&&(row.currency!==null||row.minor_unit_precision!==null))throw Error();
  const decoded=shapeItems(o.module,JSON.parse(row.items_json));
  if(JSON.stringify(decoded.items)!==row.items_json)throw Error();
  return {version:row.version,selected:row.selected===1,items:decoded.items,total:decoded.total};
 }catch{fail(503,'planning_storage_unavailable');}
}
function response(o,d,data){
 if(data===null)return unavailable('configuration_changed');
 let withinCurrentLimits=true;try{shapeItems(o.module,data.items,d.limits);}catch{withinCurrentLimits=false;}
 return {available:true,state:'configured',module:o.module,configRef:d.configRef,limits:d.limits,version:data.version,selected:data.selected,
  hasSavedItems:data.items.length>0,withinCurrentLimits,items:data.selected?data.items:[],...(o.module==='budgets'&&data.selected?{totalAmountMinor:data.total}:{})};
}
export async function readCustomerPlanning(env,o){
 await scope(env,o);const p=await loadPolicy(o),d=descriptor(p,o.module);
 if(d?.state!=='configured'){await enforce(env,o);return unavailable(d?.state);}
 await requireSchema(env);const row=await readRow(env,o),data=rowData(row,o,d);await enforce(env,o);
 return response(o,d,data);
}
export async function writeCustomerPlanning(env,o){
 await scope(env,o);
 if(!configRef(o.configRef)||!nonnegative(o.version)||!['select','save'].includes(o.action)||
    (o.action==='select'?typeof o.selected!=='boolean'||Object.hasOwn(o,'items'):!Array.isArray(o.items)||Object.hasOwn(o,'selected')))fail(400,'invalid_planning_request');
 const p=await loadPolicy(o),d=descriptor(p,o.module);
 if(d?.state!=='configured')fail(409,'planning_module_unavailable');
 if(d.configRef!==o.configRef)fail(409,'planning_configuration_changed');
 await requireSchema(env);const row=await readRow(env,o),before=rowData(row,o,d);
 if(before===null)fail(409,'planning_configuration_changed');
 if(before.version!==o.version)fail(409,'planning_version_changed');
 let selected=before.selected,items=before.items;
 if(o.action==='select')selected=o.selected;
 else{
  if(!selected)fail(409,'planning_module_not_selected');
  try{items=shapeItems(o.module,o.items,d.limits).items;}catch{fail(400,'invalid_planning_items');}
 }
 // Opt-out never changes data. Opt-in restores exact retained items even if
 // a later cap is lower; a deliberate save must satisfy the current limits.
 const changed=selected!==before.selected||JSON.stringify(items)!==JSON.stringify(before.items);
 const p2=await loadPolicy(o),d2=descriptor(p2,o.module);
 if(d2?.state!=='configured')fail(409,'planning_module_unavailable');
 if(d2.configRef!==d.configRef)fail(409,'planning_configuration_changed');
 // A current trusted settings read is rechecked immediately before the
 // private D1 CAS. No cross-store transaction or actual rollout is claimed.
 if(!changed){
  const latest=await readRow(env,o);await enforce(env,o);
  if((latest?.version??0)!==before.version)fail(409,'planning_version_changed');
  return response(o,d2,before);
 }
 const now=Date.now(),json=JSON.stringify(items),budget=o.module==='budgets';
 if(before.version===Number.MAX_SAFE_INTEGER)fail(409,'planning_version_changed');
 const written=before.version===0?await stmt(env,`INSERT INTO customer_planning_modules(invitation_id,owner_id,module,selected,version,items_json,currency,minor_unit_precision,config_ref,created_at,updated_at)
  SELECT ?,?,?,?,1,?,?,?,?,?,? WHERE ${invitationFence} AND ${sessionFence}
  ON CONFLICT(invitation_id,owner_id,module) DO NOTHING RETURNING *`,o.invitationId,o.ownerId,o.module,selected?1:0,json,budget?d2.limits.currency:null,budget?d2.limits.minorUnitPrecision:null,d2.configRef,now,now,...scopeArgs(o)).first():
 await stmt(env,`UPDATE customer_planning_modules SET selected=?,items_json=?,version=version+1,config_ref=?,updated_at=?
  WHERE invitation_id=? AND owner_id=? AND module=? AND version=? AND ${invitationFence} AND ${sessionFence} RETURNING *`,selected?1:0,json,d2.configRef,now,o.invitationId,o.ownerId,o.module,before.version,...scopeArgs(o)).first();
 await enforce(env,o);if(!written)fail(409,'planning_version_changed');
 return response(o,d2,rowData(written,o,d2));
}

import {compatibleRevisionPins} from './template-version.mjs';
// Development-only operator workflow. Payment and publication remain authoritative.
const day = 86400000;
const reject = (status,code) => { throw Object.assign(new Error(code), {status,code}); };
const conflict = () => reject(409,'commerce_state_changed');
const valid = ok => { if (!ok) reject(400,'invalid_commerce_input'); };
const version = /^test-[a-z0-9-]{1,40}$/;
const subject = /^[a-zA-Z0-9_-]{1,128}$/;
const isDays = n => Number.isInteger(n) && n >= 1 && n <= 36500;
const activeSQL = "SELECT * FROM commerce_events WHERE action IN ('activate','retire') ORDER BY seq DESC LIMIT 1";
const latest = (db,key) => db.prepare('SELECT * FROM commerce_events WHERE target=? ORDER BY seq DESC LIMIT 1').bind(key).first();

export function enabled(env) {
  return env.TEST_COMMERCE==='enabled' && env.APP_ENV==='development' && env.AUTH_LOCAL_DEV==='true' &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(env.APP_ORIGIN);
}

function available(terms,now) {
  return (terms.validFrom == null || now>=terms.validFrom) &&
    (terms.validUntil == null || now<terms.validUntil);
}

export async function checkoutEnvironment(env,now=Date.now()) {
  if (!enabled(env)) return env;
  const active = await env.DB.prepare(activeSQL).first();
  if (active?.action !== 'activate' || !available(JSON.parse(active.terms),now)) return {...env, TEST_HOSTING_OFFER:undefined, PAYMENT_PRICE_PAISA:undefined,
    retiredPrice:active ? String(JSON.parse(active.terms).amountPaisa) : undefined};
  const terms=JSON.parse(active.terms);
  return {...env, PAYMENT_PRICE_PAISA:String(terms.amountPaisa), commerceSequence:active.seq, saleEndsAt:terms.validUntil,
    TEST_HOSTING_OFFER:JSON.stringify({version:active.target,days:terms.days})};
}

// Caller identity alone never grants administrative privileges. The trusted
// binding must attest this particular session and operation on every request.
export async function authorize(request,env,user,action) {
  const deny = () => reject(403,'operator_access_required');
  if (!enabled(env) || user?.emailVerified!==true || !env.OPERATOR_ACCESS?.fetch ||
      new URL(request.url).origin!==env.APP_ORIGIN || !request.headers.get('Cookie')) deny();
  valid(['read','draft','submit','approve','activate','retire','subscribe','cancel','suspend','restore','renew'].includes(action));
  const response=await env.OPERATOR_ACCESS.fetch(new Request('https://operator.internal/authorize',{
    method:'POST',redirect:'error',headers:{Cookie:request.headers.get('Cookie'),'Content-Type':'application/json'},
    body:JSON.stringify({subject:user.id,action})}));
  if (response.status!==200) deny();
  const grant=await response.json();
  if(grant.subject!==user.id || grant.action!==action || grant.mfaVerified!==true ||
    !Number.isSafeInteger(grant.expiresAt) || grant.expiresAt<=Date.now()) deny();
}

// Return only current records. The audit window is intentionally independent.
export async function records(db,params,now=Date.now()) {
  const view=params.get('view'), page=params.get('page')??'0', q=params.get('q')??'';
  valid(['offers','subscriptions','hosting','designs','orders'].includes(view) &&
    /^(0|[1-9][0-9]{0,5})$/.test(page) && q.length<=128);
  const source=view==='orders' ?
    `SELECT o.id target,o.invitation_id invitation,o.revision_id revision,
      o.amount_paisa amountPaisa,o.hosting_offer offer,o.hosting_days days,
      o.state status,o.created_at deadline,
      (SELECT COUNT(*) FROM payment_captures c WHERE c.order_id=o.id) captures,
      EXISTS(SELECT 1 FROM entitlements e WHERE e.order_id=o.id AND e.invitation_id=o.invitation_id) entitled
      FROM payment_orders o WHERE o.created_at<=?1` :
    view==='designs' ?
    `SELECT COALESCE(json_extract(r.snapshot,'$.templateId'),'Unknown') target,
      json_extract(r.snapshot,'$._versions.template') template,
      json_extract(r.snapshot,'$._versions.schema') schema,
      json_extract(r.snapshot,'$._versions.renderer') renderer,
      COUNT(*) sites, COUNT(*) FILTER (WHERE l.expires_at<=?1) expired
      FROM publication_live l LEFT JOIN revisions r
        ON r.id=l.revision_id AND r.invitation_id=l.invitation_id
      WHERE l.kind='live' GROUP BY 1,2,3,4` :
    view==='hosting' ?
    `SELECT invitation_id target, generation, expires_at deadline,
      CASE WHEN expires_at<=?1 THEN 'expired' ELSE 'live' END status
      FROM publication_live WHERE kind='live' AND expires_at IS NOT NULL` :
    view==='subscriptions' ?
    `SELECT substr(target,9) target, json_extract(terms,'$.until') deadline,
      CASE WHEN action='cancel' THEN 'cancelled'
        WHEN json_extract(terms,'$.until')<=?1 THEN 'expired'
        WHEN action='suspend' THEN 'suspended' ELSE 'active' END status
      FROM commerce_events WHERE seq IN
        (SELECT MAX(seq) FROM commerce_events WHERE target GLOB 'account:*' GROUP BY target)` :
    `SELECT target,terms,CASE WHEN action='activate' AND seq<>(SELECT MAX(seq)
      FROM commerce_events WHERE action IN ('activate','retire')) THEN 'superseded'
      WHEN action IN ('activate','approve') AND json_extract(terms,'$.validUntil')<=?1 THEN 'expired'
      WHEN action='approve' AND json_extract(terms,'$.validFrom')>?1 THEN 'upcoming'
      ELSE action END status, created_at deadline
      FROM commerce_events WHERE created_at<=?1 AND seq IN
        (SELECT MAX(seq) FROM commerce_events WHERE target GLOB 'test-*' GROUP BY target)`;
  const order=view==='orders' ? 'deadline DESC' : view==='designs' ? 'target,template,schema,renderer' : view==='offers' ? "status='submit' DESC,deadline DESC" :
    "status IN ('expired','cancelled'),deadline";
  const [head,rows]=await db.batch([
    db.prepare('SELECT COALESCE(MAX(seq),0) AS sequence FROM commerce_events'),
    db.prepare(`SELECT * FROM (${source}) WHERE instr(target,?2)>0
      ORDER BY ${order},target LIMIT 21 OFFSET ?3`).bind(now,q,Number(page)*20)
  ]);
  if(view==='designs') {
    for (const row of rows.results) {
      row.status=compatibleRevisionPins({templateId:row.target,_versions:row})?'Pinned':'Review required';
    }
  }
  return {sequence:head.results[0].sequence,records:rows.results.slice(0,20),more:rows.results.length>20};
}

export async function overview(db) {
  const now=Date.now();
  const [active,events,counts]=await db.batch([
    db.prepare(activeSQL),
    db.prepare('SELECT * FROM commerce_events ORDER BY seq DESC LIMIT 50'),
    db.prepare(`WITH current_events AS (
      SELECT action,terms FROM commerce_events WHERE seq IN (SELECT MAX(seq) FROM commerce_events GROUP BY target)
    ) SELECT
      COUNT(*) FILTER (WHERE action='submit') AS review,
      COUNT(*) FILTER (WHERE action IN ('subscribe','restore') AND json_extract(terms,'$.until')>?) AS subscriptions,
      (SELECT COUNT(*) FROM publication_live WHERE kind='live' AND expires_at<=?) AS expiredSites
      FROM current_events`).bind(now,now)
  ]);
  return {active:active.results[0]?.action==='activate' && available(JSON.parse(active.results[0].terms),now)?active.results[0]:null,events:events.results,
    counts:counts.results[0],sequence:events.results[0]?.seq??0};
}

export async function accountOrders(db,owner,page,now=Date.now()) {
  valid(/^(0|[1-9][0-9]{0,5})$/.test(page));
  // Only the entitled order can report the current publication for this invitation.
  const {results}=await db.prepare(`SELECT o.id orderId,o.amount_paisa amountPaisa,o.currency,
    o.created_at createdAt,o.state status,o.hosting_days days,i.template_id template,
    CASE WHEN e.order_id IS NULL THEN NULL
      WHEN l.kind='tombstone' THEN 'withdrawn'
      WHEN l.kind IS NULL THEN 'unpublished'
      WHEN l.expires_at<=? THEN 'expired' ELSE 'live' END hosting,
    l.expires_at hostingEndsAt
    FROM payment_orders o JOIN invitations i ON i.id=o.invitation_id
    LEFT JOIN entitlements e ON e.order_id=o.id AND e.invitation_id=i.id
    LEFT JOIN publication_live l ON l.invitation_id=e.invitation_id
    WHERE i.owner_id=? ORDER BY o.created_at DESC,o.id DESC LIMIT 11 OFFSET ?`)
    .bind(now,owner,Number(page)*10).all();
  return {orders:results.slice(0,10),more:results.length>10};
}

export async function subscription(db,id,now=Date.now()) {
  const row=await latest(db,'account:'+id);
  if(!row) return {state:'unconfigured'};
  const terms=JSON.parse(row.terms);
  const state=row.action==='cancel'?'cancelled':terms.until<=now?'expired':row.action==='suspend'?'suspended':'active';
  if(terms.from>now && state!=='cancelled'){
    // An extension may have different terms. Report the current period until it ends.
    const current=await db.prepare(`SELECT terms FROM commerce_events WHERE target=? AND action='subscribe'
      AND json_extract(terms,'$.from')<=? AND json_extract(terms,'$.until')>? ORDER BY seq DESC LIMIT 1`)
      .bind('account:'+id,now,now).first();
    if(!current) return {state:'scheduled',...terms};
    const period=JSON.parse(current.terms);
    return {...period,periodEndsAt:period.until,until:terms.until,state};
  }
  return {...terms,state};
}

export async function apply(db,actor,input,now=Date.now()) {
  const {action,target,expected,reason}=input;
  valid(typeof reason==='string' && reason.trim().length>=3 && reason.length<=120 &&
    Number.isSafeInteger(expected) && expected>=0 && typeof target==='string');
  const plan=['draft','submit','approve','activate','retire'].includes(action);
  valid(plan ? version.test(target) : ['subscribe','cancel','suspend','restore','renew'].includes(action) && subject.test(target));
  const key=plan?target:(action==='renew'?'site:':'account:')+target;
  if ((await db.prepare("SELECT COALESCE(MAX(seq),0) AS seq FROM commerce_events").first()).seq !== expected) conflict();
  const prior=await latest(db,key);
  const active=await db.prepare(activeSQL).first();
  let terms,reference=null,job;
  if(plan) {
    if(action==='draft'){
      if(prior) conflict();
      let source;
      if(input.source){
        valid(typeof input.source==='string' && version.test(input.source));
        const historical=await latest(db,input.source);
        if(!['activate','retire'].includes(historical?.action)) conflict();
        source=JSON.parse(historical.terms);
      }
      const {amountPaisa,days,subscriptionDays}=source ?? input;
      valid(Number.isInteger(amountPaisa) && amountPaisa>=100 && amountPaisa<=100000000 && isDays(days)
        && (subscriptionDays===null || isDays(subscriptionDays)));
      // Copy prices and durations only. A replacement needs its own sale window.
      const {validFrom,validUntil}=input;
      for(const time of [validFrom,validUntil]) {
        valid(time===undefined || (Number.isSafeInteger(time) && time>=0 && time<=253402300799999));
      }
      valid(validUntil===undefined || (validUntil>now && (validFrom===undefined || validFrom<validUntil)));
      terms={amountPaisa,days,subscriptionDays,validFrom,validUntil,author:actor,...(source?{source:input.source}:{})};
    } else {
      if(!prior || prior.action!==({submit:'draft',approve:'submit',activate:'approve',retire:'activate'})[action]) conflict();
      terms=JSON.parse(prior.terms);
      if(action==='activate' && !available(terms,now)) conflict();
      if(action==='approve' && [prior.actor,terms.author].includes(actor)) reject(403,'independent_review_required');
      if(action==='retire' && active?.target!==target) conflict();
    }
  } else if(['cancel','suspend','restore'].includes(action)){
    const allowed={cancel:['subscribe','restore','suspend'],suspend:['subscribe','restore'],restore:['suspend']};
    if(!allowed[action].includes(prior?.action)) conflict();
    terms=JSON.parse(prior.terms);
    if(terms.until<=now) conflict();
  } else {
    valid(typeof input.reference==='string' && /^test-[a-z0-9-]{4,80}$/.test(input.reference));
    reference=input.reference;
    if(action==='subscribe'){
      if(active?.action!=='activate' || active.target!==input.offer) conflict();
      const {subscriptionDays}=JSON.parse(active.terms);
      if(!subscriptionDays || !available(JSON.parse(active.terms),now)) conflict();
      if(!await db.prepare('SELECT id FROM user WHERE id=? AND emailVerified=1').bind(target).first()) conflict();
      const deadline=prior ? JSON.parse(prior.terms).until : 0;
      if(prior?.action==='suspend' && deadline>now) conflict();
      const start=Math.max(now,['subscribe','restore'].includes(prior?.action)?deadline:0);
      terms={offer:active.target,from:start,until:start+subscriptionDays*day};
    } else {
      // Synthetic renewal extends the purchased duration, never the current catalogue.
      // A withdrawn site or pending publication cannot be revived by this operation.
      const site=await db.prepare(`SELECT l.*, o.hosting_days, o.id AS purchase, i.owner_id
        FROM publication_live l JOIN entitlements e ON e.invitation_id=l.invitation_id
        JOIN payment_orders o ON o.id=e.order_id AND o.invitation_id=l.invitation_id
        JOIN invitations i ON i.id=l.invitation_id
        WHERE l.invitation_id=? AND l.kind='live' AND o.state='paid'`).bind(target).first();
      if(!site || !isDays(site.hosting_days) || !site.expires_at || site.owner_id!==input.payer ||
         site.generation!==input.generation) conflict();
      terms={receipt:crypto.randomUUID(),payer:site.owner_id,purchase:site.purchase,generation:site.generation+1,
        until:Math.max(now,site.expires_at)+site.hosting_days*day};
      job=db.prepare(`INSERT INTO publication_jobs
        (invitation_id,generation,request_key,revision_id,kind,expires_at,next_attempt_at,created_at)
        SELECT invitation_id,generation+1,?,revision_id,'live',?,?,? FROM publication_live
        WHERE invitation_id=? AND generation=? AND kind='live'
        AND EXISTS (SELECT 1 FROM commerce_events WHERE seq=? AND reference=?
          AND json_extract(terms,'$.receipt')=?)`).bind('renew:'+reference,terms.until,now,now,target,site.generation,
          expected+1,reference,terms.receipt);
    }
  }
  const guard=job ? `AND EXISTS (SELECT 1 FROM publication_live l JOIN publication_jobs j
    ON l.invitation_id=j.invitation_id AND l.generation=j.generation
    WHERE l.invitation_id=? AND l.generation=? AND l.kind='live' AND j.work_state='done'
    AND NOT EXISTS(SELECT 1 FROM publication_jobs x WHERE x.invitation_id=l.invitation_id AND x.generation>l.generation))` : '';
  const write=db.prepare(`INSERT OR IGNORE INTO commerce_events
    SELECT ?,?,?,?,?,?,?,? WHERE (SELECT COALESCE(MAX(seq),0) FROM commerce_events)=? ${guard}`)
    .bind(expected+1,action,actor,reason.trim(),key,reference,JSON.stringify(terms),now,expected,
      ...(job?[target,input.generation]:[]));
  const [result,queued]=await db.batch(job?[write,job]:[write]);
  if(result.meta.changes!==1 || (job && queued.meta.changes!==1)) conflict();
  return {sequence:expected+1,terms};
}

export function dashboard() {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Commerce | Shubhavele TEST</title>
<link rel="stylesheet" href="/app/studio.css">
<style>
:root{--ink:#4c1f2e;--line:#ddccbc;--ground:#f4e7d7;--serif:Georgia,serif}
body{background:#fcf6ec;color:var(--ink);margin:0;font:1rem/1.5 system-ui}
main.studio-wrap{max-width:52rem}
h1,h2{font-family:var(--serif);margin:0 0 .7rem}
section{margin-block:1rem}
[hidden]{display:none!important}
li{padding-block:.65rem;border-bottom:1px solid var(--line)}
button{cursor:pointer}
:focus-visible{outline:3px solid currentColor;outline-offset:3px}
</style>
<script type="module" src="/app/commerce.js"></script></head>
<body><main class="studio-wrap" style="overflow-wrap:anywhere;padding-block:2rem">
<p>Shubhavele · Local TEST only</p><h1>Commerce</h1>
<p>Fictional accounts only. Changes do not charge customers.</p>
<section class="studio-card"><h2>Current offer</h2><p id="current"></p>
<p id="counts"></p><button class="studio-button" id="refresh">Refresh records</button></section>
<section class="studio-card"><h2>Current records</h2>
<form class="studio-form" id="search">
<label>View<select id="view"><option value="offers">Offers · review first</option>
<option value="subscriptions">Subscriptions</option><option value="hosting">Hosting</option><option value="orders">Order history</option><option value="designs">Published design versions</option></select></label>
<label>Filter by ID<input id="query" maxlength="128"></label>
<button class="studio-button">Search</button></form>
<p id="result" role="status"></p><ul id="records"></ul>
<button id="prev" disabled>Previous</button> <button id="next" disabled>Next</button></section>
<section class="studio-card"><h2>Record a change</h2>
<form id="command" class="studio-form">
<label>Action<select name="action">
<option value="draft">Draft a new version</option><option value="submit">Submit for review</option>
<option value="approve">Approve independently</option><option value="activate">Activate for new orders</option>
<option value="retire">Retire current offer</option><option value="subscribe">Grant or extend a test subscription</option>
<option value="suspend">Suspend through current deadline</option><option value="restore">Restore suspended access</option>
<option value="cancel">Cancel test subscription immediately</option><option value="renew">Renew last published revision</option>
</select></label>
<label><span id="target-label">Offer version</span><input name="target" required maxlength="128"></label>
<label data-for="draft">Earliest manual activation (UTC, optional)<input name="validFrom" type="datetime-local"></label>
<label data-for="draft">Stop new sales at (UTC, optional)<input name="validUntil" type="datetime-local"></label>
<label data-for="draft">Price in paise (INR)<input name="amountPaisa" type="number" min="100" max="100000000"></label>
<label data-for="draft">Hosting days from payment<input name="days" type="number" min="1" max="36500"></label>
<label data-for="draft">Copy previously active version (optional, overrides terms)<input name="source"></label>
<label data-for="draft">Subscription days (blank disables grants)<input name="subscriptionDays" type="number" min="1" max="36500"></label>
<label data-for="subscribe">Active offer version<input name="offer"></label>
<label data-for="renew">Payer account ID<input name="payer"></label>
<label data-for="renew">Current published generation<input name="generation" type="number" min="1"></label>
<label data-for="renew subscribe">Unique TEST reference<input name="reference" placeholder="test-reference"></label>
<label>Reason (exclude personal data)<input name="reason" required minlength="3" maxlength="120"></label>
<p id="summary"></p><button class="studio-button" disabled>Confirm change</button>
</form><p role="status" id="notice"></p></section>
<section class="studio-card"><h2>Latest 50 changes</h2><ol id="history"></ol></section>
</main></body></html>`, {headers:{'content-type':'text/html;charset=utf-8','cache-control':'private, no-store',
    'content-security-policy':"default-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    'referrer-policy':'no-referrer','x-robots-tag':'noindex'}});
}

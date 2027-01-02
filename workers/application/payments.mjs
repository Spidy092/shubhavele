import {annualTest,annualTestEnabled} from './annual-razorpay-test.mjs';
import { hostingOffer } from './hosting-offer.mjs';
import {validTestCaptureContext} from './site-test-context.mjs';
import { createRazorpayTestTransport } from './providers/razorpay-test-transport.mjs';
import { verifyRazorpayTestCheckoutSignature } from './providers/razorpay-checkout-signature.mjs';
// Cashfree Payments API (sandbox only). Keep credentials and payment verification server-side.
import { initialPublicationStatement } from "./publication.mjs";

const CASHFREE = "https://sandbox.cashfree.com/pg";
const API_VERSION = "2025-01-01";
const PROVIDER = "cashfree_sandbox";
const RAZORPAY = "razorpay";
const INR = "INR";
export const CASHFREE_WEBHOOK_PATH = "/api/webhooks/cashfree";
const ORDER_DURATION_MS = 30 * 60 * 1000;
const LATE_RECONCILE_MS = 14 * 24 * 60 * 60 * 1000;
export const PAYMENT_CHECK_INTERVAL_MS = 30 * 1000;
const LATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const MAX_BODY_BYTES = 64 * 1024;
const encoder = new TextEncoder();
const validOrderId = x => typeof x === "string" && /^shv_[a-f0-9]{32}$/.test(x);
const validProviderId = x => (typeof x === "string" && /^[1-9]\d{0,39}$/.test(x)) ||
  (typeof x === "number" && Number.isSafeInteger(x) && x > 0);

export class PaymentError extends Error {
  constructor(status, code) {
    super(code);
    this.name = "PaymentError";
    this.status = status;
    this.code = code;
  }
}

function problem(status, code) { return new PaymentError(status, code); }
function db() { throw problem(503, "PAYMENT_STORE_UNAVAILABLE"); }
function store(env) { return env.DB || db(); }
const bind = (DB, sql, ...params) => DB.prepare(sql).bind(...params);
const first = (DB, sql, ...params) => bind(DB, sql, ...params).first();
const run = (DB, sql, ...params) => bind(DB, sql, ...params).run();

function gatewayConfig(env) {
  if (typeof env.CASHFREE_CLIENT_ID !== "string" || !env.CASHFREE_CLIENT_ID.trim() ||
      typeof env.CASHFREE_CLIENT_SECRET !== "string" || !env.CASHFREE_CLIENT_SECRET.trim() ||
      env.CASHFREE_MODE !== "sandbox") {
    throw problem(503, "PAYMENTS_SANDBOX_NOT_CONFIGURED");
  }
  return {
    clientId: env.CASHFREE_CLIENT_ID,
    secret: env.CASHFREE_CLIENT_SECRET,
  };
}

function secureUrl(value) {
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" || u.username || u.password || u.hash) throw new Error();
    return u;
  } catch {
    throw problem(503, "PAYMENTS_SANDBOX_NOT_CONFIGURED");
  }
}

function createConfig(env) {
  if (env.APP_ENV === "production") throw problem(503, "live_checkout_not_approved");
  gatewayConfig(env);
  if (!/^\d+$/.test(String(env.PAYMENT_PRICE_PAISA ?? ""))) {
    throw problem(503, "PAYMENT_PRICE_NOT_CONFIGURED");
  }
  const price = Number(env.PAYMENT_PRICE_PAISA);
  if (!Number.isSafeInteger(price) || price < 100 || price > 100000000) {
    throw problem(503, "PAYMENT_PRICE_NOT_CONFIGURED");
  }
  const app = secureUrl(env.APP_ORIGIN);
  // The mutation gate compares the browser's canonical Origin header verbatim.
  if (app.origin !== env.APP_ORIGIN) throw problem(503, "PAYMENTS_SANDBOX_NOT_CONFIGURED");
  const notify = env.CASHFREE_WEBHOOK_URL ? secureUrl(env.CASHFREE_WEBHOOK_URL).href : null;
  return { price, app, notify };
}

// Safe to expose as a readiness hint: this checks settings, not provider connectivity.
export function sandboxCheckoutQuote(env) {
  try { return { amountPaisa: createConfig(env).price, currency: INR }; }
  catch (error) { if (error instanceof PaymentError) return null; throw error; }
}

export function assertSandboxCheckoutConfigured(env) { createConfig(env); }

// Convert documented two-decimal INR values exactly; reject rounding or ambiguous syntax.
export function cashfreeAmountToPaise(amount) {
  if (!(typeof amount === "string" || typeof amount === "number")) return null;
  const match = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(String(amount));
  if (!match) return null;
  const paisa = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(paisa) ? paisa : null;
}

function normalizePhone(input) {
  if (typeof input !== "string" || input.length > 24) {
    throw problem(400, "CUSTOMER_PHONE_REQUIRED");
  }
  let phone = input.replace(/[ ()-]/g, "");
  if (phone.startsWith("+91")) phone = phone.slice(3);
  if (!/^\d{10}$/.test(phone)) throw problem(400, "CUSTOMER_PHONE_INVALID");
  return phone;
}

function validKey(value) {
  return typeof value === "string" && value.length > 0 && value.length <= 128;
}

function requestClock(options) { return typeof options?.now === "function" ? options.now() : Date.now(); }

async function callCashfree(env, path, options = {}, fetcher = fetch) {
  const cfg = gatewayConfig(env);
  const headers = {
    "x-client-id": cfg.clientId,
    "x-client-secret": cfg.secret,
    "x-api-version": API_VERSION,
    "accept": "application/json",
  };
  if (options.body !== undefined) headers["content-type"] = "application/json";
  if (options.idempotencyKey) headers["x-idempotency-key"] = options.idempotencyKey;
  let response;
  try {
    response = await fetcher(CASHFREE + path, {
      method: options.method ?? "GET",
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(9000),
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    // Never expose provider errors (or credentials echoed inside them).
    throw problem(503, "CASHFREE_UNREACHABLE");
  }
  if (!response.ok) {
    if (response.status === 404 && options.missing) return null;
    if (response.status === 409 && options.conflict) return null;
    throw problem(503, "CASHFREE_REQUEST_FAILED");
  }
  try { return await response.json(); }
  catch { throw problem(503, "CASHFREE_RESPONSE_INVALID"); }
}

const pathFor = orderId => "/orders/" + encodeURIComponent(orderId);
function matchingOrder(order, status) {
  return status && status.order_id === order.id && status.order_currency === order.currency &&
    cashfreeAmountToPaise(status.order_amount) === order.amount_paisa &&
    validProviderId(status.cf_order_id) &&
    (order.provider_order_id == null || String(status.cf_order_id) === order.provider_order_id);
}
function matchingCapture(order, payment, providerId) {
  return payment && payment.order_id === order.id && validProviderId(payment.cf_payment_id) &&
    (providerId === undefined || String(payment.cf_payment_id) === String(providerId)) &&
    payment.payment_currency === order.currency &&
    cashfreeAmountToPaise(payment.payment_amount) === order.amount_paisa &&
    payment.payment_status === "SUCCESS" && payment.is_captured === true;
}

function orderResult(order, entitlement = null) {
  return {
    orderId: order.id,
    invitationId: order.invitation_id,
    revisionId: order.revision_id,
    status: order.state,
    amountPaisa: order.amount_paisa,
    currency: order.currency,
    expiresAt: order.expires_at,
    paymentSessionId: order.state === "active" && !entitlement?.order_id ? order.payment_session_id : null,
    entitled: Boolean(entitlement?.order_id),
    entitlementOrderId: entitlement?.order_id ?? null,
    duplicateCapture: order.state === "paid" && Boolean(entitlement?.order_id) && entitlement.order_id !== order.id,
    ...(order.provider===RAZORPAY&&order.provider_mode==='test'&&order.hosting_offer===annualTest.key&&
        order.hosting_days===null&&order.amount_paisa===annualTest.amountPaisa&&order.currency===annualTest.currency
      ? {hostingOffer:annualTest}:{}),
    ...(order.provider === RAZORPAY ? { paymentProvider: RAZORPAY, paymentMode: "test" } : {}),
  };
}

const ownedOrderSql = `SELECT o.* FROM payment_orders o JOIN invitations i ON i.id=o.invitation_id
                        WHERE o.id=? AND i.owner_id=?`;
const openOrderSql = `SELECT * FROM payment_orders WHERE invitation_id=?
                       AND state IN ('creating','active','paid_pending') LIMIT 1`;
const entitlementSql = "SELECT order_id, granted_at FROM entitlements WHERE invitation_id=?";
const orderByIdSql = "SELECT * FROM payment_orders WHERE id=?";

export async function readPaymentOrder(env, { orderId, ownerId }) {
  if (!validOrderId(orderId) || !validKey(ownerId)) throw problem(404, "PAYMENT_ORDER_NOT_FOUND");
  const DB = store(env);
  const order = await first(DB, ownedOrderSql, orderId, ownerId);
  if (!order || (order.provider === RAZORPAY && order.payer_subject !== ownerId)) throw problem(404, "PAYMENT_ORDER_NOT_FOUND");
  return orderResult(order, await first(DB, entitlementSql, order.invitation_id));
}

// Read-only recovery: do not expose provider sessions or depend on publication storage.
export async function readInvitationCheckout(env, { invitationId, ownerId }) {
  if (![invitationId, ownerId].every(validKey)) throw problem(404, "INVITATION_NOT_FOUND");
  const DB = store(env);
  const order = await first(DB, `SELECT o.*, e.order_id AS entitlement_order_id
    FROM payment_orders o JOIN invitations i ON i.id=o.invitation_id
    LEFT JOIN entitlements e ON e.invitation_id=i.id
    WHERE i.id=? AND i.owner_id=?
    ORDER BY CASE WHEN o.id=e.order_id THEN 0
                  WHEN o.state IN ('creating','active','paid_pending') THEN 1 ELSE 2 END,
             o.created_at DESC, o.id DESC LIMIT 1`, invitationId, ownerId);
  if (!order || (order.provider === RAZORPAY && order.payer_subject !== ownerId)) return null;
  const { paymentSessionId, ...summary } = orderResult(order, { order_id: order.entitlement_order_id });
  return summary;
}

async function updateProviderOrder(DB, order, providerOrder) {
  if (order.provider !== PROVIDER || !matchingOrder(order, providerOrder)) throw problem(503, "CASHFREE_ORDER_MISMATCH");
  const providerId = String(providerOrder.cf_order_id);
  const status = providerOrder.order_status;
  if (status === "ACTIVE" && typeof providerOrder.payment_session_id === "string" &&
      providerOrder.payment_session_id.length > 0 && providerOrder.payment_session_id.length <= 1024) {
    await run(DB, `UPDATE payment_orders SET state='active',provider_order_id=?,payment_session_id=?
                    WHERE id=? AND (state='creating' OR (state='active' AND payment_session_id IS NOT NULL))`,
                    providerId, providerOrder.payment_session_id, order.id);
  } else if (status === "PAID") {
    // A paid order alone is not an independently verified, captured payment.
    await run(DB, `UPDATE payment_orders SET state=CASE WHEN state IN ('expired','superseded')
                   THEN state ELSE 'paid_pending' END,provider_order_id=?,payment_session_id=NULL
                   WHERE id=? AND state<>'paid'`, providerId, order.id);
  } else if (status === "EXPIRED" || status === "TERMINATED") {
    await run(DB, `UPDATE payment_orders SET state='expired',provider_order_id=?,payment_session_id=NULL
                    WHERE id=? AND state IN ('creating','active','superseded')`, providerId, order.id);
  } else if (status === "TERMINATION_REQUESTED") {
    // The provider knows this order, but hasn't confirmed termination or settlement.
    // Reserve the existing open slot without a checkout session. Once held, neither
    // an out-of-order ACTIVE reply nor a stale provider replica may reopen checkout.
    await run(DB, `UPDATE payment_orders SET state='active',provider_order_id=?,payment_session_id=NULL
                    WHERE id=? AND state IN ('creating','active')`, providerId, order.id);
  } else {
    throw problem(503, "CASHFREE_RESPONSE_INVALID");
  }
}

// Nonshipping composition seam: the default app does not construct this
// capability. An environment flag alone cannot authorize checkout allocation.
export function localAtomicCheckoutMode(env) {
  return env.TEST_CUSTOMER_ATOMIC_ORDINARY_CHECKOUT!==undefined;
}
export function localAtomicCheckoutEnabled(env, options={}) {
  const cap=options.localAtomicCheckout;
  return env.TEST_CUSTOMER_ATOMIC_ORDINARY_CHECKOUT==='local-v1'&&
    env.TEST_CUSTOMER_ATOMIC_UNPAID_ORDER_CREATE==='enabled'&&
    env.APP_ENV==='development'&&env.AUTH_LOCAL_DEV==='true'&&env.TEAM_TEST_ONLY!=='true'&&
    /^https:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(env.APP_ORIGIN||'')&&
    (env.PAYMENT_TEST_PROVIDER===undefined||env.PAYMENT_TEST_PROVIDER===PROVIDER)&&
    env.CASHFREE_MODE==='sandbox'&&env.CASHFREE_CLIENT_ID==='local-checkout-fixture'&&
    env.CASHFREE_CLIENT_SECRET==='local-checkout-fixture-secret'&&
    env.TEST_GATEWAY_ORIGIN==='https://gateway.fixture.invalid'&&
    env.CASHFREE_WEBHOOK_URL===undefined&&env.TEST_HOSTING_OFFER===undefined&&env.commerceSequence===undefined&&
    typeof cap?.allocate==='function'&&typeof cap?.fetcher==='function';
}
function exactLocalAtomicCheckoutOrder({ownerId,invitationId,revisionId,draftVersion},r,state){
  const exactOrderSql=`SELECT o.* FROM payment_orders o
    JOIN invitations i ON i.id=o.invitation_id JOIN revisions v ON v.id=o.revision_id AND v.invitation_id=i.id
    JOIN user u ON u.id=i.owner_id
    JOIN local_atomic_unpaid_order_intents q ON q.order_id=o.id
    JOIN local_hosting_calendar_order_pin p ON p.order_id=o.id
    JOIN local_pricing_atomic_decisions d ON d.offer_id=q.offer_id AND d.version=q.offer_version
    WHERE o.id=? AND i.id=? AND i.owner_id=? AND v.id=? AND i.draft_version=? AND v.draft_version=i.draft_version
      AND u.emailVerified=1 AND i.template_id='naadu' AND json_extract(v.snapshot,'$.templateId')='naadu'
      AND json_extract(v.snapshot,'$._versions.schema')=1 AND json_extract(v.snapshot,'$._versions.template')=1
      AND json_extract(v.snapshot,'$._versions.renderer')=1
      AND q.owner_id=i.owner_id AND q.invitation_id=i.id AND q.revision_id=v.id AND q.draft_version=i.draft_version
      AND q.operation_id=o.idempotency_key AND q.offer_id='standard-invitation' AND q.offer_id||':v'||q.offer_version=?
      AND q.amount_paisa=? AND q.currency='INR' AND q.months=12 AND q.start_basis='first-successful-publication' AND q.advertised_tax_inclusive=1
      AND d.action='publish' AND d.version=(SELECT MAX(x.version) FROM local_pricing_atomic_decisions x WHERE x.offer_id=d.offer_id)
      AND d.selling_amount_paisa=q.amount_paisa AND d.currency=q.currency AND d.reference_amount_paisa IS q.reference_amount_paisa
      AND d.hosting_calendar_months=q.months AND d.hosting_start_basis=q.start_basis AND d.advertised_total_tax_inclusive=q.advertised_tax_inclusive
      AND o.amount_paisa=q.amount_paisa AND o.currency=q.currency AND o.provider='cashfree_sandbox' AND o.state=?
      AND o.created_at=q.created_at AND o.expires_at=q.expires_at AND o.expires_at>CAST(unixepoch('subsec')*1000 AS INTEGER)
      AND o.paid_at IS NULL AND o.hosting_offer IS NULL AND o.hosting_days IS NULL
      AND ((?='creating' AND o.provider_order_id IS NULL AND o.payment_session_id IS NULL)
        OR (?='active' AND o.provider_order_id IS NOT NULL AND o.payment_session_id='local_'||o.id))
      AND p.invitation_id=i.id AND p.paid_revision_id=v.id AND p.offer_id=q.offer_id AND p.offer_version=q.offer_version
      AND p.amount_paisa=q.amount_paisa AND p.currency=q.currency AND p.months=q.months AND p.calendar='Asia/Kolkata'
      AND p.order_created_at=q.created_at
      AND NOT EXISTS(SELECT 1 FROM media m WHERE m.invitation_id=i.id)
      AND NOT EXISTS(SELECT 1 FROM payment_captures c WHERE c.order_id=o.id)
      AND NOT EXISTS(SELECT 1 FROM entitlements e WHERE e.invitation_id=i.id)`;
  return {sql:exactOrderSql,args:[r.orderId,invitationId,ownerId,revisionId,draftVersion,r.offerRevision,r.amountPaisa,state,state,state]};
}
function readExactLocalAtomicCheckoutOrder(DB,scope,r,state){
  const exact=exactLocalAtomicCheckoutOrder(scope,r,state);return first(DB,exact.sql,...exact.args);
}
// Explicit additional test-only recovery capability. Never reuse the existing
// Cashfree/Razorpay resume which may reconcile a payment or invoke a provider.
export function localAtomicActiveResumeEnabled(env,options={}){
  return localAtomicCheckoutEnabled(env,options)&&env.TEST_CUSTOMER_ATOMIC_ACTIVE_RESUME==='local-v1'&&
    typeof options.localAtomicCheckout?.readActive==='function';
}
export async function resumeLocalAtomicCheckout(env,input,options={}){
  if(!localAtomicActiveResumeEnabled(env,options))throw problem(503,'LOCAL_ATOMIC_CHECKOUT_UNAVAILABLE');
  const {ownerId,invitationId,revisionId,draftVersion,orderId}=input;
  if(![ownerId,invitationId,revisionId].every(validKey)||!Number.isSafeInteger(draftVersion)||draftVersion<1||!validOrderId(orderId))
    throw problem(404,'PAYMENT_ORDER_NOT_FOUND');
  const found=await options.localAtomicCheckout.readActive(env,{ownerId,invitationId,revisionId,draftVersion,orderId});
  const r=found?.receipt;
  if(found?.status!=='active-recorded'||r?.orderId!==orderId||
     !Number.isSafeInteger(r.amountPaisa)||r.amountPaisa<100||r.amountPaisa>100000000||
     r.currency!==INR||r.months!==12||r.hostingStartBasis!=='first-successful-publication')
    throw problem(409,'LOCAL_ATOMIC_CHECKOUT_UNAVAILABLE');
  // No new freeze/allocate/provision/transport, no provider/capture reads or
  // writes. Final native read reasserts exact owner, revision, current private
  // decision/terms, unexpired active synthetic order and absence of payment.
  const order=await readExactLocalAtomicCheckoutOrder(store(env),input,r,'active');
  if(!order||!localAtomicActiveResumeEnabled(env,options))throw problem(409,'LOCAL_ATOMIC_CHECKOUT_SCOPE_CHANGED');
  return orderResult(order);
}
// The ordinary atomic checkout route remains create/review/resume-only.
// This separate nonshipping helper is callable only by a trusted disposable
// harness with an explicit fake-only proof transport and actual native session.
function localAtomicSettlementEnabled(env,options={}){
  return localAtomicActiveResumeEnabled(env,options)&&env.TEST_CUSTOMER_ATOMIC_SETTLEMENT==='local-v1'&&
    env.TEST_HOSTING_SOLD_ORDER_CARRIER==='enabled'&&typeof options.localAtomicCheckout?.settlementFetcher==='function';
}
function localAtomicSettlementExact(scope,r,externalId=null){
  const exact=exactLocalAtomicCheckoutOrder(scope,r,'active');
  const sessionSQL=` AND EXISTS(SELECT 1 FROM session s WHERE s.id=? AND s.userId=i.owner_id
    AND (CASE WHEN typeof(s.expiresAt) IN ('integer','real') THEN s.expiresAt
       ELSE CAST(unixepoch(s.expiresAt,'subsec')*1000 AS INTEGER) END)>CAST(unixepoch('subsec')*1000 AS INTEGER))
    AND NOT EXISTS(SELECT 1 FROM publication_jobs j WHERE j.invitation_id=i.id)
    AND NOT EXISTS(SELECT 1 FROM publication_live l WHERE l.invitation_id=i.id)`;
  return {sql:exact.sql+sessionSQL+(externalId===null?'':' AND o.provider_order_id=?'),
    args:[...exact.args,scope.sessionId,...(externalId===null?[]:[externalId])]};
}
export async function settleLocalAtomicCheckout(env,input,options={}){
  if(!localAtomicSettlementEnabled(env,options))throw problem(503,'LOCAL_ATOMIC_SETTLEMENT_UNAVAILABLE');
  // Only an actual verified local fixture session supplies owner/session.
  // No caller-supplied provider proof, amount, price or account is accepted.
  const fields=['ownerId','invitationId','revisionId','draftVersion','orderId','sessionId'];
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==fields.length||!fields.every(k=>Object.hasOwn(input,k)))
    throw problem(404,'PAYMENT_ORDER_NOT_FOUND');
  const {ownerId,invitationId,revisionId,draftVersion,orderId,sessionId}=input;
  if(![ownerId,invitationId,revisionId,sessionId].every(validKey)||!Number.isSafeInteger(draftVersion)||draftVersion<1||!validOrderId(orderId))
    throw problem(404,'PAYMENT_ORDER_NOT_FOUND');
  const scope=Object.freeze({ownerId,invitationId,revisionId,draftVersion,orderId,sessionId});
  const DB=store(env),cap=options.localAtomicCheckout;
  const readActive=()=>cap.readActive(env,{ownerId,invitationId,revisionId,draftVersion,orderId});
  const receiptFields=['orderId','offerRevision','amountPaisa','currency','months','hostingStartBasis'];
  const validReceipt=value=>value?.status==='active-recorded'&&value.receipt&&Object.keys(value.receipt).length===receiptFields.length&&
    receiptFields.every(k=>Object.hasOwn(value.receipt,k))&&value.receipt.orderId===orderId&&
    typeof value.receipt.offerRevision==='string'&&/^standard-invitation:v[1-9][0-9]*$/.test(value.receipt.offerRevision)&&
    Number.isSafeInteger(value.receipt.amountPaisa)&&value.receipt.amountPaisa>=100&&value.receipt.amountPaisa<=100000000&&
    value.receipt.currency===INR&&value.receipt.months===12&&value.receipt.hostingStartBasis==='first-successful-publication';
  const observed=await readActive();
  if(!validReceipt(observed))throw problem(409,'LOCAL_ATOMIC_SETTLEMENT_UNAVAILABLE');
  const r=Object.freeze({...observed.receipt}),exact=localAtomicSettlementExact(scope,r);
  const order=await first(DB,exact.sql,...exact.args);
  if(!order||!localAtomicSettlementEnabled(env,options))throw problem(409,'LOCAL_ATOMIC_SETTLEMENT_UNAVAILABLE');
  // Read fictional evidence only. Do not call reconcileOrder (which may
  // change the order before verifying capture) or any global/real transport.
  const remote=await callCashfree(env,pathFor(order.id),{},cap.settlementFetcher);
  if(!matchingOrder(order,remote)||remote.order_status!=='PAID')
    throw problem(409,'LOCAL_ATOMIC_SETTLEMENT_PROOF_UNAVAILABLE');
  const captures=await callCashfree(env,pathFor(order.id)+'/payments',{},cap.settlementFetcher);
  if(!Array.isArray(captures)||captures.length!==1||!matchingCapture(order,captures[0]))
    throw problem(409,'LOCAL_ATOMIC_SETTLEMENT_PROOF_UNAVAILABLE');
  // A fresh exact pair after the fake proof excludes a lagging journal or
  // newer/withdrawn decision. The same APP D1 capture transaction checks the
  // private decision again, native active order/pin/owner/session and expiry.
  const current=await readActive();
  if(!localAtomicSettlementEnabled(env,options)||!validReceipt(current)||
    Object.keys(r).length!==Object.keys(current.receipt).length||!Object.keys(r).every(k=>r[k]===current.receipt[k]))
    throw problem(409,'LOCAL_ATOMIC_SETTLEMENT_UNAVAILABLE');
  try{
    await commitVerifiedCapture(env,order,String(remote.cf_order_id),String(captures[0].cf_payment_id),Date.now(),
      new Set(),null,undefined,{scope,receipt:r});
  }catch{
    // A missing/changed exact tuple or conflicting capture aborts the whole
    // D1 batch. A lost acknowledgement is not permission to retry settlement;
    // use existing ordinary sanitized order GET to observe a committed result.
    throw problem(409,'LOCAL_ATOMIC_SETTLEMENT_UNAVAILABLE');
  }
  // A committed settlement is durable even if its initiating native session
  // is no longer current. Only a fresh exact scoped native receipt can be
  // returned by this local helper. Recovery remains the ordinary owner GET
  // on a fresh session; do not reconcile, charge, revoke or retry anything.
  let paid;
  try{
    paid=await first(DB,`SELECT o.*,e.order_id AS entitlement_order_id FROM payment_orders o
      JOIN invitations i ON i.id=o.invitation_id
      JOIN revisions v ON v.id=o.revision_id AND v.invitation_id=i.id
      JOIN user u ON u.id=i.owner_id JOIN session s ON s.userId=u.id
      JOIN entitlements e ON e.invitation_id=i.id AND e.order_id=o.id
      JOIN payment_captures c ON c.order_id=o.id AND c.amount_paisa=o.amount_paisa AND c.currency=o.currency
      WHERE o.id=? AND i.id=? AND i.owner_id=? AND v.id=? AND v.draft_version=? AND i.draft_version=v.draft_version
        AND u.emailVerified=1 AND s.id=?
        AND (CASE WHEN typeof(s.expiresAt) IN ('integer','real') THEN s.expiresAt
          ELSE CAST(unixepoch(s.expiresAt,'subsec')*1000 AS INTEGER) END)>CAST(unixepoch('subsec')*1000 AS INTEGER)
        AND o.provider='cashfree_sandbox' AND o.state='paid' AND o.paid_at IS NOT NULL AND o.paid_at>=o.created_at
        AND o.payment_session_id IS NULL AND o.provider_order_id=? AND o.amount_paisa=? AND o.currency='INR'
        AND c.provider_payment_id=? AND c.verified_at>=o.created_at AND e.granted_at>=o.paid_at`,
      orderId,invitationId,ownerId,revisionId,draftVersion,sessionId,String(remote.cf_order_id),r.amountPaisa,String(captures[0].cf_payment_id));
  }catch{throw problem(409,'LOCAL_ATOMIC_SETTLEMENT_UNAVAILABLE');}
  if(!paid||!localAtomicSettlementEnabled(env,options))throw problem(409,'LOCAL_ATOMIC_SETTLEMENT_UNAVAILABLE');
  return orderResult(paid,{order_id:paid.entitlement_order_id});
}
async function provisionLocalAtomicCheckout(env,input,options){
  if(!localAtomicCheckoutEnabled(env,options))throw problem(503,'LOCAL_ATOMIC_CHECKOUT_UNAVAILABLE');
  const DB=store(env),{ownerId,invitationId,revisionId,draftVersion}=input;
  if(!Number.isSafeInteger(draftVersion)||draftVersion<1)throw problem(409,'LOCAL_ATOMIC_CHECKOUT_SCOPE_CHANGED');
  const config=createConfig(env),phone=normalizePhone(input.customerPhone);
  const cap=options.localAtomicCheckout;
  const allocated=await cap.allocate(env,{ownerId,invitationId,revisionId,draftVersion});
  const r=allocated?.receipt;
  if(allocated?.status!=='allocation-recorded'||!validOrderId(r?.orderId)||
     !Number.isSafeInteger(r.amountPaisa)||r.amountPaisa<100||r.amountPaisa>100000000||
     r.currency!==INR||r.months!==12||r.hostingStartBasis!=='first-successful-publication')
    throw problem(409,'LOCAL_ATOMIC_CHECKOUT_UNAVAILABLE');
  // Last native exact current-scope read before the explicitly injected
  // synthetic transport. #1042 is the atomic order/pin allocation point;
  // this is not a transaction with any remote payment provider.
  const readExact=state=>readExactLocalAtomicCheckoutOrder(DB,input,r,state);
  const order=await readExact('creating');
  if(!order||!localAtomicCheckoutEnabled(env,options))throw problem(409,'LOCAL_ATOMIC_CHECKOUT_SCOPE_CHANGED');
  // No legacy quote-driven allocation, reconciliation, capture, or fallback.
  // The private existing provision uses the stored amount, not config.price.
  const result=await provisionPaymentOrder(env,order,config,phone,{fetcher:cap.fetcher});
  if(result.status!=='active'||result.entitled||result.orderId!==order.id||
     result.amountPaisa!==order.amount_paisa||result.currency!==INR||
     result.paymentSessionId!=='local_'+order.id)throw problem(503,'LOCAL_ATOMIC_CHECKOUT_UNAVAILABLE');
  // Do not hand even a synthetic session to a stale scope after transport.
  if(!await readExact('active'))throw problem(409,'LOCAL_ATOMIC_CHECKOUT_SCOPE_CHANGED');
  return result;
}

export async function createPaymentOrder(env, input, options = {}) {
  const { invitationId, ownerId, revisionId } = input ?? {};
  if (![invitationId, ownerId, revisionId].every(validKey)) throw problem(404, "INVITATION_REVISION_NOT_FOUND");
  const DB = store(env);
  const allowed = await first(DB, `SELECT i.id FROM invitations i JOIN revisions r ON r.invitation_id=i.id
                                  WHERE i.id=? AND i.owner_id=? AND r.id=?`, invitationId, ownerId, revisionId);
  if (!allowed) throw problem(404, "INVITATION_REVISION_NOT_FOUND");
  if(localAtomicCheckoutMode(env))return provisionLocalAtomicCheckout(env,input,options);
  if (env.PAYMENT_TEST_PROVIDER === RAZORPAY) return createRazorpayOrder(env, input, options);
  if (env.PAYMENT_TEST_PROVIDER !== undefined && env.PAYMENT_TEST_PROVIDER !== PROVIDER)
    throw problem(503, "PAYMENT_PROVIDER_NOT_CONFIGURED");
  const config = createConfig(env);
  const phone = normalizePhone(input.customerPhone);
  let entitled = await first(DB, entitlementSql, invitationId);
  if (entitled) throw problem(409, "INVITATION_ALREADY_ENTITLED");
  const now = requestClock(options);
  const offer = hostingOffer(env, {currency:INR, amountPaisa:config.price});
  if (offer?.key !== input.hostingOfferKey) throw problem(409, "hosting_offer_changed");
  let order = await first(DB, openOrderSql, invitationId);
  if (order && order.provider !== PROVIDER) throw problem(409, "PAYMENT_ORDER_ALREADY_OPEN");
  if (order && (order.expires_at <= now || order.state === "paid_pending")) {
    await reconcileOrder(env, order, options);
    entitled = await first(DB, entitlementSql, invitationId);
    if (entitled) throw problem(409, "INVITATION_ALREADY_ENTITLED");
    order = await first(DB, openOrderSql, invitationId);
  }
  if (!order) {
    // Reconciliation can cross a sale boundary before insertion.
    const saleTime = env.commerceSequence ? requestClock(options) : now;
    const orderId = "shv_" + crypto.randomUUID().replaceAll("-", "");
    await run(DB, `INSERT INTO payment_orders
      (id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at${offer ? ',hosting_offer,hosting_days' : ''})
      SELECT ?,i.id,r.id,?,?,?,?, 'creating',?,?${offer ? ',?,?' : ''}
      FROM invitations i JOIN revisions r ON r.invitation_id=i.id
      WHERE i.id=? AND i.owner_id=? AND r.id=? AND NOT EXISTS
        (SELECT 1 FROM entitlements e WHERE e.invitation_id=i.id)
      ${env.commerceSequence ? `AND ?=(SELECT MAX(seq) FROM commerce_events WHERE action IN ('activate','retire'))
        AND EXISTS (SELECT 1 FROM commerce_events WHERE seq=? AND action='activate'
          AND COALESCE(json_extract(terms,'$.validFrom'),0)<=?
          AND COALESCE(json_extract(terms,'$.validUntil'),9007199254740991)>?)` : ''}
      ON CONFLICT DO NOTHING`,
    orderId, config.price, INR, PROVIDER, crypto.randomUUID(), now, now + ORDER_DURATION_MS,
    ...(offer ? [offer.key, offer.days] : []), invitationId, ownerId, revisionId, ...(env.commerceSequence ? [env.commerceSequence,env.commerceSequence,saleTime,saleTime] : []));
    order = await first(DB, openOrderSql, invitationId);
    if (!order) throw problem(409, env.commerceSequence ? "hosting_offer_changed" : "INVITATION_ALREADY_ENTITLED");
  }
  if (order.provider !== PROVIDER) throw problem(409, "PAYMENT_ORDER_ALREADY_OPEN");
  if ((order.hosting_offer ?? undefined) !== offer?.key) throw problem(409, "hosting_offer_changed");
  if (order.revision_id !== revisionId) throw problem(409, "PAYMENT_ORDER_ALREADY_OPEN");
  if (order.state === "active" && order.expires_at > now) {
    return orderResult(order, await first(DB, entitlementSql, invitationId));
  }
  if (order.state !== "creating" || order.expires_at <= now) {
    return orderResult(order, await first(DB, entitlementSql, invitationId));
  }

  return provisionPaymentOrder(env, order, config, phone, options);
}

// Explicitly resume an immutable existing order. Never allocate a replacement here.
export async function resumePaymentOrder(env, { invitationId, ownerId, orderId, customerPhone }, options = {}) {
  if (!validOrderId(orderId) || ![invitationId, ownerId].every(validKey)) throw problem(404, "PAYMENT_ORDER_NOT_FOUND");
  const DB = store(env);
  let order = await first(DB, ownedOrderSql, orderId, ownerId);
  if (order?.invitation_id !== invitationId || (order.provider === RAZORPAY && order.payer_subject !== ownerId)) throw problem(404, "PAYMENT_ORDER_NOT_FOUND");
  if (order.provider === RAZORPAY) return resumeRazorpayOrder(env, order, options);
  if (order.provider !== PROVIDER) throw problem(503, "PAYMENT_PROVIDER_NOT_CONFIGURED");
  let entitled = await first(DB, entitlementSql, invitationId);
  if (entitled || !["creating", "active", "paid_pending"].includes(order.state)) return orderResult(order, entitled);
  const config = createConfig(env);
  const now = requestClock(options);
  // Never hand back a payment session until the sandbox provider has checked the existing order.
  await reconcileOrder(env, order, options);
  order = await first(DB, orderByIdSql, orderId);
  entitled = await first(DB, entitlementSql, invitationId);
  if (!entitled && order.expires_at <= now && order.state === "active") return orderResult({ ...order, payment_session_id: null }, entitled);
  if (entitled || order.state !== "creating" || order.expires_at <= now) return orderResult(order, entitled);
  return provisionPaymentOrder(env, order, config, normalizePhone(customerPhone), options);
}

async function provisionPaymentOrder(env, order, config, phone, options) {
  if (order.provider !== PROVIDER) throw problem(409, "PAYMENT_ORDER_PROVIDER_MISMATCH");
  const DB = store(env);
  // Use a pseudonymous per-order customer ID; store no contact details in D1.
  const orderMeta = { return_url: new URL("/app/", config.app).href + "?order_id={order_id}" };
  if (config.notify) orderMeta.notify_url = config.notify;
  const customer = { customer_id: order.id, customer_phone: phone };
  const body = {
    order_id: order.id,
    order_amount: order.amount_paisa / 100,
    order_currency: order.currency,
    order_expiry_time: new Date(order.expires_at).toISOString(),
    customer_details: customer,
    order_meta: orderMeta,
  };
  const fetcher = options.fetcher ?? fetch;
  let external = await callCashfree(env, "/orders", {
    method: "POST", body, idempotencyKey: order.idempotency_key, conflict: true,
  }, fetcher);
  if (!external) {
    external = await callCashfree(env, pathFor(order.id), { missing: true }, fetcher);
    if (!external) throw problem(503, "CASHFREE_ORDER_PENDING");
  }
  await updateProviderOrder(DB, order, external);
  return orderResult(await first(DB, orderByIdSql, order.id), await first(DB, entitlementSql, order.invitation_id));
}

async function verifyAndGrant(env, order, externalOrder, payment, now, discovered = []) {
  if (order.provider !== PROVIDER || !matchingOrder(order, externalOrder) || externalOrder.order_status !== "PAID" ||
      !matchingCapture(order, payment)) {
    throw problem(503, "CASHFREE_PAYMENT_NOT_CONFIRMED");
  }
  const p = String(payment.cf_payment_id);
  const companions = new Set();
  for (const candidate of discovered) if (matchingCapture(order, candidate)) companions.add(String(candidate.cf_payment_id));
  companions.delete(p);
  return commitVerifiedCapture(env, order, String(externalOrder.cf_order_id), p, now, companions);
}

// One common canonical settlement writer. Provider-specific proof is resolved
// before calling. Bound Razorpay rows use a fresh in-batch identity/pin fence;
// legacy Cashfree SQL and companion audit behavior remain as before.
async function commitVerifiedCapture(env, order, externalId, p, now, companions = new Set(), razorpayPaymentId = null, teamTestContext, localAtomicProof=null) {
  const DB = store(env);
  const bound = razorpayPaymentId !== null;
  if(bound&&order.hosting_days==null&&(!(annualTestEnabled(env)||validTestCaptureContext(env,teamTestContext,order.payer_subject))||order.hosting_offer!==annualTest.key||
     order.amount_paisa!==annualTest.amountPaisa||order.currency!==annualTest.currency))
    throw problem(409,'hosting_offer_changed');
  const team=bound&&validTestCaptureContext(env,teamTestContext,order.payer_subject);
  if(env.TEAM_TEST_ONLY==='true'&&!team)throw problem(503,'RAZORPAY_TEST_UNAVAILABLE');
  // The disposable local path shares the ordinary paid/entitlement/job batch,
  // but never the legacy unscoped capture insert. A NULL missing exact row
  // violates NOT NULL and aborts all effects; a conflicting capture ID also
  // aborts rather than being silently ignored. No policy is inferred for real
  // payments received after an owner/offer change.
  const localExact=localAtomicProof?localAtomicSettlementExact(localAtomicProof.scope,localAtomicProof.receipt,externalId):null;
  if(localExact&&(bound||team||env.TEST_CUSTOMER_ATOMIC_SETTLEMENT!=='local-v1'||env.TEST_HOSTING_SOLD_ORDER_CARRIER!=='enabled'||companions.size))
    throw problem(409,'LOCAL_ATOMIC_SETTLEMENT_UNAVAILABLE');
  const capture = localExact ? bind(DB, `WITH exact_order AS MATERIALIZED (`+localExact.sql+`)
    INSERT INTO payment_captures(provider_payment_id,order_id,amount_paisa,currency,verified_at)
      VALUES (?,(SELECT id FROM exact_order),?,?,?)`,
    ...localExact.args,p,order.amount_paisa,order.currency,now)
    : bound ? bind(DB, `INSERT INTO payment_captures
    (provider_payment_id,order_id,amount_paisa,currency,verified_at,provider,provider_mode,merchant_ref,external_payment_id)
    VALUES (?,(SELECT o.id FROM payment_orders o JOIN invitations i ON i.id=o.invitation_id
      JOIN revisions r ON r.id=o.revision_id AND r.invitation_id=i.id
      WHERE o.id=? AND i.owner_id=o.payer_subject AND o.payer_subject=? AND o.invitation_id=? AND o.revision_id=?
        AND o.provider='razorpay' AND o.provider_mode='test' AND o.merchant_ref=? AND o.provider_receipt=?
        AND o.provider_order_id=? AND o.amount_paisa=? AND o.currency='INR'
        AND o.hosting_offer=? AND o.hosting_days IS ? AND o.created_at<=?),
      ?,?,?, 'razorpay','test',?,?) ON CONFLICT(provider_payment_id) DO NOTHING`,
    p, order.id, order.payer_subject, order.invitation_id, order.revision_id, order.merchant_ref,
    order.provider_receipt, externalId, order.amount_paisa, order.hosting_offer, order.hosting_days, now,
    order.amount_paisa, order.currency, now, order.merchant_ref, razorpayPaymentId)
    : bind(DB, `INSERT INTO payment_captures (provider_payment_id,order_id,amount_paisa,currency,verified_at)
              VALUES (?,?,?,?,?) ON CONFLICT(provider_payment_id) DO NOTHING`,
      p, order.id, order.amount_paisa, order.currency, now);
  // A missing current bound row makes the NOT NULL order_id fail, rolling
  // back the same D1 batch. A known capture on another order cannot grant.
  // Only this first verified capture controls settlement. Any companions from the
  // same provider list go into the same transaction as evidence, not grants.
  const effects = [
    capture,
    bind(DB, `UPDATE payment_orders SET state='paid',paid_at=COALESCE(paid_at,?),
              provider_order_id=?,payment_session_id=NULL WHERE id=?
              AND EXISTS (SELECT 1 FROM payment_captures c WHERE c.provider_payment_id=? AND c.order_id=payment_orders.id)`,
      now, externalId, order.id, p),
  ];
  if(team) {
    // Verified team TEST capture is evidence only: no hosting entitlement/job.
    effects.push(bind(DB, `UPDATE payment_orders SET state='superseded',payment_session_id=NULL
      WHERE invitation_id=? AND id<>? AND state IN ('creating','active','paid_pending')
      AND EXISTS(SELECT 1 FROM payment_captures c WHERE c.provider_payment_id=? AND c.order_id=?)`,
      order.invitation_id,order.id,p,order.id));
  } else effects.push(
    bind(DB, `INSERT INTO entitlements (invitation_id,order_id,granted_at)
              SELECT o.invitation_id,o.id,? FROM payment_orders o
              JOIN payment_captures c ON c.order_id=o.id
              WHERE o.id=? AND o.state='paid' AND c.provider_payment_id=?
              ON CONFLICT(invitation_id) DO NOTHING`, now, order.id, p),
    bind(DB, `UPDATE payment_orders SET state='superseded',payment_session_id=NULL
              WHERE invitation_id=? AND id<>? AND state IN ('creating','active','paid_pending')
              AND EXISTS (SELECT 1 FROM entitlements e WHERE e.invitation_id=payment_orders.invitation_id)`,
      order.invitation_id, order.id),
    initialPublicationStatement(env, { invitationId: order.invitation_id, revisionId: order.revision_id, orderId: order.id, now,
      expiresAt: order.hosting_days == null ? null : now + order.hosting_days * 86400000 }),
  );
  if (!bound && companions.size) {
    // Never adopt a secondary ID as a substitute if the primary belongs to another order.
    effects.push(bind(DB, `INSERT INTO payment_captures (provider_payment_id,order_id,amount_paisa,currency,verified_at)
      SELECT candidate.value,?,?,?,? FROM json_each(?) candidate
      WHERE EXISTS (SELECT 1 FROM payment_captures c WHERE c.provider_payment_id=? AND c.order_id=?)
      ON CONFLICT(provider_payment_id) DO NOTHING`,
    order.id, order.amount_paisa, order.currency, now, JSON.stringify([...companions]), p, order.id));
  }
  await DB.batch(effects);
  const recordedCapture = await first(DB, "SELECT order_id FROM payment_captures WHERE provider_payment_id=?", p);
  if (recordedCapture?.order_id !== order.id) throw problem(409, bound ? "RAZORPAY_PAYMENT_REFERENCE_CONFLICT" : "CASHFREE_PAYMENT_REFERENCE_CONFLICT");
}

async function reconcileOrder(env, order, options = {}) {
  if (order.provider === RAZORPAY) return reconcileRazorpayOrder(env, order, options);
  if (order.provider !== PROVIDER) throw problem(503, "PAYMENT_PROVIDER_NOT_CONFIGURED");
  gatewayConfig(env);
  const DB = store(env);
  const fetcher = options.fetcher ?? fetch;
  const now = requestClock(options);
  // Bad gateway or DB responses don't suppress a later attempt permanently.
  await run(DB, "UPDATE payment_orders SET last_checked_at=? WHERE id=?", now, order.id);
  if (order.state === "paid") return;
  const remote = await callCashfree(env, pathFor(order.id), { missing: true }, fetcher);
  if (!remote) {
    if (order.state === "creating" && order.expires_at <= now) {
      await run(DB, `UPDATE payment_orders SET state='expired' WHERE id=? AND state='creating'`, order.id);
    } else if (order.state !== "creating" && order.state !== "expired") {
      throw problem(503, "CASHFREE_ORDER_PENDING");
    }
    return;
  }
  await updateProviderOrder(DB, order, remote);
  if (remote.order_status !== "PAID") return;
  const payments = await callCashfree(env, pathFor(order.id) + "/payments", {}, fetcher);
  if (!Array.isArray(payments)) throw problem(503, "CASHFREE_RESPONSE_INVALID");
  const captured = payments.find(payment => matchingCapture(order, payment));
  if (!captured) throw problem(503, "CASHFREE_PAYMENT_NOT_CONFIRMED");
  await verifyAndGrant(env, order, remote, captured, now, payments);
}

export async function reconcilePaymentOrder(env, { orderId, ownerId }, options = {}) {
  if (!validOrderId(orderId) || !validKey(ownerId)) throw problem(404, "PAYMENT_ORDER_NOT_FOUND");
  const order = await first(store(env), ownedOrderSql, orderId, ownerId);
  if (!order || (order.provider === RAZORPAY && order.payer_subject !== ownerId)) throw problem(404, "PAYMENT_ORDER_NOT_FOUND");
  if (order.state !== "paid") {
    // Another check can refresh this row even after the customer's request reserved its retry slot.
    // Do not report a stale snapshot as the result of a new provider check.
    if (requestClock(options) - order.last_checked_at < PAYMENT_CHECK_INTERVAL_MS)
      throw problem(429, "payment_check_cooldown");
    await reconcileOrder(env, order, options);
  }
  return readPaymentOrder(env, { orderId, ownerId });
}

export async function reconcilePendingPayments(env, options = {}) {
  if(env.TEAM_TEST_ONLY==='true')return {checked:0,errors:0,configured:false};
  const { limit = 8 } = options;
  // Missing credentials must fail closed, without repeated outbound attempts.
  const cashfree = !!env.CASHFREE_CLIENT_ID && !!env.CASHFREE_CLIENT_SECRET && env.CASHFREE_MODE === "sandbox";
  const razorpay = razorpayConfig(env, options);
  if (!cashfree && !razorpay) return { checked: 0, errors: 0, configured: false };
  const DB = store(env);
  const now = requestClock(options);
  // A different retained merchant must not consume this binding's polling
  // slots. The legacy-only branch never references the optional schema fields.
  const scope = razorpay ? "(provider=? OR (provider=? AND provider_mode='test' AND merchant_ref=?))" : "provider=?";
  const args = razorpay ? [cashfree ? PROVIDER : "", RAZORPAY, razorpay.cfg.merchantRef] : [PROVIDER];
  const rows = await bind(DB, `SELECT * FROM payment_orders WHERE ${scope} AND (
    (state IN ('creating','active','paid_pending') AND last_checked_at<=?) OR
    (state IN ('expired','superseded') AND created_at>? AND last_checked_at<=?))
    ORDER BY CASE WHEN state IN ('expired','superseded') THEN 1 ELSE 0 END,
             last_checked_at,created_at LIMIT ?`, ...args, now - PAYMENT_CHECK_INTERVAL_MS,
  now - LATE_RECONCILE_MS, now - LATE_CHECK_INTERVAL_MS,
  Math.max(1, Math.min(20, Number.isSafeInteger(limit) ? limit : 8))).all();
  let checked = 0;
  let errors = 0;
  for (const row of rows.results ?? []) {
    checked++;
    try { await reconcileOrder(env, row, options); }
    catch { errors++; }
  }
  return { checked, errors, configured: true };
}

// Proposed engineering-local TEST gate only; actual mounted config remains
// controller-owned. No global Razorpay fetch fallback or browser-selected
// provider. Resume/reconcile use original stored binding, not current offer.
function razorpayConfig(env, options) {
  if (env.RAZORPAY_TEST_ENABLED !== "true" || typeof options?.fetcher !== "function") return null;
  const team=validTestCaptureContext(env,options.teamTest);
  if(env.TEAM_TEST_ONLY==='true'&&!team)return null;
  if(!team){
    if(env.APP_ENV!=="development"||env.AUTH_LOCAL_DEV!=="true")return null;
    let u;
    try { u = new URL(env.APP_ORIGIN); } catch { return null; }
    if (u.origin !== env.APP_ORIGIN || (u.protocol !== "https:" && !(env.LOCAL_TEST_MOUNT==="true" && u.origin==="http://127.0.0.1:8789")) ||
        !["localhost","127.0.0.1"].includes(u.hostname)) return null;
  }
  const cfg = { enabled: true, provider: RAZORPAY, mode: "test",
    merchantRef: env.RAZORPAY_TEST_MERCHANT_REF, keyId: env.RAZORPAY_TEST_KEY_ID, keySecret: env.RAZORPAY_TEST_KEY_SECRET };
  const transport = createRazorpayTestTransport(cfg, options.fetcher);
  return transport ? { cfg, transport, team } : null;
}
// Existing bound-order recovery readiness is independent of current
// selected provider, price or offer. Per-order merchant scope remains checked
// by the actual persisted-order operation, not this static hint.
export function razorpayTestRecoveryConfigured(env, options = {}) {
  return Boolean(env && razorpayConfig(env, options));
}
// Proposed local-only readiness hint for the existing catalogue/new-order
// route. Uses the same trusted transport gate and server TEST offer; never
// calls a provider or permits an order by itself. Resume is independent.
export function razorpayTestCheckoutQuote(env, options = {}) {
  if (env?.PAYMENT_TEST_PROVIDER !== RAZORPAY || !razorpayConfig(env, options)) return null;
  const text = String(env.PAYMENT_PRICE_PAISA ?? "");
  const price = Number(text);
  if (!/^\d+$/.test(text) || !Number.isSafeInteger(price) || price < 100 || price > 100000000) return null;
  try {
    const offer = hostingOffer(env, {currency: INR, amountPaisa: price},options.teamTest);
    if (!offer || env.RAZORPAY_TEST_OFFER_KEY !== offer.key) return null;
    return {amountPaisa: price, currency: INR, hostingOfferKey: offer.key};
  } catch (error) {
    if (error?.code === "hosting_offer_unavailable") return null;
    throw error;
  }
}
function requireRazorpayConfig(env, options, order = null) {
  const ctx = razorpayConfig(env, options);
  if (!ctx || (order && (order.provider !== RAZORPAY || order.provider_mode !== "test" ||
    order.merchant_ref !== ctx.cfg.merchantRef || (ctx.team&&!validTestCaptureContext(env,options.teamTest,order.payer_subject))))) throw problem(503, "RAZORPAY_TEST_UNAVAILABLE");
  return ctx;
}
const rzOrderId = x => typeof x === "string" && /^order_[A-Za-z0-9]+$/.test(x) && x.length <= 128;
const rzPaymentId = x => typeof x === "string" && /^pay_[A-Za-z0-9]+$/.test(x) && x.length <= 128;
const rzPin = order => ({provider: RAZORPAY, mode: "test", merchantRef: order.merchant_ref,
  receipt: order.provider_receipt, amountPaisa: order.amount_paisa, currency: order.currency,
  providerOrderId: order.provider_order_id});
const rzCaptureKey = (order, paymentId) => "razorpay:test:" + order.merchant_ref + ":" + paymentId;
async function rzCurrent(DB, order) {
  return first(DB, `SELECT o.* FROM payment_orders o JOIN invitations i ON i.id=o.invitation_id
    JOIN revisions r ON r.id=o.revision_id AND r.invitation_id=i.id
    WHERE o.id=? AND i.owner_id=o.payer_subject AND o.payer_subject=? AND o.provider='razorpay'
      AND o.provider_mode='test' AND o.merchant_ref=? AND o.provider_receipt=?`,
    order.id, order.payer_subject, order.merchant_ref, order.provider_receipt);
}
async function rzResponse(env, order, ctx, options, handoff = false) {
  const DB = store(env), current = await rzCurrent(DB,order);
  if (!current) throw problem(404,"PAYMENT_ORDER_NOT_FOUND");
  const entitled = await first(DB,entitlementSql,current.invitation_id);
  const result = orderResult(current,entitled);
  if (handoff && ctx && !entitled && current.state === "active" && current.expires_at > requestClock(options) &&
      rzOrderId(current.provider_order_id)) result.checkout = {provider:RAZORPAY, mode:"test",
    keyId:ctx.cfg.keyId, providerOrderId:current.provider_order_id, amountPaisa:current.amount_paisa, currency:INR};
  return result;
}
async function attachRazorpayOrder(env, order, providerId, fresh) {
  if (!rzOrderId(providerId)) throw problem(503,"RAZORPAY_ORDER_UNAVAILABLE");
  const DB = store(env);
  await run(DB,`UPDATE payment_orders SET provider_order_id=?,state=?
    WHERE id=? AND provider='razorpay' AND provider_mode='test' AND merchant_ref=? AND provider_receipt=?
      AND state='creating' AND provider_order_id IS NULL
      AND EXISTS(SELECT 1 FROM invitations i WHERE i.id=payment_orders.invitation_id AND i.owner_id=payment_orders.payer_subject)`,
    providerId,fresh?"active":"creating",order.id,order.merchant_ref,order.provider_receipt);
  const current = await rzCurrent(DB,order);
  if (!current || current.provider_order_id !== providerId) throw problem(503,"RAZORPAY_ORDER_UNAVAILABLE");
  return current;
}
function requireOriginalRazorpayOffer(order,offer,price) {
  if (order.hosting_offer!==offer.key || order.amount_paisa!==price ||
      order.hosting_days!==offer.days || order.currency!==INR) throw problem(409,"hosting_offer_changed");
}
async function createRazorpayOrder(env,input,options) {
  const DB=store(env), ctx=requireRazorpayConfig(env,options);
  const {invitationId,ownerId,revisionId}=input;
  if(ctx.team&&!validTestCaptureContext(env,options.teamTest,ownerId))throw problem(403,'RAZORPAY_TEST_UNAVAILABLE');
  const price=Number(env.PAYMENT_PRICE_PAISA);
  if (!/^\d+$/.test(String(env.PAYMENT_PRICE_PAISA??"")) || !Number.isSafeInteger(price) || price<100 || price>100000000)
    throw problem(503,"PAYMENT_PRICE_NOT_CONFIGURED");
  const offer=hostingOffer(env,{currency:INR,amountPaisa:price},options.teamTest);
  if (!offer || env.RAZORPAY_TEST_OFFER_KEY!==offer.key || input.hostingOfferKey!==offer.key)
    throw problem(409,"hosting_offer_changed");
  const now=requestClock(options);
  if (!Number.isSafeInteger(now)||now<1) throw problem(503,"RAZORPAY_TEST_UNAVAILABLE");
  if (await first(DB,entitlementSql,invitationId)) throw problem(409,"INVITATION_ALREADY_ENTITLED");
  const renewal=ctx.team&&offer.key===annualTest.key&&input.renewalOf;
  if(ctx.team&&!renewal&&await first(DB,"SELECT id FROM payment_orders WHERE invitation_id=? AND state='paid'",invitationId))throw problem(409,'INVITATION_ALREADY_PAID_TEST');
  let order=await first(DB,openOrderSql,invitationId);
  if (order) {
    if (order.provider!==RAZORPAY || order.payer_subject!==ownerId || order.revision_id!==revisionId)
      throw problem(409,"PAYMENT_ORDER_ALREADY_OPEN");
    requireOriginalRazorpayOffer(order,offer,price);
    return resumeRazorpayOrder(env,order,options);
  }
  const id="shv_"+crypto.randomUUID().replaceAll("-","");
  // Only the winning INSERT RETURNING caller may make one create request.
  // Unknown ACK, lost DB response or later resume recover by receipt only.
  const inserted=await first(DB,`INSERT INTO payment_orders
    (id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at,
      hosting_offer,hosting_days,provider_mode,merchant_ref,provider_receipt,payer_subject)
    SELECT ?,i.id,r.id,?,?,'razorpay',?,'creating',?,?,?,?,'test',?,?,?
    FROM invitations i JOIN revisions r ON r.invitation_id=i.id
    WHERE i.id=? AND i.owner_id=? AND r.id=? AND ${renewal?`EXISTS(SELECT 1 FROM payment_orders prev WHERE prev.id=? AND prev.invitation_id=i.id AND prev.state='paid' AND prev.revision_id=r.id AND prev.payer_subject=i.owner_id AND prev.hosting_offer=? AND prev.provider='razorpay' AND prev.provider_mode='test')`:'r.draft_version=i.draft_version'}
    AND NOT EXISTS(SELECT 1 FROM entitlements e WHERE e.invitation_id=i.id)
    ${ctx.team&&!renewal?`AND NOT EXISTS(SELECT 1 FROM payment_orders p WHERE p.invitation_id=i.id AND p.state='paid')`:''}
    ${env.commerceSequence ? `AND ?=(SELECT MAX(seq) FROM commerce_events WHERE action IN ('activate','retire'))
        AND EXISTS (SELECT 1 FROM commerce_events WHERE seq=? AND action='activate'
          AND COALESCE(json_extract(terms,'$.validFrom'),0)<=?
          AND COALESCE(json_extract(terms,'$.validUntil'),9007199254740991)>?)` : ''}
    ON CONFLICT DO NOTHING RETURNING *`,
    id,price,INR,renewal?'renew:'+renewal:crypto.randomUUID(),now,now+ORDER_DURATION_MS,offer.key,offer.days,ctx.cfg.merchantRef,id,ownerId,
    invitationId,ownerId,revisionId,...(renewal?[renewal,offer.key]:[]),...(env.commerceSequence?[env.commerceSequence,env.commerceSequence,now,now]:[]));
  if (!inserted) {
    order=await first(DB,openOrderSql,invitationId);
    if (!order || order.provider!==RAZORPAY || order.payer_subject!==ownerId || order.revision_id!==revisionId)
      throw problem(409,"PAYMENT_ORDER_ALREADY_OPEN");
    requireOriginalRazorpayOffer(order,offer,price);
    return resumeRazorpayOrder(env,order,options);
  }
  const candidate=await ctx.transport.createOrder(rzPin(inserted));
  if (candidate.kind==="authentication_failed") throw problem(401,"RAZORPAY_AUTH_FAILED");
  if (candidate.kind!=="order_candidate") throw problem(500,"RAZORPAY_ORDER_UNAVAILABLE");
  order=await attachRazorpayOrder(env,inserted,candidate.providerOrderId,true);
  return rzResponse(env,order,ctx,options,true);
}
async function resumeRazorpayOrder(env,order,options) {
  const DB=store(env);
  if (await first(DB,entitlementSql,order.invitation_id) || order.state==="paid")
    return rzResponse(env,order,null,options);
  const ctx=requireRazorpayConfig(env,options,order);
  const ready=await reconcileRazorpayOrder(env,order,options);
  return rzResponse(env,order,ctx,options,ready);
}
async function reconcileRazorpayOrder(env,order,options={},expectedPaymentId=null) {
  const DB=store(env), ctx=requireRazorpayConfig(env,options,order);
  const now=requestClock(options);
  order=await rzCurrent(DB,order);
  if (!order) throw problem(404,"PAYMENT_ORDER_NOT_FOUND");
  if (order.state==="paid") return false;
  if (!Number.isSafeInteger(now)||now<order.created_at) throw problem(503,"RAZORPAY_TEST_UNAVAILABLE");
  await run(DB,"UPDATE payment_orders SET last_checked_at=? WHERE id=?",now,order.id);
  if (order.provider_order_id===null) {
    if (expectedPaymentId!==null) throw problem(503,"RAZORPAY_ORDER_UNAVAILABLE");
    const recovered=await ctx.transport.recoverOrder(rzPin(order));
    if (recovered.kind!=="order_candidate") throw problem(503,"RAZORPAY_ORDER_UNAVAILABLE");
    order=await attachRazorpayOrder(env,order,recovered.providerOrderId,false);
  }
  const observed=await ctx.transport.observeOrder(rzPin(order));
  if (observed.kind==="capture_candidate" && observed.providerOrderId===order.provider_order_id &&
      rzPaymentId(observed.providerPaymentId) && (expectedPaymentId===null||expectedPaymentId===observed.providerPaymentId)) {
    await commitVerifiedCapture(env,order,order.provider_order_id,rzCaptureKey(order,observed.providerPaymentId),now,new Set(),observed.providerPaymentId,options.teamTest);
    return false;
  }
  if (observed.kind==="pending" && expectedPaymentId===null) {
    // Never reopen a paid-pending or elapsed order from a later pending read.
    await run(DB,"UPDATE payment_orders SET state='active' WHERE id=? AND state='creating' AND provider='razorpay' AND provider_order_id=? AND expires_at>?",order.id,order.provider_order_id,now);
    return true;
  }
  if (observed.kind==="review_required" || observed.kind==="capture_candidate" || expectedPaymentId!==null) {
    await run(DB,"UPDATE payment_orders SET state='paid_pending' WHERE id=? AND state IN ('creating','active') AND provider='razorpay'",order.id);
  }
  // Local expiry or unavailable observation is NOT terminal provider proof.
  throw problem(503,"RAZORPAY_PAYMENT_UNCONFIRMED");
}

// Future existing verified-owner same-origin callback dispatch only. This
// function is not mounted, accepts no client payer/amount/provider choice,
// and never treats a callback signature as a captured payment.
export async function verifyRazorpayCheckout(env,{orderId,ownerId,callback},options={}) {
  if (!validOrderId(orderId)||!validKey(ownerId)) throw problem(404,"PAYMENT_ORDER_NOT_FOUND");
  const DB=store(env), order=await first(DB,ownedOrderSql,orderId,ownerId);
  if (!order||order.provider!==RAZORPAY||order.payer_subject!==ownerId||!callback||
      !rzPaymentId(callback.razorpay_payment_id)||callback.razorpay_order_id!==order.provider_order_id)
    throw problem(404,"PAYMENT_ORDER_NOT_FOUND");
  const ctx=requireRazorpayConfig(env,options,order);
  const previous=await first(DB,"SELECT order_id FROM payment_captures WHERE provider_payment_id=?",rzCaptureKey(order,callback.razorpay_payment_id));
  // A claimed callback cannot become an unclaimed proof by replay. Never
  // distinguish a prior reference (on this or any other order) from an
  // invalid callback; the existing own-order status read is recovery.
  if (previous) throw problem(400,"RAZORPAY_CALLBACK_INVALID");
  const proof=await verifyRazorpayTestCheckoutSignature(rzPin(order),{
    provider:RAZORPAY,mode:"test",merchantRef:ctx.cfg.merchantRef,keySecret:ctx.cfg.keySecret
  },callback,{kind:"unclaimed",providerOrderId:order.provider_order_id,providerPaymentId:callback.razorpay_payment_id});
  if (proof.kind!=="authenticated_callback") throw problem(400,"RAZORPAY_CALLBACK_INVALID");
  if (order.state==="paid") throw problem(409,"RAZORPAY_PAYMENT_REVIEW_REQUIRED");
  await reconcileRazorpayOrder(env,order,options,proof.providerPaymentId);
  return rzResponse(env,order,null,options);
}

async function readWebhookBytes(request) {
  const len = request.headers.get("content-length");
  if (len && Number(len) > MAX_BODY_BYTES) throw problem(413, "CASHFREE_WEBHOOK_TOO_LARGE");
  const reader = request.body?.getReader();
  if (!reader) throw problem(400, "CASHFREE_WEBHOOK_BODY_REQUIRED");
  let count = 0;
  const chunks = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      count += value.length;
      if (count > MAX_BODY_BYTES) {
        await reader.cancel();
        throw problem(413, "CASHFREE_WEBHOOK_TOO_LARGE");
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const result = new Uint8Array(count);
  let index = 0;
  for (const chunk of chunks) { result.set(chunk, index); index += chunk.length; }
  return result;
}

export async function verifyCashfreeSignature(secret, timestamp, signature, raw) {
  if (!secret || !/^\d{10}(?:\d{3})?$/.test(timestamp ?? "") ||
      typeof signature !== "string" || !/^[A-Za-z0-9+/]{43}=$/.test(signature)) return false;
  let sig;
  try { sig = Uint8Array.from(atob(signature), c => c.charCodeAt(0)); }
  catch { return false; }
  const prefix = encoder.encode(timestamp);
  const bytes = typeof raw === "string" ? encoder.encode(raw) : raw;
  if (!(bytes instanceof Uint8Array)) return false;
  const input = new Uint8Array(prefix.length + bytes.length);
  input.set(prefix);
  input.set(bytes, prefix.length);
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  return crypto.subtle.verify("HMAC", key, sig, input);
}

export async function receivePaymentWebhook(env, request, options = {}) {
  const { secret } = gatewayConfig(env);
  const raw = await readWebhookBytes(request);
  const valid = await verifyCashfreeSignature(secret, request.headers.get("x-webhook-timestamp"),
    request.headers.get("x-webhook-signature"), raw);
  if (!valid) throw problem(401, "CASHFREE_SIGNATURE_INVALID");
  let event;
  try { event = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw)); }
  catch { throw problem(400, "CASHFREE_WEBHOOK_JSON_INVALID"); }
  if (!event || typeof event !== "object" || Array.isArray(event) || typeof event.type !== "string") {
    throw problem(400, "CASHFREE_WEBHOOK_JSON_INVALID");
  }
  if (event.type !== "PAYMENT_SUCCESS_WEBHOOK") return { received: true, ignored: "not_success_event" };
  const incoming = event.data?.order;
  const notice = event.data?.payment;
  if (!validOrderId(incoming?.order_id) || !validProviderId(notice?.cf_payment_id) ||
      notice?.payment_status !== "SUCCESS") return { received: true, ignored: "not_matching_payment" };
  const DB = store(env);
  const order = await first(DB, orderByIdSql, incoming.order_id);
  if (!order || order.provider !== PROVIDER) return { received: true, ignored: "unknown_order" };
  if (incoming.order_currency !== order.currency || notice.payment_currency !== order.currency ||
      cashfreeAmountToPaise(incoming.order_amount) !== order.amount_paisa ||
      cashfreeAmountToPaise(notice.payment_amount) !== order.amount_paisa) {
    throw problem(400, "CASHFREE_WEBHOOK_AMOUNT_MISMATCH");
  }
  const paymentId = String(notice.cf_payment_id);
  const recorded = await first(DB, "SELECT order_id FROM payment_captures WHERE provider_payment_id=?", paymentId);
  if (recorded) {
    if (recorded.order_id !== order.id) throw problem(409, "CASHFREE_PAYMENT_REFERENCE_CONFLICT");
    return { received: true, duplicate: true };
  }
  const fetcher = options.fetcher ?? fetch;
  const external = await callCashfree(env, pathFor(order.id), {}, fetcher);
  const capture = await callCashfree(env, pathFor(order.id) + "/payments/" + encodeURIComponent(paymentId), {}, fetcher);
  if (!matchingCapture(order, capture, paymentId)) throw problem(503, "CASHFREE_PAYMENT_NOT_CONFIRMED");
  await verifyAndGrant(env, order, external, capture, requestClock(options));
  return { received: true, verified: true };
}

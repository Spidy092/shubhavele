import { hostingOffer } from './hosting-offer.mjs';
// Cashfree Payments API (sandbox only). Keep credentials and payment verification server-side.
import { initialPublicationStatement } from "./publication.mjs";

const CASHFREE = "https://sandbox.cashfree.com/pg";
const API_VERSION = "2025-01-01";
const PROVIDER = "cashfree_sandbox";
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
  if (!order) throw problem(404, "PAYMENT_ORDER_NOT_FOUND");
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
  if (!order) return null;
  const { paymentSessionId, ...summary } = orderResult(order, { order_id: order.entitlement_order_id });
  return summary;
}

async function updateProviderOrder(DB, order, providerOrder) {
  if (!matchingOrder(order, providerOrder)) throw problem(503, "CASHFREE_ORDER_MISMATCH");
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

export async function createPaymentOrder(env, input, options = {}) {
  const { invitationId, ownerId, revisionId } = input ?? {};
  if (![invitationId, ownerId, revisionId].every(validKey)) throw problem(404, "INVITATION_REVISION_NOT_FOUND");
  const DB = store(env);
  const allowed = await first(DB, `SELECT i.id FROM invitations i JOIN revisions r ON r.invitation_id=i.id
                                  WHERE i.id=? AND i.owner_id=? AND r.id=?`, invitationId, ownerId, revisionId);
  if (!allowed) throw problem(404, "INVITATION_REVISION_NOT_FOUND");
  const config = createConfig(env);
  const phone = normalizePhone(input.customerPhone);
  let entitled = await first(DB, entitlementSql, invitationId);
  if (entitled) throw problem(409, "INVITATION_ALREADY_ENTITLED");
  const now = requestClock(options);
  const offer = hostingOffer(env, {currency:INR, amountPaisa:config.price});
  if (offer?.key !== input.hostingOfferKey) throw problem(409, "hosting_offer_changed");
  let order = await first(DB, openOrderSql, invitationId);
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
  if (order?.invitation_id !== invitationId) throw problem(404, "PAYMENT_ORDER_NOT_FOUND");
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
  if (!matchingOrder(order, externalOrder) || externalOrder.order_status !== "PAID" ||
      !matchingCapture(order, payment)) {
    throw problem(503, "CASHFREE_PAYMENT_NOT_CONFIRMED");
  }
  const DB = store(env);
  const p = String(payment.cf_payment_id);
  // Only this first verified capture controls settlement. Any companions from the
  // same provider list go into the same transaction as evidence, not grants.
  const effects = [
    bind(DB, `INSERT INTO payment_captures (provider_payment_id,order_id,amount_paisa,currency,verified_at)
              VALUES (?,?,?,?,?) ON CONFLICT(provider_payment_id) DO NOTHING`,
      p, order.id, order.amount_paisa, order.currency, now),
    bind(DB, `UPDATE payment_orders SET state='paid',paid_at=COALESCE(paid_at,?),
              provider_order_id=?,payment_session_id=NULL WHERE id=?
              AND EXISTS (SELECT 1 FROM payment_captures c WHERE c.provider_payment_id=? AND c.order_id=payment_orders.id)`,
      now, String(externalOrder.cf_order_id), order.id, p),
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
  ];
  const companions = new Set();
  for (const candidate of discovered) if (matchingCapture(order, candidate)) companions.add(String(candidate.cf_payment_id));
  companions.delete(p);
  if (companions.size) {
    // Never adopt a secondary ID as a substitute if the primary belongs to another order.
    effects.push(bind(DB, `INSERT INTO payment_captures (provider_payment_id,order_id,amount_paisa,currency,verified_at)
      SELECT candidate.value,?,?,?,? FROM json_each(?) candidate
      WHERE EXISTS (SELECT 1 FROM payment_captures c WHERE c.provider_payment_id=? AND c.order_id=?)
      ON CONFLICT(provider_payment_id) DO NOTHING`,
    order.id, order.amount_paisa, order.currency, now, JSON.stringify([...companions]), p, order.id));
  }
  await DB.batch(effects);
  const capture = await first(DB, "SELECT order_id FROM payment_captures WHERE provider_payment_id=?", p);
  if (capture?.order_id !== order.id) throw problem(409, "CASHFREE_PAYMENT_REFERENCE_CONFLICT");
}

async function reconcileOrder(env, order, options = {}) {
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
  if (!order) throw problem(404, "PAYMENT_ORDER_NOT_FOUND");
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
  const { limit = 8 } = options;
  // Missing credentials must fail closed, without repeated outbound attempts.
  if (!env.CASHFREE_CLIENT_ID || !env.CASHFREE_CLIENT_SECRET ||
      env.CASHFREE_MODE !== "sandbox") return { checked: 0, errors: 0, configured: false };
  const DB = store(env);
  const now = requestClock(options);
  const rows = await bind(DB, `SELECT * FROM payment_orders WHERE
    (state IN ('creating','active','paid_pending') AND last_checked_at<=?) OR
    (state IN ('expired','superseded') AND created_at>? AND last_checked_at<=?)
    ORDER BY CASE WHEN state IN ('expired','superseded') THEN 1 ELSE 0 END,
             last_checked_at,created_at LIMIT ?`, now - PAYMENT_CHECK_INTERVAL_MS,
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
  if (!order) return { received: true, ignored: "unknown_order" };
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

import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createHmac } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import {
  cashfreeAmountToPaise, createPaymentOrder, receivePaymentWebhook, readPaymentOrder, readInvitationCheckout, resumePaymentOrder,
  reconcilePaymentOrder, reconcilePendingPayments, verifyCashfreeSignature,
} from "../workers/application/payments.mjs";

const T = 1_850_000_000_000;
const SECRET = "fictional-sandbox-secret";
const PATH = new URL("../workers/application/migrations/", import.meta.url);
const OWNER = { invitationId: "inv-one", revisionId: "rev-one", ownerId: "owner-one", customerPhone: "+91 98765 43210" };
const claims = { order_amount: 49, order_currency: "INR" };

function testDatabase() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys=ON");
  for (const f of readdirSync(PATH).filter(f => f.endsWith(".sql")).sort()) {
    sqlite.exec(readFileSync(new URL(f, PATH), "utf8"));
  }
  const invite = sqlite.prepare(`INSERT INTO invitations
    (id,owner_id,public_id,template_id,draft,draft_version,created_at,updated_at) VALUES (?,?,?,'fixture','{}',2,?,?)`);
  const rev = sqlite.prepare(`INSERT INTO revisions (id,invitation_id,draft_version,snapshot,created_at) VALUES (?,?,?,'{}',?)`);
  invite.run("inv-one","owner-one","public-one",T,T);
  invite.run("inv-two","owner-two","public-two",T,T);
  rev.run("rev-one","inv-one",1,T);
  rev.run("rev-new","inv-one",2,T);
  rev.run("rev-two","inv-two",1,T);
  const DB = {
    sqlite, failAt: null,
    prepare(sql) {
      return {
        bind(...values) {
          const statement = sqlite.prepare(sql);
          return {
            first: async () => statement.get(...values) ?? null,
            run: async () => ({ success: true, meta: statement.run(...values) }),
            all: async () => ({ results: statement.all(...values) }),
            sync: () => statement.run(...values),
          };
        },
      };
    },
    async batch(list) {
      sqlite.exec("BEGIN IMMEDIATE");
      try {
        const data = list.map((statement, index) => {
          if (index === this.failAt) throw new Error("simulated atomic write failure");
          return statement.sync();
        });
        sqlite.exec("COMMIT");
        return data;
      } catch (e) {
        sqlite.exec("ROLLBACK");
        throw e;
      }
    },
  };
  return DB;
}

function testGateway() {
  const orders = new Map();
  const calls = [];
  let sequence = 3200;
  const impl = {
    orders,
    calls,
    throwAfterPost: false,
    lookupFails: false,
    capture(orderId, providerPaymentId = "884000001", overrides = {}) {
      const order = orders.get(orderId);
      assert.ok(order);
      order.order_status = "PAID";
      const payment = { order_id: orderId, cf_payment_id: providerPaymentId, payment_status: "SUCCESS",
        payment_amount: order.order_amount, payment_currency: "INR", is_captured: true, ...overrides };
      order.payments.push(payment);
      return payment;
    },
    async fetcher(url, options) {
      const path = new URL(url);
      assert.equal(path.origin,"https://sandbox.cashfree.com");
      assert.equal(options.redirect,"error");
      assert.equal(options.headers["x-api-version"],"2025-01-01");
      assert.equal(options.headers["x-client-id"],"fictional-id");
      assert.equal(options.headers["x-client-secret"],SECRET);
      calls.push({ path: path.pathname, ...options });
      if (path.pathname === "/pg/orders" && options.method === "POST") {
        const body = JSON.parse(options.body);
        if (orders.has(body.order_id)) return Response.json({error:"conflict"}, {status:409});
        const order = { ...body, cf_order_id: String(sequence++), order_status: "ACTIVE",
          payment_session_id: "session_" + body.order_id, payments: [] };
        orders.set(body.order_id,order);
        if (impl.throwAfterPost) throw new Error("connection lost after provider wrote order");
        return Response.json(order);
      }
      if (impl.lookupFails) return Response.json({}, {status:503});
      const [,pg,kind,orderId,sub,paymentId] = path.pathname.split("/");
      assert.equal(pg,"pg"); assert.equal(kind,"orders");
      const order = orders.get(orderId);
      if (!order) return Response.json({}, {status:404});
      if (sub !== "payments") return Response.json(order);
      if (!paymentId) return Response.json(order.payments);
      const match = order.payments.find(p=>String(p.cf_payment_id)===paymentId);
      return match ? Response.json(match) : Response.json({}, {status:404});
    },
  };
  return impl;
}

function fixture() {
  const DB = testDatabase();
  const gateway = testGateway();
  const env = { DB, CASHFREE_CLIENT_ID: "fictional-id", CASHFREE_CLIENT_SECRET: SECRET,
    CASHFREE_MODE: "sandbox", PAYMENT_PRICE_PAISA: "4900", APP_ORIGIN: "https://shubhavele.example",
    CASHFREE_WEBHOOK_URL: "https://shubhavele.example/api/webhooks/cashfree" };
  const options = { now: () => T, fetcher: gateway.fetcher };
  return { DB, gateway, env, options };
}

function signedText(body, timestamp = String(T), signature = null) {
  const value = signature ?? createHmac("sha256",SECRET).update(timestamp + body).digest("base64");
  return new Request("https://shubhavele.example/api/webhooks/cashfree", {
    method:"POST", headers:{"x-webhook-timestamp":timestamp,"x-webhook-signature":value,
      "content-type":"application/json"}, body,
  });
}
function success(orderId, paymentId = "884000001", override = {}) {
  // Intentionally use non-canonical decimal spellings: signature must use these exact bytes.
  const text = JSON.stringify({ type:"PAYMENT_SUCCESS_WEBHOOK", data:{
    order:{order_id:orderId,...claims},
    payment:{cf_payment_id:paymentId,payment_status:"SUCCESS",payment_amount:49,payment_currency:"INR",...override}
  }});
  return text.replace('"order_amount":49,','"order_amount":49.00,');
}
const rows = (DB, table) => Number(DB.sqlite.prepare("SELECT count(*) AS total FROM " + table).get().total);

test("amount parser performs exact paise conversion and refuses precision loss", () => {
  assert.equal(cashfreeAmountToPaise("49.01"),4901);
  assert.equal(cashfreeAmountToPaise("49.00"),4900);
  assert.equal(cashfreeAmountToPaise(49.1),4910);
  for (const value of [49.001,"4.999","-1","1e2",true,null,{}," 49.00"]) assert.equal(cashfreeAmountToPaise(value),null);
});

test("missing credentials and non-sandbox config fail closed without remote calls", async () => {
  const { DB, gateway, env, options } = fixture();
  await assert.rejects(createPaymentOrder({ ...env, CASHFREE_CLIENT_SECRET: "" }, OWNER, options), {status:503});
  await assert.rejects(createPaymentOrder({ ...env, CASHFREE_MODE: "production" }, OWNER, options), {status:503});
  await assert.rejects(createPaymentOrder({ ...env, APP_ENV: "production" }, OWNER, options), {status:503,code:"live_checkout_not_approved"});
  await assert.rejects(createPaymentOrder({ ...env, APP_ORIGIN: "http://unsafe.example" }, OWNER, options), {status:503});
  await assert.rejects(createPaymentOrder({ ...env, PAYMENT_PRICE_PAISA: "0" }, OWNER, options), {status:503});
  assert.deepEqual(await reconcilePendingPayments({ ...env, CASHFREE_CLIENT_SECRET:"" },options),
    {checked:0, errors:0, configured:false});
  assert.equal(gateway.calls.length,0);
  assert.equal(rows(DB,"payment_orders"),0);
});

test("order uses one checkout, configured INR price and authorized immutable revision", async () => {
  const { gateway, env, options } = fixture();
  await assert.rejects(createPaymentOrder(env,{ ...OWNER, ownerId:"owner-two" },options), {status:404});
  await assert.rejects(createPaymentOrder(env,{ ...OWNER, revisionId:"rev-two" },options), {status:404});
  const order = await createPaymentOrder(env,{...OWNER, amountPaisa:1, currency:"USD"},options);
  const repeat = await createPaymentOrder(env,OWNER,options);
  assert.equal(order.orderId,repeat.orderId);
  assert.equal(order.paymentSessionId,repeat.paymentSessionId);
  assert.equal(order.status,"active");
  assert.equal(order.amountPaisa,4900);
  assert.equal(order.entitled,false);
  assert.equal(gateway.calls.length,1);
  const body=JSON.parse(gateway.calls[0].body);
  assert.equal(body.order_amount,49);
  assert.equal(body.order_currency,"INR");
  assert.equal(body.customer_details.customer_phone,"9876543210");
  assert.equal(body.order_meta.return_url,"https://shubhavele.example/app/?order_id={order_id}");
  assert.equal(body.order_meta.notify_url,"https://shubhavele.example/api/webhooks/cashfree");
  assert.ok(gateway.calls[0].headers["x-idempotency-key"]);
  await assert.rejects(createPaymentOrder(env,{...OWNER, revisionId:"rev-new"},options), {status:409});
  await assert.rejects(readPaymentOrder(env,{orderId:order.orderId,ownerId:"owner-two"}),{status:404});
});

test("provider timeout after create recovers by Cashfree idempotency and keeps one row", async () => {
  const { DB, gateway, env, options } = fixture();
  gateway.throwAfterPost = true;
  await assert.rejects(createPaymentOrder(env,OWNER,options), {status:503,code:"CASHFREE_UNREACHABLE"});
  assert.equal(rows(DB,"payment_orders"),1);
  assert.equal(gateway.orders.size,1);
  gateway.throwAfterPost = false;
  const order = await createPaymentOrder(env,OWNER,options);
  assert.equal(order.status,"active");
  assert.equal(gateway.orders.size,1);
  assert.equal(gateway.calls[0].headers["x-idempotency-key"],gateway.calls[1].headers["x-idempotency-key"]);
});

test("signature rejects JSON changed after signing; valid non-success does not grant", async () => {
  const { DB, gateway, env, options } = fixture();
  const order = await createPaymentOrder(env,OWNER,options);
  const raw = success(order.orderId);
  const signature = createHmac("sha256",SECRET).update(String(T)+raw).digest("base64");
  assert.equal(await verifyCashfreeSignature(SECRET,String(T),signature,raw),true);
  assert.equal(await verifyCashfreeSignature(SECRET,String(T),signature,JSON.stringify(JSON.parse(raw))),false);
  await assert.rejects(receivePaymentWebhook(env,signedText(raw+" ",String(T),signature),options),{status:401});
  const failed = raw.replace("PAYMENT_SUCCESS_WEBHOOK","PAYMENT_FAILED_WEBHOOK");
  assert.deepEqual(await receivePaymentWebhook(env,signedText(failed),options),{received:true,ignored:"not_success_event"});
  await assert.rejects(receivePaymentWebhook(env,signedText(success(order.orderId,"884000001",{payment_amount:48})),options),
    {status:400,code:"CASHFREE_WEBHOOK_AMOUNT_MISMATCH"});
  assert.equal(gateway.calls.length,1);
  assert.equal(rows(DB,"entitlements"),0);
});

test("signed event still requires independently captured matching money", async () => {
  const { DB, gateway, env, options } = fixture();
  const order = await createPaymentOrder(env,OWNER,options);
  gateway.capture(order.orderId,"884000001",{is_captured:false});
  await assert.rejects(receivePaymentWebhook(env,signedText(success(order.orderId)),options),
    {status:503,code:"CASHFREE_PAYMENT_NOT_CONFIRMED"});
  assert.equal(rows(DB,"payment_captures"),0);
  assert.equal(rows(DB,"entitlements"),0);
});

test("success batch has one capture, entitlement and durable publication, even on repeated webhook", async () => {
  const { DB, gateway, env, options } = fixture();
  const order = await createPaymentOrder(env,OWNER,options);
  gateway.capture(order.orderId);
  const raw=success(order.orderId);
  assert.deepEqual(await receivePaymentWebhook(env,signedText(raw),options),{received:true,verified:true});
  assert.equal(rows(DB,"payment_captures"),1);
  assert.equal(rows(DB,"entitlements"),1);
  assert.equal(rows(DB,"publication_jobs"),1);
  const publication = DB.sqlite.prepare("SELECT revision_id, kind, work_state FROM publication_jobs").get();
  assert.deepEqual({...publication},{revision_id:OWNER.revisionId,kind:"live",work_state:"queued"});
  const afterFirst=gateway.calls.length;
  assert.deepEqual(await receivePaymentWebhook(env,signedText(raw),options),{received:true,duplicate:true});
  assert.equal(gateway.calls.length,afterFirst);
  const paid=await readPaymentOrder(env,{orderId:order.orderId,ownerId:OWNER.ownerId});
  assert.equal(paid.status,"paid");
  assert.equal(paid.entitled,true);
  assert.equal(paid.paymentSessionId,null);
  assert.equal(paid.entitlementOrderId,order.orderId);
  assert.equal(paid.revisionId,OWNER.revisionId);
});

test("a failure at publication batch write rolls back the capture, state and entitlement; retry repairs", async () => {
  const { DB, gateway, env, options } = fixture();
  const order = await createPaymentOrder(env,OWNER,options);
  gateway.capture(order.orderId);
  DB.failAt=4;
  await assert.rejects(receivePaymentWebhook(env,signedText(success(order.orderId)),options),/atomic write failure/);
  assert.equal(rows(DB,"payment_captures"),0);
  assert.equal(rows(DB,"entitlements"),0);
  assert.equal(rows(DB,"publication_jobs"),0);
  assert.equal((await readPaymentOrder(env,{orderId:order.orderId,ownerId:OWNER.ownerId})).status,"active");
  DB.failAt=null;
  await receivePaymentWebhook(env,signedText(success(order.orderId)),options);
  assert.equal(rows(DB,"entitlements"),1);
});

test("scheduled and manual reconciliation can recover missed webhook", async () => {
  const { DB, gateway, env, options } = fixture();
  const order=await createPaymentOrder(env,OWNER,options);
  gateway.capture(order.orderId);
  await assert.rejects(reconcilePaymentOrder(env,{orderId:order.orderId,ownerId:"owner-two"},options),{status:404});
  assert.deepEqual(await reconcilePendingPayments(env,options),{checked:1,errors:0,configured:true});
  assert.equal(rows(DB,"entitlements"),1);
  assert.equal((await reconcilePaymentOrder(env,{orderId:order.orderId,ownerId:OWNER.ownerId},options)).status,"paid");
});

test("new checkout after confirmed expiry; late earlier capture cannot replace entitlement", async () => {
  const { DB, gateway, env, options } = fixture();
  const old=await createPaymentOrder(env,OWNER,options);
  gateway.orders.get(old.orderId).order_status="EXPIRED";
  const later={...options,now:()=>T+31*60*1000};
  const next=await createPaymentOrder(env,{...OWNER,revisionId:"rev-new"},later);
  assert.notEqual(next.orderId,old.orderId);
  gateway.capture(next.orderId,"884000005");
  await receivePaymentWebhook(env,signedText(success(next.orderId,"884000005")),later);
  gateway.capture(old.orderId,"884000006");
  await receivePaymentWebhook(env,signedText(success(old.orderId,"884000006")),later);
  assert.equal(rows(DB,"payment_captures"),2);
  assert.equal(rows(DB,"entitlements"),1);
  assert.equal(rows(DB,"publication_jobs"),1);
  assert.equal(DB.sqlite.prepare("SELECT revision_id FROM publication_jobs").get().revision_id,"rev-new");
  assert.equal((await readPaymentOrder(env,{orderId:old.orderId,ownerId:OWNER.ownerId})).duplicateCapture,true);
  assert.equal((await readPaymentOrder(env,{orderId:old.orderId,ownerId:OWNER.ownerId})).entitlementOrderId,next.orderId);
});

test("concurrent checkout and duplicate webhook delivery still create exactly one durable job", async () => {
  const { DB, gateway, env, options } = fixture();
  const [left,right]=await Promise.all([
    createPaymentOrder(env,OWNER,options), createPaymentOrder(env,OWNER,options),
  ]);
  assert.equal(left.orderId,right.orderId);
  assert.equal(rows(DB,"payment_orders"),1);
  assert.equal(gateway.orders.size,1);
  const keys=gateway.calls.filter(c=>c.method==="POST").map(c=>c.headers["x-idempotency-key"]);
  assert.equal(new Set(keys).size,1);
  gateway.capture(left.orderId);
  await Promise.all([
    receivePaymentWebhook(env,signedText(success(left.orderId)),options),
    receivePaymentWebhook(env,signedText(success(left.orderId)),options),
  ]);
  assert.equal(rows(DB,"payment_captures"),1);
  assert.equal(rows(DB,"entitlements"),1);
  assert.equal(rows(DB,"publication_jobs"),1);
});

test("webhook body is bounded before provider or database work", async () => {
  const { DB, gateway, env, options }=fixture();
  await assert.rejects(receivePaymentWebhook(env,signedText("a".repeat(65537)),options),
    {status:413,code:"CASHFREE_WEBHOOK_TOO_LARGE"});
  await assert.rejects(receivePaymentWebhook(env,signedText("not-json"),options),
    {status:400,code:"CASHFREE_WEBHOOK_JSON_INVALID"});
  assert.equal(gateway.calls.length,0);
  assert.equal(rows(DB,"entitlements"),0);
});

test("masked owner checkout can recover ambiguous paid order without a replacement", async () => {
  const {DB,gateway,env,options}=fixture();
  gateway.throwAfterPost=true;
  await assert.rejects(createPaymentOrder(env,OWNER,options),{status:503});
  const calls=gateway.calls.length;
  const known=await readInvitationCheckout(env,OWNER);
  assert.equal(known.status,'creating');assert.equal(known.revisionId,'rev-one');assert.equal(Object.hasOwn(known,'paymentSessionId'),false);
  assert.equal(await readInvitationCheckout(env,{...OWNER,ownerId:'owner-two'}),null);
  assert.equal(gateway.calls.length,calls);
  await assert.rejects(resumePaymentOrder(env,{...OWNER,invitationId:'inv-two',orderId:known.orderId},options),{status:404});
  gateway.capture(known.orderId);
  const status=await resumePaymentOrder(env,{...OWNER,orderId:known.orderId,revisionId:'rev-new'},options);
  assert.equal(status.entitled,true);assert.equal(status.revisionId,'rev-one');assert.equal(status.paymentSessionId,null);
  assert.equal(rows(DB,'entitlements'),1);assert.equal(rows(DB,'publication_jobs'),1);assert.equal(rows(DB,'payment_orders'),1);
  assert.equal(DB.sqlite.prepare('SELECT revision_id FROM publication_jobs').get().revision_id,'rev-one');
  assert.equal(gateway.calls.filter(c=>c.method==='POST').length,1);
});
test("explicit resume does not reprice a confirmed expired order",async ()=>{
  const {DB,gateway,env,options}=fixture();
  const o=await createPaymentOrder(env,OWNER,options);
  gateway.orders.get(o.orderId).order_status='EXPIRED';
  const expired=await resumePaymentOrder(env,{...OWNER,orderId:o.orderId},options);
  assert.equal(expired.status,'expired');assert.equal(expired.paymentSessionId,null);
  assert.equal(rows(DB,'payment_orders'),1);
  assert.equal(gateway.calls.filter(c=>c.method==='POST').length,1);
});

test("a recent resume is not reported as a fresh manual provider check", async () => {
  const { DB, gateway, env, options } = fixture();
  const order = await createPaymentOrder(env, OWNER, options);
  const input = { orderId: order.orderId, ownerId: OWNER.ownerId };
  const resume = await resumePaymentOrder(env, { ...OWNER, ...input }, options);
  assert.equal(resume.orderId, order.orderId);
  assert.equal(resume.revisionId, order.revisionId);
  gateway.capture(order.orderId);
  const calls = gateway.calls.length;
  await assert.rejects(reconcilePaymentOrder(env, input, { ...options, now: () => T + 29_999 }),
    { status: 429, code: "payment_check_cooldown" });
  assert.equal(gateway.calls.length, calls);
  assert.equal(rows(DB, "entitlements"), 0);
  const paid = await reconcilePaymentOrder(env, input, { ...options, now: () => T + 30_000 });
  assert.equal(paid.orderId, order.orderId);
  assert.equal(paid.revisionId, order.revisionId);
  assert.equal(paid.status, "paid");
  assert.equal(gateway.calls.length, calls + 2);
  assert.equal(rows(DB, "entitlements"), 1);
});

test("one reconciliation retains every distinct matching capture while granting and publishing once", async () => {
  const { DB, gateway, env, options } = fixture();
  const order = await createPaymentOrder(env, OWNER, options);
  const input = { orderId: order.orderId, ownerId: OWNER.ownerId };
  // Deliberately put an unmatched row first and numerically sort the first valid ID later.
  // The existing first matching provider list entry, not a new sorting rule, remains primary.
  gateway.capture(order.orderId, "884000008", { payment_amount: 48.99 });
  gateway.capture(order.orderId, "884000005");
  gateway.capture(order.orderId, "884000002");
  gateway.capture(order.orderId, 884000005);
  gateway.capture(order.orderId, "884000006", { payment_currency: "USD" });
  gateway.capture(order.orderId, "884000007", { order_id: "different-fixture-order" });
  gateway.capture(order.orderId, "884000009", { is_captured: false });
  const before = gateway.calls.length;
  const paid = await reconcilePaymentOrder(env, input, options);
  assert.equal(paid.status, "paid");
  assert.equal(paid.entitlementOrderId, order.orderId);
  assert.equal(paid.revisionId, OWNER.revisionId);
  assert.deepEqual(gateway.calls.slice(before).map(({method,path})=>[method,path]), [
    ["GET", "/pg/orders/" + order.orderId], ["GET", "/pg/orders/" + order.orderId + "/payments"],
  ]);
  const evidence = () => DB.sqlite.prepare(
    "SELECT provider_payment_id,order_id,amount_paisa,currency FROM payment_captures ORDER BY rowid"
  ).all().map(row => ({...row}));
  const expected = ["884000005","884000002"].map(provider_payment_id=>({
    provider_payment_id, order_id:order.orderId, amount_paisa:4900, currency:"INR",
  }));
  assert.deepEqual(evidence(), expected);
  assert.equal(rows(DB, "entitlements"), 1);
  assert.deepEqual({...DB.sqlite.prepare("SELECT generation,revision_id,work_state FROM publication_jobs").get()},
    {generation:1,revision_id:OWNER.revisionId,work_state:"queued"});

  const atSettlement = gateway.calls.length;
  assert.equal((await reconcilePaymentOrder(env, input, options)).status, "paid");
  assert.deepEqual(await reconcilePendingPayments(env, options), {checked:0,errors:0,configured:true});
  for (const id of ["884000005","884000002"]) {
    assert.deepEqual(await receivePaymentWebhook(env, signedText(success(order.orderId,id)), options),
      {received:true,duplicate:true});
  }
  assert.equal(gateway.calls.length, atSettlement);
  assert.deepEqual(evidence(), expected);
  assert.equal(rows(DB, "entitlements"), 1);
  assert.equal(rows(DB, "publication_jobs"), 1);
});

test("a reused primary payment reference never lets another capture settle a different order", async () => {
  const { DB, gateway, env, options } = fixture();
  const other = await createPaymentOrder(env, {
    ...OWNER, invitationId:"inv-two", revisionId:"rev-two", ownerId:"owner-two",
  }, options);
  const reference = "884000003";
  gateway.capture(other.orderId, reference);
  await receivePaymentWebhook(env, signedText(success(other.orderId,reference)), options);

  const current = await createPaymentOrder(env, OWNER, options);
  gateway.capture(current.orderId, reference);
  gateway.capture(current.orderId, "884000004");
  await assert.rejects(reconcilePaymentOrder(env, { orderId:current.orderId, ownerId:OWNER.ownerId }, options),
    {status:409, code:"CASHFREE_PAYMENT_REFERENCE_CONFLICT"});
  assert.deepEqual({...DB.sqlite.prepare("SELECT provider_payment_id,order_id FROM payment_captures").get()},
    {provider_payment_id:reference, order_id:other.orderId});
  assert.equal(rows(DB, "payment_captures"), 1);
  assert.equal(rows(DB, "entitlements"), 1);
  assert.equal(rows(DB, "publication_jobs"), 1);
  assert.equal((await readPaymentOrder(env,{orderId:current.orderId,ownerId:OWNER.ownerId})).entitled, false);
});

test("companion capture evidence, one grant and one publish intent roll back together", async () => {
  const { DB, gateway, env, options } = fixture();
  const order = await createPaymentOrder(env, OWNER, options);
  const input = { orderId:order.orderId, ownerId:OWNER.ownerId };
  gateway.capture(order.orderId, "884000010");
  gateway.capture(order.orderId, "884000011");
  DB.failAt=5;
  await assert.rejects(reconcilePaymentOrder(env, input, options), /atomic write failure/);
  assert.equal(rows(DB, "payment_captures"), 0);
  assert.equal(rows(DB, "entitlements"), 0);
  assert.equal(rows(DB, "publication_jobs"), 0);
  assert.equal((await readPaymentOrder(env,input)).status,"paid_pending");
  DB.failAt=null;
  const paid = await reconcilePaymentOrder(env, input, { ...options, now:() => T+30_000 });
  assert.equal(paid.entitlementOrderId,order.orderId);
  assert.equal(rows(DB, "payment_captures"), 2);
  assert.equal(rows(DB, "entitlements"), 1);
  assert.equal(rows(DB, "publication_jobs"), 1);
});


test("slower ACTIVE resume cannot restore checkout after a termination request, even across another resume", async () => {
  const { DB, env, gateway, options } = fixture();
  const { orderId } = await createPaymentOrder(env, OWNER, options);
  const input = { ...OWNER, orderId };
  const started = Promise.withResolvers(), release = Promise.withResolvers();
  const older = resumePaymentOrder(env, input, { ...options, fetcher: async (...args) => {
    const snapshot = await gateway.fetcher(...args);
    started.resolve(); await release.promise; return snapshot;
  } });
  await started.promise;
  const remote = gateway.orders.get(orderId);
  remote.order_status = 'TERMINATION_REQUESTED';
  let newer;
  try { newer = await resumePaymentOrder(env, input, options); } finally { release.resolve(); }
  const delayed = await older;
  assert.equal(newer.paymentSessionId, null);
  assert.equal(delayed.paymentSessionId, null);
  assert.equal((await readPaymentOrder(env, input)).paymentSessionId, null);
  remote.order_status = 'ACTIVE'; // a lagging provider replica
  assert.equal((await resumePaymentOrder(env, input, options)).paymentSessionId, null);
  assert.equal((await createPaymentOrder(env, OWNER, options)).paymentSessionId, null);
  assert.equal(gateway.calls.filter(c => c.method === 'POST').length, 1);
  assert.equal(rows(DB, 'payment_orders'), 1);
  assert.equal(rows(DB, 'entitlements'), 0);
  gateway.capture(orderId);
  const result = await resumePaymentOrder(env, input, options);
  assert.equal(result.entitled, true);
  assert.equal(result.paymentSessionId, null);
  assert.equal(rows(DB, 'publication_jobs'), 1);
});

test("lost creation response followed by a pending termination reserves original order without reprovisioning", async () => {
  const { DB, env, gateway, options } = fixture();
  gateway.throwAfterPost = true;
  await assert.rejects(createPaymentOrder(env, OWNER, options), { status: 503 });
  const { orderId } = await readInvitationCheckout(env, OWNER);
  const input = { ...OWNER, orderId }, remote = gateway.orders.get(orderId);
  remote.order_status = 'TERMINATION_REQUESTED';
  const held = await resumePaymentOrder(env, input, options);
  assert.equal(held.paymentSessionId, null);
  assert.equal(held.entitled, false);
  assert.equal(gateway.calls.filter(c => c.method === 'POST').length, 1);
  assert.equal(rows(DB, 'payment_orders'), 1);
  remote.order_status = 'TERMINATED';
  const final = await resumePaymentOrder(env, input, options);
  assert.equal(final.status, 'expired');
  assert.equal(final.paymentSessionId, null);
  assert.equal(rows(DB, 'payment_captures'), 0);
  assert.equal(rows(DB, 'publication_jobs'), 0);
});

test("changing the configured price never reprices an existing real application order; a new invitation can use the new configured quote", async () => {
  const {DB,gateway,env,options}=fixture();
  try {
    const original=await createPaymentOrder(env,OWNER,options);
    const changed={...env,PAYMENT_PRICE_PAISA:"7321"};
    const existing=await createPaymentOrder(changed,OWNER,options);
    assert.equal(existing.orderId,original.orderId);assert.equal(existing.amountPaisa,4900);
    const resumed=await resumePaymentOrder(changed,{...OWNER,orderId:original.orderId},options);
    assert.equal(resumed.amountPaisa,4900);assert.equal(gateway.orders.size,1);
    const fresh=await createPaymentOrder(changed,{...OWNER,invitationId:"inv-two",revisionId:"rev-two",ownerId:"owner-two"},options);
    assert.equal(fresh.amountPaisa,7321);assert.equal(gateway.orders.size,2);
    assert.equal(DB.sqlite.prepare("SELECT amount_paisa FROM payment_orders WHERE id=?").get(original.orderId).amount_paisa,4900);
  }finally{DB.sqlite.close();}
});

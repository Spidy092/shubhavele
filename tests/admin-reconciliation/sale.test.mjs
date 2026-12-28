import test from "node:test";
import assert from "node:assert/strict";
import { reconcileSale } from "../../tools/admin-reconciliation/sale.mjs";
import {
  HOSTING_SOLD_TERM_CONTRACT,
  FIRST_HOSTING_SUCCESS_CONTRACT,
  resolveHostingSoldTerm,
} from "../../workers/application/hosting-calendar-term.mjs";
const scope = {
  orderId: "demo-order",
  invitationId: "demo-site",
  paidRevisionId: "demo-revision",
  offerRevision: "demo-offer",
};
const purchasedAtMs = Date.UTC(2028, 0, 30);
const firstSucceededAtMs = Date.UTC(2028, 1, 29);
const expires = Date.UTC(2029, 1, 28);
const soldTerm = {
  ...scope,
  contract: HOSTING_SOLD_TERM_CONTRACT,
  kind: "calendar-months",
  months: 12,
  calendar: "UTC",
  purchasedAtMs,
};
const firstSuccessReceipt = {
  ...scope,
  contract: FIRST_HOSTING_SUCCESS_CONTRACT,
  firstSucceededAtMs,
  firstSuccessfulPublication: true,
  kind: "live",
  publicationGeneration: 2,
  artifactSha256: "a".repeat(64),
  receiptRef: "demo-receipt",
  publishedRevisionId: "demo-live",
};
const term = { soldTerm, firstSuccessReceipt, existingActivation: null };
const quote = {
  ...scope,
  provider: "cashfree-test",
  payerRef: "demo-original",
  currency: "INR",
  subtotal: 1000,
  tax: 100,
  total: 1100,
  months: 12,
};
const capture = {
  ...quote,
  captureRef: "demo-capture",
  confirmedAtMs: purchasedAtMs,
};
const sale = (patch = {}) =>
  reconcileSale({
    order: { ...quote },
    quote,
    capture,
    term,
    nowMs: firstSucceededAtMs,
    refunds: [],
    ...patch,
  });
const refund = (patch = {}) => ({
  refundRef: "demo-refund",
  orderId: scope.orderId,
  provider: quote.provider,
  payerRef: quote.payerRef,
  currency: "INR",
  captureRef: capture.captureRef,
  state: "confirmed",
  amount: 500,
  ...patch,
});
test("first publication controls expiry, replay and grace, independent of capture", () => {
  assert.equal(
    sale({ term: { ...term, firstSuccessReceipt: null } }).phase,
    null,
  );
  const existingActivation = resolveHostingSoldTerm(term).activation;
  assert.equal(
    sale({ term: { ...term, existingActivation } }).expiresAtMs,
    expires,
  );
  assert.equal(
    sale({
      term: {
        ...term,
        existingActivation,
        firstSuccessReceipt: {
          ...firstSuccessReceipt,
          publicationGeneration: 3,
        },
      },
    }).status,
    "review",
  );
  for (const [nowMs, phase] of [
    [expires - 1, "active"],
    [expires, "grace"],
    [expires + 15 * 86400000, "expired"],
  ])
    assert.equal(sale({ nowMs }).phase, phase);
});
test("changed payer, tax, total, provider, revision and term are not interchangeable", () => {
  for (const patch of [
    { payerRef: "other" },
    { tax: 0 },
    { total: 1101 },
    { provider: "razorpay-test" },
    { paidRevisionId: "other" },
    { months: 9 },
    { currency: "USD" },
    { orderId: "other" },
  ]) {
    for (const field of ["quote", "order", "capture"])
      assert.equal(
        sale({
          [field]: { ...(field === "capture" ? capture : quote), ...patch },
        }).status,
        "review",
      );
  }
  assert.equal(
    sale({ term: { ...term, soldTerm: { ...soldTerm, months: 6 } } }).reason,
    "term",
  );
  assert.equal(sale({ nowMs: purchasedAtMs }).reason, "future_receipt");
});
test("platform provider paths stay separate and never accept retail charges", () => {
  const other = { ...quote, provider: "razorpay-test" };
  assert.equal(
    sale({ order: other, quote: other, capture: { ...capture, ...other } })
      .status,
    "compared",
  );
  assert.equal(sale({ order: { ...quote, retail: true } }).status, "review");
  assert.equal(
    sale({
      order: {
        ...quote,
        get total() {
          throw Error();
        },
      },
    }).status,
    "review",
  );
});
test("requests, failures and partial refunds do not imply suspension or deletion", () => {
  for (const state of ["requested", "failed", "confirmed"]) {
    const r = refund({ state });
    const result = sale({ refunds: [r, { ...r }] });
    assert.equal(result.defaultRefundEffect, "unchanged");
    assert.equal(result.confirmedMinor, state === "confirmed" ? 500 : 0);
    assert.ok(!JSON.stringify(result).includes("demo-"));
  }
});
test("split full refund gives the same review signal regardless of order or retries", () => {
  const a = refund(),
    b = refund({ amount: 600, refundRef: "other" });
  assert.deepEqual(sale({ refunds: [a, b] }), sale({ refunds: [b, a, b] }));
  assert.equal(
    sale({ refunds: [a, b] }).defaultRefundEffect,
    "suspension_review",
  );
});
test("unknown or contradictory refund histories require review", () => {
  for (const refunds of [
    null,
    [refund(), refund({ amount: 400 })],
    [refund(), refund({ amount: 700, refundRef: "other" })],
    ...[
      { amount: -1 },
      { amount: 0.1 },
      { state: "disputed" },
      { payerRef: "other" },
      { captureRef: "other" },
      { provider: "razorpay-test" },
    ].map((p) => [refund(p)]),
  ])
    assert.equal(sale({ refunds }).status, "review");
});

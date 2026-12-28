// Offline comparison of fictional platform records. No provider calls, ledger
// writes, customer identifiers in output, refunds or entitlement decisions.
import { resolveHostingSoldTerm } from "../../workers/application/hosting-calendar-term.mjs";
import { evaluateHostingState } from "../../workers/application/hosting-lifecycle.mjs";
const scope = ["orderId", "invitationId", "paidRevisionId", "offerRevision"];
const terms = [
  ...scope,
  "payerRef",
  "provider",
  "currency",
  "subtotal",
  "tax",
  "total",
  "months",
];
const own = (o, k) =>
  Object.hasOwn(Object.getOwnPropertyDescriptor(o, k) ?? {}, "value");
const exact = (o, keys) =>
  o !== null &&
  typeof o === "object" &&
  !Array.isArray(o) &&
  Reflect.ownKeys(o).length === keys.length &&
  keys.every((k) => own(o, k));
const ref = (v) => typeof v === "string" && /^[A-Za-z0-9_.:-]{1,128}$/.test(v);
const money = (n) => Number.isSafeInteger(n) && n >= 0;
const matches = (a, b, keys) => keys.every((k) => a[k] === b[k]);
const stop = (reason) => ({ status: "review", reason });

// The checkout and capture projections must be independently supplied.
// Amounts are integer minor units. Input is a snapshot, not an event stream.
export function reconcileSale({ quote, order, capture, term, refunds, nowMs }) {
  if (
    !exact(quote, terms) ||
    !exact(order, terms) ||
    !matches(order, quote, terms) ||
    ![...scope, "payerRef"].every((k) => ref(order[k])) ||
    !["cashfree-test", "razorpay-test"].includes(order.provider) ||
    order.currency !== "INR" ||
    ![order.subtotal, order.tax, order.total].every(money) ||
    order.total === 0 ||
    order.subtotal + order.tax !== order.total
  )
    return stop("quote");
  if (
    !exact(capture, [...terms, "captureRef", "confirmedAtMs"]) ||
    !matches(order, capture, terms) ||
    !ref(capture.captureRef) ||
    !money(nowMs) ||
    !money(capture.confirmedAtMs) ||
    capture.confirmedAtMs > nowMs
  )
    return stop("capture");
  const resolved = resolveHostingSoldTerm(term);
  // Legacy days have a different, already-existing disclosure contract.
  if (
    ![
      "recorded",
      "activation-candidate",
      "awaiting-first-publication",
    ].includes(resolved.status) ||
    !matches(order, term.soldTerm, scope) ||
    order.months !== term.soldTerm.months ||
    capture.confirmedAtMs !== term.soldTerm.purchasedAtMs
  )
    return stop("term");
  let clock = null;
  if (resolved.activation) {
    if (resolved.activation.firstSuccess.firstSucceededAtMs > nowMs)
      return stop("future_receipt");
    try {
      clock = evaluateHostingState({
        expiresAtMs: resolved.activation.expiresAtMs,
        nowMs,
      });
    } catch {
      return stop("clock");
    }
  }
  if (!Array.isArray(refunds)) return stop("missing_refund_snapshot");
  const seen = new Map();
  let refunded = 0;
  const linkage = ["provider", "orderId", "captureRef", "payerRef", "currency"];
  for (const row of refunds) {
    if (
      !exact(row, [...linkage, "refundRef", "amount", "state"]) ||
      !matches(row, capture, linkage) ||
      !ref(row.refundRef) ||
      !money(row.amount) ||
      row.amount === 0 ||
      row.amount > order.total ||
      !["requested", "confirmed", "failed"].includes(row.state)
    )
      return stop("refund");
    const previous = seen.get(row.refundRef);
    if (previous) {
      if (!matches(previous, row, ["state", "amount"]))
        return stop("conflicting_replay");
      continue;
    }
    seen.set(row.refundRef, row);
    if (row.state === "confirmed") {
      if (row.amount > order.total - refunded) return stop("over_refund");
      refunded += row.amount;
    }
  }
  return {
    status: "compared",
    term: resolved.status,
    phase: clock?.state ?? null,
    expiresAtMs: clock?.expiresAtMs ?? null,
    graceEndsAtMs: clock?.graceEndsAtMs ?? null,
    confirmedMinor: refunded,
    // #8100652530. Exceptions require independent owner review outside this tool.
    defaultRefundEffect:
      refunded === order.total ? "suspension_review" : "unchanged",
    // Advisory policy interpretation of the validated supplied snapshot only.
    // The existing phase above is a term clock, not observed suspension or
    // an entitlement decision. Exceptions require separate independent review.
    refundPolicyObservation: {
      confirmedExtent: refunded === 0 ? "none" : refunded === order.total ? "full" : "partial",
      defaultRefundTriggeredEffect: refunded === order.total ? "suspend_hosting_by_default" : "unchanged",
      draftDisposition: "retain_under_existing_policy",
      automaticDeletion: false,
      actualHostingChange: "not_verified",
      reviewedException: "independent_review_required",
    },
  };
}

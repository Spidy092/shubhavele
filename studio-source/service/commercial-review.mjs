// Local, isolated decision rehearsal. Authority and rates must come from trusted
// adapters. No billing, entitlement issuance, site writes or provider calls.
const check = (condition, message = "Review required") => {
  if (!condition) throw Error(message);
};
const integer = (n, min = 0) => Number.isSafeInteger(n) && n >= min;
const text = (s) =>
  typeof s === "string" &&
  s.trim() === s &&
  s.length > 0 &&
  s.length <= 300 &&
  !/[\x00-\x1f]/.test(s);
const positive = (n) => integer(n, 1);
const keys = ["projects", "employees", "storageBytes"];

export function trialWindow({ trial, usage, feature, now }) {
  if (
    !trial ||
    trial.state !== "issued" ||
    !text(trial.studio) ||
    !positive(trial.starts) ||
    !positive(trial.expires) ||
    !positive(now) ||
    now < trial.starts ||
    now >= trial.expires ||
    !text(feature) ||
    !Array.isArray(trial.features) ||
    !trial.features.includes(feature) ||
    !keys.every(
      (k) => integer(trial[k]) && integer(usage?.[k]) && usage[k] <= trial[k],
    )
  )
    return false;
  return true;
}

export function attribution({ studio, offer, review, site, platform }) {
  const result = { platform };
  if (
    !text(studio) ||
    !text(offer) ||
    site?.kind !== "studio" ||
    site.studio !== studio ||
    site.offer !== offer ||
    site.showBrand !== true ||
    review?.approved !== true ||
    review.studio !== studio ||
    review.offer !== offer ||
    !text(review.name) ||
    !text(review.contact) ||
    !/^#[0-9a-f]{6}$/i.test(review.colour) ||
    !/^[a-f0-9]{64}$/.test(review.logoDigest)
  )
    return result;
  return {
    ...result,
    brand: {
      name: review.name,
      contact: review.contact,
      colour: review.colour,
      logoDigest: review.logoDigest,
    },
  };
}
const operations = new Set([
  "template-use",
  "finished-delivery",
  "reusable-asset",
  "original",
  "export",
  "redistribute",
]);
export function licensed({ offer, assets, operation, now, client, studio }) {
  if (
    !operations.has(operation) ||
    !positive(now) ||
    !text(client) ||
    !text(studio) ||
    !text(offer?.version) ||
    !Array.isArray(assets) ||
    !assets.length
  )
    return false;
  const permits = (grant) =>
    grant?.studio === studio &&
    grant.client === client &&
    grant.offerVersion === offer.version &&
    grant.scope === "studio" &&
    positive(grant.start) &&
    positive(grant.end) &&
    grant.start <= now &&
    now < grant.end &&
    grant.revoked === false &&
    Array.isArray(grant.operations) &&
    grant.operations.includes(operation);
  return (
    permits(offer.grant) &&
    Array.from(assets).every(
      (a) =>
        text(a?.id) &&
        text(a.version) &&
        permits(a.grant) &&
        a.grant.assetId === a.id &&
        a.grant.assetVersion === a.version,
    )
  );
}

export function continuity({ cause, verifiedClaim, paidUntil, now, rights }) {
  if (
    !["closure", "subscription-expired", "lost-admin", "departure"].includes(
      cause,
    ) ||
    verifiedClaim !== true ||
    !positive(now) ||
    !positive(paidUntil) ||
    paidUntil <= now ||
    !Array.isArray(rights)
  )
    return [];
  return ["correct", "export", "renew", "request-transfer"].filter((key) =>
    rights.includes(key),
  );
}

// Exact integer microcurrency per stated unit. Windows are half-open. The
// supplied usage is incremental, after any independently allocated free tier.
export function eventEstimate(events, rate, now) {
  check(
    Array.isArray(events) &&
      events.length &&
      positive(now) &&
      positive(rate?.validFrom) &&
      positive(rate.validUntil) &&
      rate.validFrom <= now &&
      now < rate.validUntil &&
      /^[A-Z]{3}$/.test(rate.currency) &&
      text(rate.source) &&
      text(rate.overage),
  );
  const units = {
    originalGBMonth: 0,
    derivedGBMonth: 0,
    downloadGB: 0,
    writes: 0,
    reads: 0,
    processingMinutes: 0,
    inferences: 0,
    supportMinutes: 0,
    extraGBMonth: 0,
  };
  const bytes = { originalGBMonth: 0n, derivedGBMonth: 0n, downloadGB: 0n };
  const sweep = [];
  for (const e of events) {
    const hasMonths = Object.hasOwn(e, "months");
    const hasDays = Object.hasOwn(e, "retentionDays");
    check(hasMonths !== hasDays && positive(hasMonths ? e.months : e.retentionDays));
    const durationDays = hasMonths ? BigInt(e.months) * 30n : BigInt(e.retentionDays);
    check(
      positive(e.start) &&
        positive(e.end) &&
        e.end > e.start &&
        positive(e.photos) &&
        positive(e.originalBytes),
    );
    for (const k of [
      "derivedBytes",
      "downloadBytes",
      "writes",
      "reads",
      "processingMinutes",
      "inferences",
      "supportMinutes",
      "extraGBMonth",
    ])
      check(integer(e[k]));
    bytes.originalGBMonth +=
      BigInt(e.photos) * BigInt(e.originalBytes) * durationDays;
    bytes.derivedGBMonth +=
      BigInt(e.photos) * BigInt(e.derivedBytes) * durationDays;
    bytes.downloadGB += BigInt(e.downloadBytes);
    for (const k of [
      "writes",
      "reads",
      "processingMinutes",
      "inferences",
      "supportMinutes",
      "extraGBMonth",
    ])
      units[k] += e[k];
    sweep.push([e.start, 1], [e.end, -1]);
  }
  let active = 0,
    peak = 0;
  for (const [, delta] of sweep.sort((a, b) => a[0] - b[0] || a[1] - b[1]))
    peak = Math.max(peak, (active += delta));
  // Storage entries accumulate exact byte-days; delivery remains bytes.
  // Preserve the original whole-month Number conversion when remainder is zero.
  for (const [key, value] of Object.entries(bytes))
    units[key] = key === "downloadGB" ? Number(value) / 1e9
      : Number(value / 30n) / 1e9 + Number(value % 30n) / 30e9;
  units.gatewaySlots = peak;
  const costs = {};
  let totalMicros = 0;
  for (const [unit, value] of Object.entries(units)) {
    const divisor = unit === "downloadGB" ? 1_000_000_000n : 30_000_000_000n;
    check(
      integer(rate.micros?.[unit]) && Number.isSafeInteger(Math.ceil(value)) &&
        (!Object.hasOwn(bytes, unit) || bytes[unit] <= BigInt(Number.MAX_SAFE_INTEGER) * divisor),
    );
    // Billing is not performed here. Ceil once to the existing microcurrency
    // convention after summing exact usage for each dimension.
    const amount = Object.hasOwn(bytes, unit)
      ? Number(
          (bytes[unit] * BigInt(rate.micros[unit]) + divisor - 1n) / divisor,
        )
      : value * rate.micros[unit];
    totalMicros += amount;
    check(integer(totalMicros), "Quote exceeds safe range");
    costs[unit] = amount;
  }
  return {
    units,
    costs,
    totalMicros,
    currency: rate.currency,
    validFrom: rate.validFrom,
    validUntil: rate.validUntil,
    source: rate.source,
    overage: rate.overage,
    spendAuthorized: false,
  };
}

// reviewTransfer must revalidate the current sender authority, recipient,
// licensed inventory and hosting terms on both request and acceptance.
export function rehearsal(
  db,
  { authority, now, verifyPurchase, reviewTransfer },
) {
  db.exec(`
 CREATE TABLE IF NOT EXISTS pilot_trials(studio TEXT PRIMARY KEY, policy TEXT NOT NULL, purchase TEXT UNIQUE);
 CREATE TABLE IF NOT EXISTS pilot_claims(site TEXT PRIMARY KEY,owner TEXT NOT NULL,epoch INTEGER NOT NULL,
 url TEXT NOT NULL,paid_until INTEGER NOT NULL,manifest TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS pilot_transfer(id INTEGER PRIMARY KEY,site TEXT NOT NULL,owner TEXT NOT NULL,recipient TEXT NOT NULL,
 epoch INTEGER NOT NULL,manifest TEXT NOT NULL,url TEXT NOT NULL,paid_until INTEGER NOT NULL,expires INTEGER NOT NULL,state TEXT NOT NULL,decided INTEGER);
 CREATE UNIQUE INDEX IF NOT EXISTS open_claim ON pilot_transfer(site) WHERE state='requested';
 `);
  function transaction(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      db.exec("COMMIT");
      return result;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  const verified = (session, action, scope) => {
    const actor = authority(session, action, scope);
    check(text(actor), "Access denied");
    return actor;
  };
  return {
    issue(session, policy) {
      return transaction(() => {
        verified(session, "issue-trial", policy.studio);
        const starts = now();
        check(
          positive(starts) &&
            positive(policy.durationMs) &&
            positive(starts + policy.durationMs) &&
            text(policy.studio) &&
            keys.every((k) => integer(policy[k])) &&
            Array.isArray(policy.features) &&
            policy.features.every(text),
        );
        const trial = {
          ...policy,
          starts,
          expires: starts + policy.durationMs,
          state: "issued",
        };
        db.prepare("INSERT INTO pilot_trials(studio,policy) VALUES (?,?)").run(
          trial.studio,
          JSON.stringify(trial),
        );
        return trial;
      });
    },
    convert(session, studio, reference) {
      return transaction(() => {
        verified(session, "convert", studio);
        check(text(reference) && verifyPurchase(studio, reference) === true);
        check(
          db
            .prepare(
              "UPDATE pilot_trials SET purchase=? WHERE studio=? AND purchase IS NULL",
            )
            .run(reference, studio).changes === 1,
        );
        return { studio, state: "converted" };
      });
    },
    inspectTrial(session, studio) {
      verified(session, "read-trial", studio);
      const r = db
        .prepare("SELECT * FROM pilot_trials WHERE studio=?")
        .get(studio);
      if (!r) return null;
      const t = JSON.parse(r.policy);
      return {
        ...t,
        state: r.purchase
          ? "converted"
          : now() >= t.expires
            ? "expired"
            : "issued",
      };
    },
    request(session, site, recipient, expires) {
      return transaction(() => {
        const owner = verified(session, "request", site);
        const s = db
          .prepare("SELECT * FROM pilot_claims WHERE site=? AND owner=?")
          .get(site, owner);
        const at = now();
        check(
          s &&
            text(recipient) &&
            recipient !== owner &&
            positive(expires) &&
            at < expires &&
            expires <= s.paid_until &&
            reviewTransfer(s, recipient) === true,
        );
        db.prepare(
          "UPDATE pilot_transfer SET state='expired',decided=? WHERE site=? AND state='requested' AND expires<=?",
        ).run(at, site, at);
        return db
          .prepare(
            "INSERT INTO pilot_transfer(site,owner,recipient,epoch,manifest,url,paid_until,expires,state) VALUES(?,?,?,?,?,?,?,?,'requested')",
          )
          .run(
            site,
            owner,
            recipient,
            s.epoch,
            s.manifest,
            s.url,
            s.paid_until,
            expires,
          ).lastInsertRowid;
      });
    },
    decide(session, id, action) {
      return transaction(() => {
        check(["withdrawn", "accepted", "rejected"].includes(action));
        const r = db
          .prepare(
            "SELECT * FROM pilot_transfer WHERE id=? AND state='requested'",
          )
          .get(id);
        check(r);
        const actor = verified(session, action, r.site);
        check(actor === (action === "withdrawn" ? r.owner : r.recipient));
        const at = now(),
          state = at >= r.expires ? "expired" : action;
        if (state === "accepted") {
          const s = db
            .prepare("SELECT * FROM pilot_claims WHERE site=?")
            .get(r.site);
          check(
            s &&
              s.owner === r.owner &&
              s.epoch === r.epoch &&
              s.manifest === r.manifest &&
              s.url === r.url &&
              s.paid_until === r.paid_until &&
              s.paid_until > at &&
              reviewTransfer(s, r.recipient) === true,
          );
          check(
            db
              .prepare(
                "UPDATE pilot_claims SET owner=?,epoch=epoch+1 WHERE site=? AND epoch=?",
              )
              .run(actor, r.site, r.epoch).changes === 1,
          );
        }
        db.prepare(
          "UPDATE pilot_transfer SET state=?,decided=? WHERE id=?",
        ).run(state, at, id);
        return state;
      });
    },
    canRead(session, site, epoch) {
      const actor = verified(session, "read", site);
      return !!db
        .prepare(
          "SELECT 1 FROM pilot_claims WHERE site=? AND owner=? AND epoch=?",
        )
        .get(site, actor, epoch);
    },
  };
}

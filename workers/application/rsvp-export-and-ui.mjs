// D07 companion: RSVP summary, authorized CSV export, and accessible owner dashboard UI.
// Reuses the existing workers/application/optional-migrations/rsvp/0001.sql schema without
// modifying workers/application/rsvp.mjs. Strictly private, owner-only, default-off.
// Zero public guest lists, automatic messages, tracking, or payment coupling.

const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));

/**
 * Neutralizes spreadsheet formula injection (OWASP CSV Injection) and applies RFC-4180 quoting.
 */
export function csvCell(raw) {
  let str = String(raw ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = "'" + str;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

/**
 * Reads an owner-private summary across RSVP events, households, and latest responses.
 * Never returns household capability token digests.
 */
export async function buildRsvpSummary(db, siteId, generation, now = Date.now()) {
  const eventsRes = await db.prepare(
    `SELECT event_key, version, enabled, deadline_ms, capacity, details_json, questions_json
     FROM rsvp_event_heads
     WHERE site_id = ? AND generation = ?
     ORDER BY event_key ASC`
  ).bind(siteId, generation).all();

  const householdsRes = await db.prepare(
    `SELECT household_id, label, active, expires_ms, version
     FROM rsvp_households
     WHERE site_id = ? AND generation = ?
     ORDER BY label ASC, household_id ASC`
  ).bind(siteId, generation).all();

  const grantsRes = await db.prepare(
    `SELECT household_id, event_key, version, active, guests_json, companion_limit
     FROM rsvp_grant_heads
     WHERE site_id = ? AND generation = ?`
  ).bind(siteId, generation).all();

  const responsesRes = await db.prepare(
    `SELECT household_id, event_key, version, status, attendees_json, companions_json, answers_json, headcount, recorded_ms
     FROM rsvp_response_heads
     WHERE site_id = ? AND generation = ?`
  ).bind(siteId, generation).all();

  const events = eventsRes.results || [];
  const households = householdsRes.results || [];
  const grants = grantsRes.results || [];
  const responses = responsesRes.results || [];

  const householdMap = new Map(households.map((h) => [h.household_id, h]));
  const responseMap = new Map(responses.map((r) => [`${r.household_id}::${r.event_key}`, r]));
  const grantMap = new Map(grants.map((g) => [`${g.household_id}::${g.event_key}`, g]));

  const eventSummaries = events.map((ev) => {
    let attendingHouseholds = 0;
    let declinedHouseholds = 0;
    let cancelledHouseholds = 0;
    let pendingHouseholds = 0;
    let confirmedHeadcount = 0;

    const rows = [];
    for (const g of grants) {
      if (g.event_key !== ev.event_key) continue;
      const h = householdMap.get(g.household_id);
      const r = responseMap.get(`${g.household_id}::${ev.event_key}`);
      const status = r ? r.status : 'pending';
      if (status === 'attending') {
        attendingHouseholds += 1;
        confirmedHeadcount += Number(r.headcount || 0);
      } else if (status === 'declined') {
        declinedHouseholds += 1;
      } else if (status === 'cancelled') {
        cancelledHouseholds += 1;
      } else if (g.active && h?.active) {
        pendingHouseholds += 1;
      }

      const attendees = r ? JSON.parse(r.attendees_json || '[]') : [];
      const companions = r ? JSON.parse(r.companions_json || '[]') : [];
      const answers = r ? JSON.parse(r.answers_json || '{}') : {};
      rows.push({
        householdId: g.household_id,
        householdLabel: h?.label ?? g.household_id,
        householdActive: Boolean(h?.active),
        grantActive: Boolean(g.active),
        companionLimit: g.companion_limit,
        status,
        headcount: r ? Number(r.headcount || 0) : 0,
        attendees,
        companions,
        answers,
        recordedMs: r?.recorded_ms ?? null,
      });
    }

    // Include any response whose grant row was later missing
    for (const r of responses) {
      if (r.event_key !== ev.event_key) continue;
      if (grantMap.has(`${r.household_id}::${ev.event_key}`)) continue;
      const h = householdMap.get(r.household_id);
      rows.push({
        householdId: r.household_id,
        householdLabel: h?.label ?? r.household_id,
        householdActive: Boolean(h?.active),
        grantActive: false,
        companionLimit: 0,
        status: r.status,
        headcount: Number(r.headcount || 0),
        attendees: JSON.parse(r.attendees_json || '[]'),
        companions: JSON.parse(r.companions_json || '[]'),
        answers: JSON.parse(r.answers_json || '{}'),
        recordedMs: r.recorded_ms ?? null,
      });
    }

    rows.sort((a, b) => a.householdLabel.localeCompare(b.householdLabel));

    return {
      eventKey: ev.event_key,
      version: ev.version,
      enabled: Boolean(ev.enabled),
      deadlineMs: ev.deadline_ms,
      deadlinePassed: Number(ev.deadline_ms) <= now,
      capacity: ev.capacity ?? null,
      remainingCapacity: ev.capacity == null ? null : Math.max(0, Number(ev.capacity) - confirmedHeadcount),
      questions: JSON.parse(ev.questions_json || '[]'),
      counts: {
        attendingHouseholds,
        declinedHouseholds,
        cancelledHouseholds,
        pendingHouseholds,
        confirmedHeadcount,
      },
      rows,
    };
  });

  return {
    siteId,
    generation,
    generatedAtMs: now,
    anyEnabled: eventSummaries.some((e) => e.enabled),
    householdCount: households.length,
    events: eventSummaries,
  };
}

/**
 * Serializes an owner-private RSVP summary into formula-safe RFC-4180 CSV.
 */
export function buildRsvpCsv(summary, { includeAnswers = true } = {}) {
  const questionIds = [];
  if (includeAnswers) {
    const seen = new Set();
    for (const ev of summary.events || []) {
      for (const q of ev.questions || []) {
        if (q?.id && !seen.has(q.id)) {
          seen.add(q.id);
          questionIds.push(q.id);
        }
      }
    }
  }

  const header = [
    'Event Key',
    'Event Enabled',
    'Household',
    'Status',
    'Headcount',
    'Attendees',
    'Companions',
    'Recorded UTC',
    ...questionIds.map((qid) => `Answer: ${qid}`),
  ];

  const lines = [header.map(csvCell).join(',')];
  for (const ev of summary.events || []) {
    for (const row of ev.rows || []) {
      const recordedUtc = row.recordedMs ? new Date(row.recordedMs).toISOString() : '';
      const cells = [
        ev.eventKey,
        ev.enabled ? 'enabled' : 'disabled',
        row.householdLabel,
        row.status,
        row.headcount,
        (row.attendees || []).join('; '),
        (row.companions || []).join('; '),
        recordedUtc,
        ...questionIds.map((qid) => (row.answers?.[qid] ?? '')),
      ];
      lines.push(cells.map(csvCell).join(','));
    }
  }
  return lines.join('\r\n') + '\r\n';
}

/**
 * Verifies exact site ownership and active session directly against D1 before returning CSV.
 * Denies cross-account and unauthenticated callers with 403/private headers.
 */
export async function exportRsvpCsvResponse(env, {
  siteId,
  generation,
  ownerId,
  sessionId,
  now = Date.now(),
}) {
  const headers = {
    'Cache-Control': 'private, no-store, max-age=0',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
  };
  if (!ownerId || !sessionId || !siteId || !Number.isSafeInteger(generation)) {
    return new Response(JSON.stringify({ error: 'rsvp_export_denied' }), {
      status: 403,
      headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
  const guard = await env.DB.prepare(
    `SELECT 1 AS ok
     FROM rsvp_site_scopes sc
     JOIN invitations i ON i.id = sc.site_id AND i.owner_id = sc.owner_id
     JOIN session s ON s.id = ? AND s.userId = ?
     JOIN user u ON u.id = s.userId
     WHERE sc.site_id = ? AND sc.generation = ? AND sc.owner_id = ?
       AND u.emailVerified = 1
       AND (CASE WHEN typeof(s.expiresAt) IN ('integer','real') THEN s.expiresAt ELSE unixepoch(s.expiresAt)*1000 END) > ?`
  ).bind(sessionId, ownerId, siteId, generation, ownerId, now).first();

  if (!guard?.ok) {
    return new Response(JSON.stringify({ error: 'rsvp_export_denied' }), {
      status: 403,
      headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  const summary = await buildRsvpSummary(env.DB, siteId, generation, now);
  const csv = buildRsvpCsv(summary);
  const safeSite = String(siteId).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || 'invitation';
  return new Response(csv, {
    status: 200,
    headers: {
      ...headers,
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="rsvp-${safeSite}-g${generation}.csv"`,
    },
  });
}

/**
 * Renders an accessible, 320px-first owner RSVP management page (no external JS).
 * Explicitly communicates default-off state, privacy guarantees, and D10 retention status.
 */
export function renderRsvpOwnerDashboard(summary, {
  retentionDays = null,
  toggleAction = '',
  exportHref = '',
} = {}) {
  const statusBadge = summary.anyEnabled ? 'Enabled (opt-in)' : 'Disabled by default';
  const retentionLine = retentionDays == null
    ? 'Retention duration is currently unset pending policy configuration.'
    : `Configured retention duration: ${escapeHtml(retentionDays)} days.`;

  const eventSections = (summary.events || []).map((ev) => {
    const deadlineText = ev.deadlineMs
      ? new Date(ev.deadlineMs).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
      : 'Not set';
    const capacityText = ev.capacity == null
      ? `${ev.counts.confirmedHeadcount} attending (no cap set)`
      : `${ev.counts.confirmedHeadcount} / ${ev.capacity} attending (${ev.remainingCapacity} remaining)`;
    const rowsHtml = ev.rows.length
      ? ev.rows.map((r) => `<tr>
          <td>${escapeHtml(r.householdLabel)}</td>
          <td>${escapeHtml(r.status)}</td>
          <td>${escapeHtml(r.headcount)}</td>
          <td>${escapeHtml((r.attendees || []).join(', ') || '—')}</td>
          <td>${escapeHtml((r.companions || []).join(', ') || '—')}</td>
        </tr>`).join('')
      : '<tr><td colspan="5">No households assigned yet.</td></tr>';

    const toggleHtml = toggleAction
      ? `<form method="post" action="${escapeHtml(toggleAction)}">
          <input type="hidden" name="eventKey" value="${escapeHtml(ev.eventKey)}" />
          <input type="hidden" name="enabled" value="${ev.enabled ? 'false' : 'true'}" />
          <button type="submit">${ev.enabled ? 'Disable RSVP for this ceremony' : 'Enable RSVP for this ceremony'}</button>
        </form>`
      : '';

    return `<section class="panel" aria-labelledby="rsvp-ev-${escapeHtml(ev.eventKey)}">
      <h2 id="rsvp-ev-${escapeHtml(ev.eventKey)}">${escapeHtml(ev.eventKey)} · ${ev.enabled ? 'Enabled' : 'Disabled'}</h2>
      <dl>
        <dt>Deadline</dt><dd>${escapeHtml(deadlineText)}${ev.deadlinePassed ? ' (closed)' : ''}</dd>
        <dt>Capacity</dt><dd>${escapeHtml(capacityText)}</dd>
        <dt>Households</dt><dd>${ev.counts.attendingHouseholds} attending · ${ev.counts.declinedHouseholds} declined · ${ev.counts.cancelledHouseholds} cancelled · ${ev.counts.pendingHouseholds} pending</dd>
      </dl>
      ${toggleHtml}
      <div class="table-wrap" tabindex="0" role="region" aria-label="Private guest responses for ${escapeHtml(ev.eventKey)}">
        <table>
          <thead><tr><th>Household</th><th>Status</th><th>Headcount</th><th>Attendees</th><th>Companions</th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </section>`;
  }).join('');

  const body = eventSections || `<section class="panel"><p>RSVP is currently disabled for this invitation. Existing invitations remain unaffected unless you explicitly enable RSVP for a ceremony.</p></section>`;
  const exportHtml = exportHref ? `<p><a class="export-link" href="${escapeHtml(exportHref)}">Download private CSV export</a></p>` : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow, noarchive">
<title>Guest RSVP Management · Shubhavele</title>
<style>
:root{--bg:#fcf6ec;--card:#fff;--ink:#4c1f2e;--muted:#6e4b56;--line:#ddccbc;--accent:#7a2335}
*{box-sizing:border-box}
body{margin:0;font:16px/1.55 system-ui,-apple-system,sans-serif;background:var(--bg);color:var(--ink)}
a.skip{position:absolute;left:-9999px}
a.skip:focus{position:fixed;top:8px;left:8px;background:var(--accent);color:#fff;padding:8px 12px;border-radius:6px;z-index:99}
main{max-width:56rem;margin:0 auto;padding:1rem;overflow-wrap:anywhere}
h1{font-family:Georgia,serif;font-weight:500;font-size:clamp(1.5rem,5vw,2.1rem);margin:.25rem 0}
.panel{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:1rem;margin:1rem 0;min-width:0}
dl{display:grid;grid-template-columns:1fr auto;gap:0 1rem;margin:0 0 .75rem}
dt,dd{padding:.4rem 0;border-bottom:1px solid var(--line);margin:0;overflow-wrap:anywhere}
button,.export-link{display:inline-flex;align-items:center;min-height:44px;padding:.5rem 1rem;border-radius:6px;border:1px solid var(--accent);background:var(--accent);color:#fff;font:inherit;font-weight:600;text-decoration:none;cursor:pointer;margin:.4rem 0}
.table-wrap{overflow-x:auto;max-width:100%;margin-top:.75rem}
table{width:100%;min-width:34rem;border-collapse:collapse;font-size:.92rem}
th,td{text-align:left;padding:.5rem;border-bottom:1px solid var(--line);vertical-align:top;overflow-wrap:anywhere}
.notice{border-left:4px solid var(--accent);background:#fdf0ed;padding:.7rem .9rem;border-radius:4px;font-size:.92rem}
a:focus-visible,button:focus-visible,.table-wrap:focus-visible{outline:3px solid var(--accent);outline-offset:3px}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;transition:none!important}}
</style>
</head>
<body>
<a class="skip" href="#rsvp-main">Skip to main content</a>
<main id="rsvp-main">
  <h1>Guest RSVP Management</h1>
  <p>Status: <strong>${escapeHtml(statusBadge)}</strong> · Households: ${escapeHtml(summary.householdCount)}</p>
  <p class="notice">Guest responses are private to the verified invitation owner. No public guest list, automatic messages, tracking, or payments are enabled. ${retentionLine}</p>
  ${exportHtml}
  ${body}
</main>
</body>
</html>`;
}

# REQ-084 — private lifecycle proof for a Naadu programme

**Boundary:** a second renderer for **private inspection**, not a change to a stored/published invite. No application imports, hosted routes, write API, entitlements, charges, publish action, deletion or production migration. REQ-084/AT-E07 remain open. The real canonical draft currently stores Naadu ceremony IDs, ordering, enabled/title/date/time/timeZone/venue; it does **not** persist the new statuses. This compiler deliberately does not round-trip new fields through that normalizer or change old publication bytes.

**Scope:** PR #5 source `24de00928771847bd5504454bfbbd4354998f178`; canonical invitation blob `7b24457736d16d0c061dca7f83e11649f1c5fe3b`, existing calendar encoder blob `e91b0c8d8d489763d41ba814a5eb2303fe5c2dd2`. Requirements: Phase 0 `tickets/REQ-084.md`, PRD v3 “Lifecycle”, AT-E07 and relevant time behaviour from AT-F02.

## Using the compiler

Node 24 with TypeScript stripping (the existing calendar helper is plain TS). Write a synthetic input from the actual private draft rather than a guest HTML export:

~~~js
import { createStatusSheet, withFunctionStatus, withEventStatus, renderStatusProof }
  from './src/studio/ceremony-lifecycle-proof.mjs';

const scope = { projectRef: 'ee7a7344-fb31-46fc-af4e-c0f1347e113a', revision: 1 };
const invitation = { templateId: 'naadu', ceremonies: [{ id: 'a', enabled: true,
  title: 'Sample ceremony', date: '2027-02-14', time: '23:50',
  timeZone: 'Asia/Kolkata', venue: 'Fictional hall' }] };
let sheet = createStatusSheet(scope, invitation, 'scheduled');
sheet = withFunctionStatus(scope, invitation, sheet, 'a', 'scheduled', '2027-02-14T18:20:00Z');
const input = { scope, invitation, sheet, asOf: '2027-02-01T00:00:00Z' };
const original = renderStatusProof(input);
const held = renderStatusProof({ ...input, sheet: withEventStatus(scope, invitation, sheet, 'postponed') });
~~~

`node scripts/qa/ceremony-lifecycle-proof.mjs synthetic-input.json > private-proof.html` reads the input and writes standalone, scriptless HTML to stdout. The JSON format matches `input` above. Generate only locally with fictional data; no files are published or modified automatically.

- The separate status sheet is bound to the project reference, exact revision and digest of normalized functions. A changed venue/date/list at the same revision cannot silently retain an old confirmation. IDs are unique; unknown or duplicate IDs/status values are rejected, including foreign payment/hosting fields. This is a local integrity check, **not** authorization, a signature or trusted publication provenance.
- Both overall event and individual functions support scheduled, TBA, postponed, canceled and completed. Unreviewed functions retain a “Not confirmed” label, not an invented date. Hidden/untitled functions and free-form sections/notes never enter the proof. For an interruption of the whole event all old function approvals are cleared; deliberate rescheduling requires new confirmations. Source dates, venues, order and media references remain in the source draft, untouched.
- Non-scheduled functions do not emit stale dates, locations, countdowns, calendar links or map buttons. A date without a time is labeled accordingly; it does not imply midnight or an all-day event. An exact UTC start checked against the function’s named time zone is required for a downloadable calendar file and an as-of countdown. Unknown, contradictory or DST-gap instants fail closed. Repeated DST wall times are not auto-disambiguated: the supplied UTC must independently match.
- For a start that already passed the proof explains that rather than generating a negative countdown, a new calendar or the claim that a ceremony completed. Completed requires a deliberate status. The calendar UID remains stable across rendering/reordering for the same project and function. The file is a one-time ordinary download, not a subscription; suppressing a link cannot retract calendar files already saved by guests. A corrected download is **not** proof of an automatic calendar update.

## Executed evidence

`PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium node --test tests/ceremony-lifecycle-proof.test.mjs`: 5/5 passed, 0 failed/skipped (including script-disabled Chromium at 320px downloading and inspecting a real ICS, then a postponed proof with no link/date/venue). Additional cases: 23:50/00:10 Bengaluru UTC rollover; two New York fall-back instants and spring-forward gap; identical UID after reorder; hidden functions; stale digest; project/revision mismatch; mixed billing fields; HTML safety; old data preservation and re-confirmation after postponement. No external network; no actual calendar application, device, host, customer or live event was tested.

**Still needed:** authorized account-side mutation and concurrency contract, persistent versioned status in shared drafts, optional reinstatement UX, frozen renderers and every enabled template’s date/time/venue/countdown/calendar paths, approved cancellation notice policy, repeat publication preserving URL/entitlement, refresh behaviour for downloaded calendars, and media intake/revocation across canceled events. Hiding old information in **this proof** does not hide stale information in existing guest pages or free-form written descriptions. Do not infer D05 term/expiry or how old invitations should be retroactively updated.

**Primary references checked 2026-12-23:** [iCalendar RFC 5545 §§3.3.5, 3.8.2.4 and 3.8.4.7](https://www.rfc-editor.org/rfc/rfc5545.html) for UTC start and persistent event UID; [iTIP RFC 5546 §3.2.5](https://www.rfc-editor.org/rfc/rfc5546.html#section-3.2.5) distinguishes an actual cancellation message from simply withholding a fresh calendar download. The application reuses its existing iCalendar encoder; no new dependency or provider.

# D03 calendar locale regression — SYS-A · 25 December 2026

Base: `80eb1b7a116bb6a3dd2552401226844d3734bc31`; unchanged shared serializer blob `e91b0c8d8d489763d41ba814a5eb2303fe5c2dd2` at `src/templates/shared/ics.ts`. Scope: D03, REQ-009/REQ-083, synthetic explicitly timed events only. Reserved by controller coordination in issue #111 comment 8062334204. All 28 open PR file lists checked immediately before candidate creation; no current overlap on either new path or serializer. No source change, register update, route activation, provider or production action.

Existing `src/pages/invitations/[id].ics.ts` invokes the shared serializer with the source descriptor's date, endDate, category, title, venue and description; existing specialized calendar routes remain untouched. The new test exercises that actual shared serializer rather than copying its implementation, for an invented mixed Kannada/Hindi sample, UTF-8 octet folding and exact decoded text, three timezones, an overnight UTC rollover, a timed event without end (no invented duration), and legacy wedding suffix behavior.

## Results

Node 24.24.0. Exact fresh main serializer and the new test were materialized in a disposable two-file fixture and run using:

```sh
node --test tests/dot-d03-calendar-locale.test.mjs
```

4/4 passed, no skips/failures, 0.934 s. Independently reproducible on candidate checkout with the same command. Earlier in-memory extraction of the exact same source and test (data URL import adapter) also passed 4/4. No runtime defect was demonstrated for these currently supported explicitly zoned/timed cases, so no runtime edit was made. Reviewer pending.

## Limits and next proof

No claim of translated UI or fluent approval. Synthetic names/strings are fixture data, not product translations. Date-only/TBA and floating time semantics were intentionally excluded: current demo serializer expects explicit timed dates, REQ-009/083's expanded saved/publication functions and approved calendar representation are separate scope. This does not prove actual browser route downloads, calendar application import, real saved/publication flow, or full repo build. Existing `tests/native-demo-calendar.spec.ts` contains route-level coverage for those demo entrypoints; rerun on the integrated build. D03's actual Customer and Studio locale module integration needs approved delivery/projection, and the language/host/font review gates remain. Full integration belongs to Main Controller. Rollback: revert only these two test/evidence files; no product state or API impact.
